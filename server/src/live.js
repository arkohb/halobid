import db from "./db.js";
import { notify } from "./notify.js";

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

/* ---- Crash recovery: persist engine state on every change ---- */
function saveState(s) {
  const data = JSON.stringify({
    lotIds: s.lots.map((l) => l.id), idx: s.idx, phase: s.phase,
    currentBid: s.currentBid, leaderId: s.leaderId, leaderName: s.leaderName,
    bidCount: s.bidCount, endsAt: s.endsAt, windowMs: s.windowMs,
    lastResult: s.lastResult, recentBids: s.recentBids,
    proxies: [...s.proxies], outbid: [...s.outbidNotified],
  });
  db.prepare("INSERT INTO live_state (event_id, data, updated_at) VALUES (?,?,datetime('now')) ON CONFLICT(event_id) DO UPDATE SET data=excluded.data, updated_at=datetime('now')")
    .run(s.eventId, data);
}
function dropState(eventId) {
  db.prepare("DELETE FROM live_state WHERE event_id=?").run(eventId);
}

// Called once on boot: resume any lane that was live when the server went down
export function restoreLiveEvents(io) {
  for (const { id } of db.prepare("SELECT id FROM events WHERE status='live'").all()) {
    const row = db.prepare("SELECT data FROM live_state WHERE event_id=?").get(id);
    if (!row) { db.prepare("UPDATE events SET status='ended' WHERE id=?").run(id); continue; }
    try {
      const d = JSON.parse(row.data);
      const byId = db.prepare("SELECT * FROM lots WHERE id=?");
      const lots = d.lotIds.map((lid) => byId.get(lid)).filter(Boolean);
      const s = {
        eventId: id, lots, idx: d.idx, phase: d.phase,
        currentBid: d.currentBid, leaderId: d.leaderId, leaderName: d.leaderName,
        bidCount: d.bidCount, endsAt: d.endsAt, windowMs: d.windowMs,
        lastResult: d.lastResult, recentBids: d.recentBids || [], timer: null,
        proxies: new Map(d.proxies || []), outbidNotified: new Set(d.outbid || []),
      };
      engines.set(id, s);
      const remaining = Math.max(800, (s.endsAt || 0) - Date.now());
      if (s.phase === "running") s.timer = setTimeout(() => closeLot(io, s), remaining);
      else if (s.phase === "pause") s.timer = setTimeout(() => advance(io, s), remaining);
      console.log(`Recovered live lane ${id} at lot ${s.idx + 1}/${s.lots.length} (${s.phase})`);
    } catch (e) {
      console.error(`Could not recover lane ${id}:`, e.message);
      db.prepare("UPDATE events SET status='ended' WHERE id=?").run(id);
    }
  }
}

export function _testReset() { for (const s of engines.values()) clearTimeout(s.timer); engines.clear(); }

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
    lotList: s.lots.map((l, i) => ({
      id: l.id, num: i + 1, title: l.title, status: l.status,
      start_price: l.start_price, final_price: l.final_price || null,
    })),
    currentBid: s.currentBid,
    hasReserve: !!(lot && lot.reserve_price > 0),
    reserveMet: !lot || !lot.reserve_price || (s.currentBid || 0) >= lot.reserve_price,
    nextBid: s.currentBid ? s.currentBid + nextIncrement(s.currentBid) : (lot ? lot.start_price : 0),
    hasReserve: !!(lot && lot.reserve_price > 0),
    reserveMet: !lot || !lot.reserve_price || (s.currentBid || 0) >= lot.reserve_price,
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
  // ⭐ Tell watchers their watched lot's lane just went live
  const lotIds = lots.map((l) => l.id);
  const watchers = db.prepare(
    `SELECT DISTINCT w.user_id, l.title FROM watchlist w JOIN lots l ON l.id=w.lot_id
     WHERE w.lot_id IN (${lotIds.map(() => "?").join(",")})`
  ).all(...lotIds);
  const seen = new Set();
  for (const w of watchers) {
    if (seen.has(w.user_id)) continue;
    seen.add(w.user_id);
    notify(w.user_id, "⭐ Your watched lot is on the lane!", `The lane featuring ${w.title} is LIVE right now — jump in before it comes up.`, { sms: true });
  }
  const s = {
    eventId, lots, idx: -1, phase: "pause",
    currentBid: null, leaderId: null, leaderName: null, bidCount: 0,
    endsAt: null, windowMs: FIRST_LOT_MS, lastResult: null, recentBids: [], timer: null,
    proxies: new Map(), outbidNotified: new Set(),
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
    dropState(s.eventId);
    broadcast(io, s);
    engines.delete(s.eventId);
    return;
  }
  s.phase = "running";
  s.currentBid = null; s.leaderId = null; s.leaderName = null;
  s.bidCount = 0; s.recentBids = [];
  s.proxies = new Map(); s.outbidNotified = new Set();
  // Load pre-bids placed before the lane opened
  const lot = s.lots[s.idx];
  const pre = db.prepare(
    `SELECT p.max, u.id uid, u.name FROM prebids p JOIN users u ON u.id=p.user_id
     WHERE p.lot_id=? AND u.kyc_status='approved' AND u.deposit_paid=1 AND u.status='verified'`
  ).all(lot.id);
  for (const p of pre) s.proxies.set(p.uid, { max: p.max, name: p.name });
  s.windowMs = FIRST_LOT_MS;
  s.endsAt = Date.now() + FIRST_LOT_MS;
  s.timer = setTimeout(() => closeLot(io, s), FIRST_LOT_MS);
  resolveProxies(s, lot);
  saveState(s);
  broadcast(io, s);
}

function closeLot(io, s) {
  const lot = s.lots[s.idx];
  let outcome;
  if (s.leaderId && s.currentBid >= (lot.reserve_price || 0)) {
    outcome = "sold";
    db.prepare("UPDATE lots SET status='sold', final_price=?, winner_id=?, pay_deadline=datetime('now','+2 days') WHERE id=?")
      .run(s.currentBid, s.leaderId, lot.id);
    lot.status = "sold"; lot.final_price = s.currentBid;
    // Winner invoice, payable via Paystack from bidder dashboard
    db.prepare("INSERT INTO payments (user_id, lot_id, type, amount, status) VALUES (?,?,?,?, 'pending')")
      .run(s.leaderId, lot.id, "invoice", s.currentBid);
  } else {
    outcome = "passed";
    db.prepare("UPDATE lots SET status='passed' WHERE id=?").run(lot.id);
    lot.status = "passed";
  }
  s.lastResult = { title: lot.title, outcome, price: s.currentBid, winnerName: s.leaderName, winnerId: s.leaderId };
  if (outcome === "sold") {
    // Auction-lost notice for everyone who bid but didn't win
    const losers = db.prepare(
      "SELECT DISTINCT bidder_id FROM bids WHERE lot_id=? AND bidder_id!=?"
    ).all(lot.id, s.leaderId || 0);
    for (const { bidder_id } of losers)
      notify(bidder_id, "Auction lost", `${lot.title} hammered at GH₵ ${s.currentBid.toLocaleString()} to another bidder. Similar lots are waiting on Browse.`);
  }
  if (outcome === "sold" && s.leaderId)
    notify(s.leaderId, "You won the lot! 🎉",
      `${lot.title} is yours at GH₵ ${s.currentBid.toLocaleString()}. Pay from your dashboard to start the escrow.`, { sms: true });
  s.phase = "pause";
  s.endsAt = Date.now() + PAUSE_MS;
  s.windowMs = PAUSE_MS;
  saveState(s);
  broadcast(io, s);
  s.timer = setTimeout(() => advance(io, s), PAUSE_MS);
}

const POWER_MULT = Number(process.env.POWER_MULT || 10); // bidding power = deposit × this
export const biddingPower = (user) => Math.round((user?.deposit_total || 0) * POWER_MULT);

function bidderGate(s, user) {
  if (!s || s.phase !== "running") return "No lot is open for bidding.";
  if (user?.status === "suspended") return "Your account is suspended after unpaid wins. Contact support.";
  if (!user || user.role !== "bidder" || user.status !== "verified") return "Only verified bidders can bid.";
  if (user.kyc_status !== "approved")
    return user.kyc_submitted ? "Your KYC is still under review." : "Complete KYC verification before bidding.";
  if (!user.deposit_paid) return "Pay your bidder deposit to unlock bidding.";
  return null;
}

function applyBid(s, lot, userId, userName, amount, auto) {
  const prevLeader = s.leaderId;
  s.currentBid = amount;
  s.leaderId = userId;
  s.leaderName = userName;
  s.bidCount += 1;
  s.recentBids.unshift({ name: userName, amount, at: Date.now() + s.bidCount, auto });
  db.prepare("INSERT INTO bids (lot_id, bidder_id, amount) VALUES (?,?,?)").run(lot.id, userId, amount);
  if (prevLeader && prevLeader !== userId && !s.outbidNotified.has(prevLeader)) {
    s.outbidNotified.add(prevLeader);
    notify(prevLeader, "You've been outbid",
      `Someone topped your bid on ${lot.title}. The counter is at GH₵ ${amount.toLocaleString()} — jump back in!`);
  }
}

// Auto-bid war: highest max-bid holder counter-bids until stable
function resolveProxies(s, lot) {
  let applied = 0, guard = 0;
  while (guard++ < 300) {
    const next = s.currentBid ? s.currentBid + nextIncrement(s.currentBid) : lot.start_price;
    let best = null;
    for (const [uid, p] of s.proxies) {
      if (uid !== s.leaderId && p.max >= next && (!best || p.max > best.p.max)) best = { uid, p };
    }
    if (!best) break;
    applyBid(s, lot, best.uid, best.p.name, next, true);
    applied++;
  }
  return applied;
}

function resetClock(io, s) {
  clearTimeout(s.timer);
  s.windowMs = BID_WINDOW_MS;
  s.endsAt = Date.now() + BID_WINDOW_MS;
  s.timer = setTimeout(() => closeLot(io, s), BID_WINDOW_MS);
  saveState(s);
  broadcast(io, s);
}

export function placeBid(io, eventId, user) {
  const s = engines.get(Number(eventId));
  const gateError = bidderGate(s, user);
  if (gateError) return { error: gateError };
  if (s.leaderId === user.id) return { error: "You are already the high bidder." };

  const lot = s.lots[s.idx];
  const amount = s.currentBid ? s.currentBid + nextIncrement(s.currentBid) : lot.start_price;
  const power = biddingPower(user);
  if (amount > power)
    return { error: `This bid needs GH₵ ${amount.toLocaleString()} bidding power — you have GH₵ ${power.toLocaleString()}. Top up your deposit to raise it.` };
  applyBid(s, lot, user.id, user.name, amount, false);
  resolveProxies(s, lot);
  resetClock(io, s);
  return { ok: true };
}

export function setMaxBid(io, eventId, user, max) {
  const s = engines.get(Number(eventId));
  const gateError = bidderGate(s, user);
  if (gateError) return { error: gateError };
  max = Number(max);
  const lot = s.lots[s.idx];
  const minimum = s.currentBid ? s.currentBid + nextIncrement(s.currentBid) : lot.start_price;
  if (!max || max < minimum) return { error: `Your max must be at least GH₵ ${minimum.toLocaleString()}.` };
  const power = biddingPower(user);
  if (max > power)
    return { error: `Your max exceeds your GH₵ ${power.toLocaleString()} bidding power. Top up your deposit to raise it.` };
  s.proxies.set(user.id, { max, name: user.name });
  const applied = resolveProxies(s, lot);
  if (applied) resetClock(io, s);
  else { saveState(s); broadcast(io, s); }
  return { ok: true, max };
}
