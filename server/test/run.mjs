// HaloBid test suite — run with: npm test
import assert from "node:assert";
import { spawn } from "node:child_process";
import fs from "node:fs";

const DB = "/tmp/halobid-test.db";
const PORT = 8123;
const BASE = `http://localhost:${PORT}/api`;
for (const f of [DB, DB + "-wal", DB + "-shm"]) fs.rmSync(f, { force: true });

process.env.DB_PATH = DB;
process.env.JWT_SECRET = "test-secret";
process.env.ADMIN_EMAIL = "admin@test.com";
process.env.ADMIN_PASSWORD = "Admin123!";

let pass = 0;
const ok = (name, cond) => { assert(cond, name); pass++; console.log("  ✓", name); };

/* ---------- 1. Engine unit tests (direct import, fake io) ---------- */
console.log("Engine tests:");
const db = (await import("../src/db.js")).default;
const { seedAdmin } = await import("../src/db.js");
const live = await import("../src/live.js");
seedAdmin();

ok("increment ladder", live.nextIncrement(100) === 25 && live.nextIncrement(3000) === 100 && live.nextIncrement(60000) === 500);

// Seed users/event/lot directly
const bcrypt = (await import("bcryptjs")).default;
const mkUser = (name, email) => db.prepare(
  "INSERT INTO users (name,email,password_hash,role,status,deposit_paid,deposit_total,kyc_submitted,kyc_status) VALUES (?,?,?,?, 'verified',1,300,1,'approved')"
).run(name, email, bcrypt.hashSync("x", 4), "bidder").lastInsertRowid;
const kofi = mkUser("Kofi", "kofi@t.com");
const ama = mkUser("Ama", "ama@t.com");
const seller = db.prepare(
  "INSERT INTO users (name,email,password_hash,role,status,kyc_submitted,kyc_status) VALUES ('Sella','s@t.com',?,'seller','verified',1,'approved')"
).run(bcrypt.hashSync("x", 4)).lastInsertRowid;
const ev = db.prepare("INSERT INTO events (title, starts_at) VALUES ('Test Lane','2026-07-04T14:00:00Z')").run().lastInsertRowid;
const lot = db.prepare(
  "INSERT INTO lots (event_id,seller_id,title,start_price,status) VALUES (?,?,?,?, 'approved')"
).run(ev, seller, "Test iPhone", 1000).lastInsertRowid;
// Pre-bid from Ama before the lane opens
db.prepare("INSERT INTO prebids (user_id, lot_id, max) VALUES (?,?,?)").run(ama, lot, 1200);

const fakeIo = { to: () => ({ emit: () => {} }) };
const getUser = (id) => db.prepare("SELECT * FROM users WHERE id=?").get(id);

live.startEvent(fakeIo, ev);
let st = live.getState(ev);
ok("lane opens on lot 1", st.phase === "running" && st.lot.id === lot);
ok("pre-bid auto-fired at opening price", st.currentBid === 1000 && st.leaderId === ama);

let r = live.placeBid(fakeIo, ev, getUser(kofi));
st = live.getState(ev);
ok("manual bid accepted", r.ok === true);
ok("proxy counter-bids instantly (Ama's 1200 max wins the war)", st.leaderId === ama && st.currentBid <= 1200);

r = live.placeBid(fakeIo, ev, getUser(ama));
ok("leader can't outbid self", !!r.error);

r = live.setMaxBid(fakeIo, ev, getUser(kofi), 2000);
st = live.getState(ev);
ok("higher proxy takes the lead", r.ok && st.leaderId === kofi);
ok("bid tape records the war", st.bidCount >= 3);

/* Bidding power (Copart model: deposit × 10) */
r = live.setMaxBid(fakeIo, ev, getUser(ama), 9999);
ok("max bid above bidding power rejected", !!r.error && r.error.includes("power"));
ok("power computed from deposit", live.biddingPower(getUser(ama)) === 3000);

/* Crash recovery: wipe engines, restore from persisted state */
const before = live.getState(ev);
live._testReset();
ok("engines cleared", live.getState(ev) === null);
live.restoreLiveEvents(fakeIo);
const after = live.getState(ev);
ok("state recovered after 'crash'", after && after.currentBid === before.currentBid && after.leaderId === before.leaderId && after.lotIndex === before.lotIndex);
live._testReset();

/* Outbid notification recorded */
const outbidNote = db.prepare("SELECT * FROM notifications WHERE user_id=? AND title LIKE '%outbid%'").get(ama);
ok("outbid notification stored", !!outbidNote);

/* Non-payment penalty */
db.prepare("UPDATE lots SET status='sold', paid=0, winner_id=?, final_price=1100, pay_deadline=datetime('now','-1 hour') WHERE id=?").run(kofi, lot);
// penalize logic lives in index.js; replicate the query contract here
const overdue = db.prepare(
  "SELECT id FROM lots WHERE status='sold' AND paid=0 AND penalized=0 AND pay_deadline<=datetime('now')"
).all();
ok("overdue detection query finds defaulter", overdue.length === 1);

/* ---------- 2. REST flow tests (spawned server) ---------- */
console.log("REST tests:");
const srv = spawn("node", ["src/index.js"], { env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
await new Promise((res) => setTimeout(res, 1800));
const post = (path, body, tok) => fetch(BASE + path, {
  method: "POST", headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
  body: JSON.stringify(body),
}).then((r) => r.json());
const get = (path, tok) => fetch(BASE + path, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} }).then((r) => r.json());

try {
  const admin = await post("/auth/login", { email: "admin@test.com", password: "Admin123!" });
  ok("admin login", !!admin.token);

  const reg = await post("/auth/register", { name: "Yaw B", email: "yaw@t.com", password: "secret1", role: "bidder" });
  ok("register", !!reg.token);

  const kyc = await post("/auth/kyc", { id_type: "Ghana Card", id_number: "GHA-111-1", id_image: "data:image/jpeg;base64,AA" }, reg.token);
  ok("kyc submit", kyc.ok === true);

  const dup = await post("/auth/register", { name: "Fake", email: "fake@t.com", password: "secret1", role: "bidder" });
  const dupKyc = await post("/auth/kyc", { id_type: "Ghana Card", id_number: "GHA-111-1", id_image: "data:image/jpeg;base64,AA" }, dup.token);
  ok("duplicate ID number blocked (anti-shill)", !!dupKyc.error);

  const approve = await post(`/admin/users/${reg.token ? (await get("/auth/me", reg.token)).user.id : 0}/kyc`, { status: "approved" }, admin.token);
  ok("admin approves KYC", approve.ok === true);
  const me = await get("/auth/me", reg.token);
  ok("account verified on approval", me.user.status === "verified" && me.user.kyc_status === "approved");

  const cp = await post("/auth/change-password", { current_password: "secret1", new_password: "newpass1" }, reg.token);
  ok("change password", cp.ok === true);
  const relog = await post("/auth/login", { email: "yaw@t.com", password: "newpass1" });
  ok("login with new password", !!relog.token);

  const refundGate = await post("/deposit/refund", {}, reg.token);
  ok("refund refused without deposit", !!refundGate.error);

  const cfg = await get("/config");
  ok("config exposes fee + categories", cfg.buyer_fee_pct >= 0 && Array.isArray(cfg.categories));

  const searchRes = await get("/lots/search?q=iphone");
  ok("search endpoint", Array.isArray(searchRes));

  const series = await post("/admin/events", { title: "Saturday Lane", starts_at: "2026-08-01T14:00:00Z", repeat_weeks: 3 }, admin.token);
  ok("recurring events create a weekly series", series.count === 3 && series.ids.length === 3);

  // Relist a passed lot into the new series
  db.prepare("UPDATE lots SET status='passed' WHERE id=?").run(lot);
  const sellerTok = (await post("/auth/login", { email: "s@t.com", password: "x" })).token;
  const relist = await post(`/lots/${lot}/relist`, { event_id: series.ids[0] }, sellerTok);
  ok("seller relists a passed lot", !!relist.id);
  const stats = await get("/admin/stats", admin.token);
  ok("admin stats aggregate", typeof stats.money.gmv === "number" && typeof stats.sell_through !== "undefined");

  // Seller withdraws the relisted lot
  const wd = await fetch(BASE + `/seller/lots/${relist.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${sellerTok}` } }).then((r) => r.json());
  ok("seller withdraws a lot", wd.ok === true);

  // Admin cancels one lane of the series
  const cancel = await post(`/admin/events/${series.ids[2]}/cancel`, {}, admin.token);
  ok("admin cancels a scheduled lane", cancel.ok === true);
  const evs = await get("/events");
  ok("cancelled lane hidden from public calendar", !evs.some((e) => e.id === series.ids[2]));

  // Offers: buyer offers → seller counters → buyer accepts counter → sold
  const offLot = db.prepare(
    "INSERT INTO lots (event_id,seller_id,title,start_price,status) VALUES (?,?,?,?, 'approved')"
  ).run(series.ids[0], seller, "Offer Sofa", 800).lastInsertRowid;
  // Approve REST bidder for trading gates and give power
  const yawId = (await get("/auth/me", relog.token)).user.id;
  db.prepare("UPDATE users SET deposit_paid=1, deposit_total=300 WHERE id=?").run(yawId);
  const off = await post(`/lots/${offLot}/offers`, { amount: 600 }, relog.token);
  ok("buyer makes an offer", !!off.id);
  const counter = await post(`/offers/${off.id}/respond`, { action: "counter", counter_amount: 700 }, sellerTok);
  ok("seller counters", counter.ok === true);
  const acc = await post(`/offers/${off.id}/accept-counter`, {}, relog.token);
  ok("buyer accepts counter — lot sells", acc.ok === true);
  const soldLot = db.prepare("SELECT * FROM lots WHERE id=?").get(offLot);
  ok("offer sale sets winner, price, deadline", soldLot.status === "sold" && soldLot.final_price === 700 && soldLot.winner_id === yawId && !!soldLot.pay_deadline);

  const recs = await get("/recommendations", relog.token);
  ok("recommendations endpoint", Array.isArray(recs));
  const hist = await get("/payments/history", relog.token);
  ok("payment history endpoint", Array.isArray(hist));

  // Category-specific specs: vehicle listing keeps allowed keys, drops junk
  const vres = await post("/seller/lots", {
    event_id: series.ids[0], title: "Toyota Corolla 2016", start_price: 45000, category: "Vehicles",
    specs: { make: "Toyota", model: "Corolla", year: "2016", mileage: "85000", hack: "<script>" },
  }, sellerTok);
  ok("vehicle lot with specs created", !!vres.id);
  db.prepare("UPDATE lots SET status='approved' WHERE id=?").run(vres.id);
  const vdet = await get(`/lots/${vres.id}/detail`);
  ok("specs stored and returned with schema", vdet.specs.make === "Toyota" && vdet.specs.year === "2016" && !vdet.specs.hack && Array.isArray(vdet.spec_schema));
  const vsearch = await get("/lots/search?q=Corolla");
  ok("spec text is searchable", vsearch.some((l) => l.id === vres.id));

  // Q&A
  const qa = await post(`/lots/${vres.id}/questions`, { question: "Is the duty paid?" }, relog.token);
  ok("buyer asks a question", qa.ok === true);
  const pending = await get("/seller/questions", sellerTok);
  ok("seller sees unanswered questions", pending.length >= 1);
  const ans = await post(`/questions/${pending[0].id}/answer`, { answer: "Yes, fully cleared." }, sellerTok);
  ok("seller answers", ans.ok === true);
  const qlist = await get(`/lots/${vres.id}/questions`);
  ok("answer shows publicly", qlist[0].answer.includes("cleared"));

  // Blocking stops offers
  const blk = await post(`/seller/blocked/${yawId}`, {}, sellerTok);
  ok("seller blocks a bidder", blk.blocked === true);
  const blockedOffer = await post(`/lots/${vres.id}/offers`, { amount: 40000 }, relog.token);
  ok("blocked bidder can't offer", !!blockedOffer.error);
  await post(`/seller/blocked/${yawId}`, {}, sellerTok); // unblock

  // Follow + analytics + price guide
  const fol = await post(`/follow/${seller}`, {}, relog.token);
  ok("follow a seller", fol.following === true);
  const an = await get("/seller/analytics", sellerTok);
  ok("seller analytics", typeof an.revenue === "number" && Array.isArray(an.lots) && an.followers === 1);
  const pg = await get("/price-guide?category=Vehicles", relog.token);
  ok("price guidance endpoint", typeof pg.count === "number");
} finally {
  srv.kill();
}

console.log(`\nAll ${pass} tests passed ✔`);
process.exit(0);
