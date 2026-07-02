import db from "./db.js";

const BID_WINDOW_MS = 30000;   // timer resets to 30s on every bid — one full ring rotation
const FIRST_LOT_MS = 30000;    // first look at a lot: 30s
const PAUSE_MS = 7000;         // gap between lots (shows SOLD / PASSED stamp)

// Copart-style increment ladder (GHS)
export function nextIncrement(cur) {
  if (cur < 500) return 25;
  if (cur < 2000) return 50;
  if (cur < 10000) return 100;
  if (cur < 50000) return 250;
  return 500;
}

const engines = new Map(); // eventId -> state

function publicState(s) {
  if (!s) return null;
  const lot = s.lots[s.idx] || null;
  return {
    eventId: s.eventId,
    phase: s.phase, // running | pause | ended
    lotIndex: s.idx,
    totalLots: s.lots.length,
    lot: lot && {
      id: lot.id, title: lot.title, description: lot.description,
      image_url: lot.image_url, start_price: lot.start_price,
    },
    currentBid: s.currentBid,
    nextBid: s.currentBid ? s.currentBid + nextIncrement(s.currentBid) : (lot ? lot.start_price : 0),
    leaderName: s.leaderName,
    leaderId: s.leaderId,
    bidCount: s.bidCount,
    endsAt: s.endsAt,
    windowMs: s.windowMs,
    lastResult: s.lastResult, // { title, outcome, price, winnerName }
    recentBids: s.recentBids.slice(0, 8),
  };
}

export function getState(eventId) {
  return publicState(engines.get(Number(eventId)));
}

export function startEvent(io, eventId) {
  eventId = Number(eventId);
  if (engines.has(eventId)) return getState(eventId);
  const lots = db.prepare(
    "SELECT * FROM lots WHERE event_id=? AND status='approved' ORDER BY lot_order, id"
  ).all(eventId);
  if (!lots.length) return { error: "No approved lots in this event." };
  db.prepare("UPDATE events SET status='live' WHERE id=?").run(eventId);
  const s = {
    eventId, lots, idx: -1, phase: "pause",
    currentBid: null, leaderId: null, leaderName: null, bidCount: 0,
    endsAt: null, windowMs: FIRST_LOT_MS, lastResult: null, recentBids: [], timer: null,
  };
  engines.set(eventId, s);
  advance(io, s);
  return publicState(s);
}

function broadcast(io, s) {
  io.to(`event:${s.eventId}`).emit("auction_state", publicState(s));
}

function advance(io, s) {
  clearTimeout(s.timer);
  s.idx += 1;
  if (s.idx >= s.lots.length) {
    s.phase = "ended";
    db.prepare("UPDATE events SET status='ended' WHERE id=?").run(s.eventId);
    broadcast(io, s);
    engines.delete(s.eventId);
    return;
  }
  s.phase = "running";
  s.currentBid = null; s.leaderId = null; s.leaderName = null;
  s.bidCount = 0; s.recentBids = [];
  s.windowMs = FIRST_LOT_MS;
  s.endsAt = Date.now() + FIRST_LOT_MS;
  s.timer = setTimeout(() => closeLot(io, s), FIRST_LOT_MS);
  broadcast(io, s);
}

function closeLot(io, s) {
  const lot = s.lots[s.idx];
  let outcome;
  if (s.leaderId && s.currentBid >= (lot.reserve_price || 0)) {
    outcome = "sold";
    db.prepare("UPDATE lots SET status='sold', final_price=?, winner_id=? WHERE id=?")
      .run(s.currentBid, s.leaderId, lot.id);
    // Winner invoice, payable via Paystack from bidder dashboard
    db.prepare("INSERT INTO payments (user_id, lot_id, type, amount, status) VALUES (?,?,?,?, 'pending')")
      .run(s.leaderId, lot.id, "invoice", s.currentBid);
  } else {
    outcome = "passed";
    db.prepare("UPDATE lots SET status='passed' WHERE id=?").run(lot.id);
  }
  s.lastResult = { title: lot.title, outcome, price: s.currentBid, winnerName: s.leaderName };
  s.phase = "pause";
  s.endsAt = Date.now() + PAUSE_MS;
  broadcast(io, s);
  s.timer = setTimeout(() => advance(io, s), PAUSE_MS);
}

export function placeBid(io, eventId, user) {
  const s = engines.get(Number(eventId));
  if (!s || s.phase !== "running") return { error: "No lot is open for bidding." };
  if (user.role !== "bidder" || user.status !== "verified")
    return { error: "Only verified bidders can bid." };
  if (!user.kyc_submitted) return { error: "Complete KYC verification before bidding." };
  if (!user.deposit_paid) return { error: "Pay your bidder deposit to unlock bidding." };
  if (s.leaderId === user.id) return { error: "You are already the high bidder." };

  const lot = s.lots[s.idx];
  const amount = s.currentBid ? s.currentBid + nextIncrement(s.currentBid) : lot.start_price;
  s.currentBid = amount;
  s.leaderId = user.id;
  s.leaderName = user.name;
  s.bidCount += 1;
  s.recentBids.unshift({ name: user.name, amount, at: Date.now() });
  db.prepare("INSERT INTO bids (lot_id, bidder_id, amount) VALUES (?,?,?)").run(lot.id, user.id, amount);

  clearTimeout(s.timer);
  s.windowMs = BID_WINDOW_MS;
  s.endsAt = Date.now() + BID_WINDOW_MS;
  s.timer = setTimeout(() => closeLot(io, s), BID_WINDOW_MS);
  broadcast(io, s);
  return { ok: true };
}
