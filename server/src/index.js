import express from "express";
import http from "http";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { Server } from "socket.io";
import db, { seedAdmin } from "./db.js";
import { startEvent, placeBid, setMaxBid, getState, restoreLiveEvents, biddingPower } from "./live.js";
import { notify, notifyAdmins } from "./notify.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY || "";
const DEPOSIT_AMOUNT = Number(process.env.DEPOSIT_AMOUNT || 300); // GHS refundable bidder deposit
const HALORIDE_URL = process.env.HALORIDE_URL || "https://haloride.app";
const HALORIDE_WEBHOOK_SECRET = process.env.HALORIDE_WEBHOOK_SECRET || "";
const BUYER_FEE_PCT = Number(process.env.BUYER_FEE_PCT || 5); // buyer premium on hammer price
const CATEGORIES = ["Vehicles", "Phones & Electronics", "Fashion", "Home & Furniture", "Other"];

// Category-specific listing details. type: text | number | select
const SPEC_SCHEMAS = {
  "Vehicles": [
    { key: "make", label: "Make", type: "text", placeholder: "Toyota", primary: true },
    { key: "model", label: "Model", type: "text", placeholder: "Corolla", primary: true },
    { key: "year", label: "Year", type: "number", placeholder: "2016", primary: true },
    { key: "mileage", label: "Mileage (km)", type: "number", placeholder: "85000", primary: true },
    { key: "fuel", label: "Fuel", type: "select", options: ["Petrol", "Diesel", "Hybrid", "Electric"] },
    { key: "transmission", label: "Transmission", type: "select", options: ["Automatic", "Manual"] },
    { key: "body", label: "Body type", type: "select", options: ["Sedan", "SUV", "Pickup", "Hatchback", "Van/Bus", "Motorbike", "Truck", "Other"] },
    { key: "color", label: "Color", type: "text", placeholder: "Silver" },
    { key: "vin", label: "VIN / Chassis No.", type: "text", placeholder: "JTDBU4EE9A9123456" },
    { key: "docs", label: "Documents", type: "select", options: ["Full documents", "Customs duty unpaid", "Salvage title", "No documents"] },
    { key: "starts", label: "Starts & drives?", type: "select", options: ["Starts and drives", "Starts, doesn't drive", "Doesn't start"] },
  ],
  "Phones & Electronics": [
    { key: "brand", label: "Brand", type: "text", placeholder: "Apple", primary: true },
    { key: "model", label: "Model", type: "text", placeholder: "iPhone 13 Pro", primary: true },
    { key: "storage", label: "Storage / Capacity", type: "text", placeholder: "256GB" },
    { key: "battery", label: "Battery health / Power", type: "text", placeholder: "88%" },
    { key: "accessories", label: "Accessories included", type: "text", placeholder: "Charger, case" },
    { key: "warranty", label: "Warranty", type: "select", options: ["None", "Under 6 months", "6–12 months", "Over a year"] },
  ],
  "Fashion": [
    { key: "brand", label: "Brand", type: "text", placeholder: "Nike", primary: true },
    { key: "size", label: "Size", type: "text", placeholder: "42 / L", primary: true },
    { key: "gender", label: "For", type: "select", options: ["Men", "Women", "Unisex", "Kids"] },
    { key: "material", label: "Material", type: "text", placeholder: "Leather" },
    { key: "tags", label: "New with tags?", type: "select", options: ["Yes", "No"] },
  ],
  "Home & Furniture": [
    { key: "brand", label: "Brand / Maker", type: "text", placeholder: "Ashfoam", primary: true },
    { key: "dimensions", label: "Dimensions", type: "text", placeholder: "200×90×85 cm", primary: true },
    { key: "material", label: "Material", type: "text", placeholder: "Oak / fabric" },
    { key: "power", label: "Power rating (appliances)", type: "text", placeholder: "1.5HP / 220V" },
  ],
  "Other": [
    { key: "brand", label: "Brand / Maker", type: "text", placeholder: "", primary: true },
    { key: "model", label: "Model / Type", type: "text", placeholder: "", primary: true },
    { key: "notes", label: "Key details", type: "text", placeholder: "Anything a bidder must know" },
  ],
};
function cleanSpecs(category, specs) {
  const schema = SPEC_SCHEMAS[category] || SPEC_SCHEMAS.Other;
  const allowed = new Set(schema.map((f) => f.key));
  const out = {};
  if (specs && typeof specs === "object") {
    for (const [k, v] of Object.entries(specs)) {
      if (allowed.has(k) && v !== "" && v !== null && v !== undefined)
        out[k] = String(v).slice(0, 120);
    }
  }
  return out;
}
const withFee = (n) => Math.round(n * (1 + BUYER_FEE_PCT / 100) * 100) / 100;

seedAdmin();
db.prepare("UPDATE users SET deposit_total=? WHERE deposit_paid=1 AND deposit_total=0").run(DEPOSIT_AMOUNT);

const app = express();
app.set("trust proxy", 1);
app.use(cors({ origin: [CLIENT_URL, "http://localhost:5173"], credentials: true }));
app.use(express.json({ limit: "35mb" }));

// Simple per-IP rate limiting
function rateLimit(maxPerMinute) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    let e = hits.get(req.ip);
    if (!e || now > e.reset) { e = { count: 0, reset: now + 60000 }; hits.set(req.ip, e); }
    if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
    if (++e.count > maxPerMinute) return res.status(429).json({ error: "Too many requests — give it a moment." });
    next();
  };
}
app.use("/api/auth", rateLimit(15));
app.use("/api", rateLimit(300));

const sign = (u) => jwt.sign({ id: u.id }, JWT_SECRET, { expiresIn: "7d" });
const getUser = (id) =>
  db.prepare("SELECT id,name,email,phone,role,status,deposit_paid,kyc_submitted,kyc_status,id_type,id_number,payout_momo,payout_network,strikes,deposit_total FROM users WHERE id=?").get(id);

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  try {
    const { id } = jwt.verify(token, JWT_SECRET);
    req.user = getUser(id);
    if (!req.user) throw new Error();
    next();
  } catch {
    res.status(401).json({ error: "Sign in to continue." });
  }
}
const requireRole = (role) => (req, res, next) =>
  req.user.role === role ? next() : res.status(403).json({ error: "Not allowed." });

/* ---------- Auth ---------- */
app.post("/api/auth/register", (req, res) => {
  const { name, email, phone, password, role } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password are required." });
  if (!["seller", "bidder"].includes(role)) return res.status(400).json({ error: "Choose seller or bidder." });
  try {
    const info = db.prepare(
      "INSERT INTO users (name,email,phone,password_hash,role) VALUES (?,?,?,?,?)"
    ).run(name, email.toLowerCase(), phone || "", bcrypt.hashSync(password, 10), role);
    const user = getUser(info.lastInsertRowid);
    res.json({ token: sign(user), user });
  } catch {
    res.status(400).json({ error: "That email is already registered." });
  }
});

app.post("/api/auth/login", (req, res) => {
  const row = db.prepare("SELECT * FROM users WHERE email=?").get((req.body.email || "").toLowerCase());
  if (!row || !bcrypt.compareSync(req.body.password || "", row.password_hash))
    return res.status(400).json({ error: "Wrong email or password." });
  res.json({ token: sign(row), user: getUser(row.id) });
});

app.get("/api/auth/me", auth, (req, res) => res.json({ user: req.user }));

app.post("/api/auth/kyc", auth, (req, res) => {
  const { id_type, id_number, id_image } = req.body;
  const types = ["Ghana Card", "Passport", "Driver's License", "Voter ID"];
  if (!types.includes(id_type)) return res.status(400).json({ error: "Choose a valid ID type." });
  if (!id_number || id_number.length < 5) return res.status(400).json({ error: "Enter your full ID number." });
  const dup = db.prepare(
    "SELECT id FROM users WHERE id_number=? AND id!=? AND kyc_status IN ('submitted','approved')"
  ).get(id_number.trim(), req.user.id);
  if (dup) return res.status(400).json({ error: "This ID number is already registered to another HaloBid account." });
  if (!id_image || !id_image.startsWith("data:image")) return res.status(400).json({ error: "Attach a clear photo of your ID." });
  if (id_image.length > 3_000_000) return res.status(400).json({ error: "ID photo is too large — retake or crop it." });
  db.prepare("UPDATE users SET id_type=?, id_number=?, id_image=?, kyc_submitted=1, kyc_status='submitted' WHERE id=?")
    .run(id_type, id_number, id_image, req.user.id);
  res.json({ ok: true });
});

/* ---------- Account management ---------- */
app.post("/api/auth/change-password", auth, (req, res) => {
  const { current_password, new_password } = req.body;
  if (!new_password || new_password.length < 6) return res.status(400).json({ error: "New password must be at least 6 characters." });
  const row = db.prepare("SELECT password_hash FROM users WHERE id=?").get(req.user.id);
  if (!bcrypt.compareSync(current_password || "", row.password_hash))
    return res.status(400).json({ error: "Your current password is wrong." });
  db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(bcrypt.hashSync(new_password, 10), req.user.id);
  res.json({ ok: true });
});

app.put("/api/auth/payout", auth, requireRole("seller"), (req, res) => {
  const { payout_momo, payout_network } = req.body;
  if (!payout_momo) return res.status(400).json({ error: "Enter your Mobile Money number." });
  db.prepare("UPDATE users SET payout_momo=?, payout_network=? WHERE id=?")
    .run(payout_momo, payout_network || "MTN", req.user.id);
  res.json({ ok: true });
});

app.post("/api/admin/users/:id/reset-password", auth, requireRole("admin"), (req, res) => {
  const target = db.prepare("SELECT id, name FROM users WHERE id=? AND role!='admin'").get(req.params.id);
  if (!target) return res.status(404).json({ error: "User not found." });
  const temp = "Halo" + Math.random().toString(36).slice(2, 8) + "!";
  db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(bcrypt.hashSync(temp, 10), target.id);
  notify(target.id, "Password reset", "An admin reset your password. Sign in with the temporary password they share with you, then change it in Account.");
  res.json({ ok: true, temp_password: temp });
});

/* ---------- Public config ---------- */
const REGIONS = ["Greater Accra", "Ashanti", "Western", "Central", "Eastern", "Northern", "Volta", "Bono", "Upper East", "Upper West", "Other"];
app.get("/api/config", (req, res) =>
  res.json({ buyer_fee_pct: BUYER_FEE_PCT, deposit_amount: DEPOSIT_AMOUNT, categories: CATEGORIES,
             regions: REGIONS, power_mult: Number(process.env.POWER_MULT || 10),
             delivery: { same_region: Number(process.env.DELIVERY_SAME || 150), cross_region: Number(process.env.DELIVERY_CROSS || 300) },
             spec_schemas: SPEC_SCHEMAS }));

/* ---------- Public events ---------- */
app.get("/api/events", (req, res) => {
  const events = db.prepare("SELECT * FROM events WHERE status!='cancelled' ORDER BY starts_at").all();
  const count = db.prepare("SELECT COUNT(*) c FROM lots WHERE event_id=? AND status IN ('approved','sold','passed')");
  res.json(events.map((e) => ({ ...e, lot_count: count.get(e.id).c })));
});
app.get("/api/events/:id/lots", (req, res) => {
  res.json(db.prepare(
    `SELECT l.id, l.title, l.description, l.start_price, l.status, l.final_price,
            COALESCE(NULLIF(l.thumb,''), l.image_url) thumb,
            u.name seller_name FROM lots l JOIN users u ON u.id=l.seller_id
     WHERE l.event_id=? AND l.status IN ('approved','sold','passed') ORDER BY l.lot_order, l.id`
  ).all(req.params.id));
});

app.get("/api/lots/:id/images", (req, res) => {
  const lot = db.prepare("SELECT images, image_url FROM lots WHERE id=?").get(req.params.id);
  if (!lot) return res.status(404).json({ error: "Lot not found." });
  res.json(lot.images ? JSON.parse(lot.images) : lot.image_url ? [lot.image_url] : []);
});

/* ---------- Admin ---------- */
app.get("/api/admin/users", auth, requireRole("admin"), (req, res) => {
  res.json(db.prepare("SELECT id,name,email,phone,role,status,deposit_paid,kyc_submitted,kyc_status,id_type,id_number,id_image,created_at FROM users WHERE role!='admin' ORDER BY created_at DESC").all());
});
app.post("/api/admin/users/:id/status", auth, requireRole("admin"), (req, res) => {
  const status = req.body.status === "verified" ? "verified" : "rejected";
  db.prepare("UPDATE users SET status=? WHERE id=?").run(status, req.params.id);
  res.json({ ok: true });
});
app.post("/api/admin/users/:id/kyc", auth, requireRole("admin"), (req, res) => {
  const decision = req.body.status === "approved" ? "approved" : "rejected";
  const target = db.prepare("SELECT id, kyc_status FROM users WHERE id=? AND role!='admin'").get(req.params.id);
  if (!target) return res.status(404).json({ error: "User not found." });
  if (target.kyc_status !== "submitted") return res.status(400).json({ error: "No KYC submission awaiting review." });
  if (decision === "approved") {
    db.prepare("UPDATE users SET kyc_status='approved', status='verified' WHERE id=?").run(target.id);
  } else {
    db.prepare("UPDATE users SET kyc_status='rejected', status='pending' WHERE id=?").run(target.id);
  }
  res.json({ ok: true });
});

app.post("/api/admin/events", auth, requireRole("admin"), (req, res) => {
  const { title, description, starts_at, repeat_weeks = 1, auto_start = 1 } = req.body;
  if (!title || !starts_at) return res.status(400).json({ error: "Title and date are required." });
  const weeks = Math.min(12, Math.max(1, Number(repeat_weeks) || 1));
  const base = new Date(starts_at);
  const ids = [];
  for (let w = 0; w < weeks; w++) {
    const dt = new Date(base.getTime() + w * 7 * 24 * 3600 * 1000).toISOString();
    const t = weeks > 1 ? `${title} · Week ${w + 1}` : title;
    ids.push(db.prepare("INSERT INTO events (title,description,starts_at,auto_start) VALUES (?,?,?,?)")
      .run(t, description || "", dt, auto_start ? 1 : 0).lastInsertRowid);
  }
  res.json({ ids, count: weeks });
});
app.get("/api/admin/lots", auth, requireRole("admin"), (req, res) => {
  res.json(db.prepare(
    `SELECT l.*, u.name seller_name, e.title event_title FROM lots l
     JOIN users u ON u.id=l.seller_id JOIN events e ON e.id=l.event_id ORDER BY l.created_at DESC`
  ).all());
});
app.post("/api/admin/lots/:id/status", auth, requireRole("admin"), (req, res) => {
  const status = req.body.status === "approved" ? "approved" : "rejected";
  const changed = db.prepare("UPDATE lots SET status=? WHERE id=? AND status='pending'").run(status, req.params.id).changes;
  if (changed && status === "approved") {
    const lot = db.prepare("SELECT * FROM lots WHERE id=?").get(req.params.id);
    if (lot) alertSavedSearches(lot);
  }
  res.json({ ok: true });
});

app.put("/api/admin/events/:id", auth, requireRole("admin"), (req, res) => {
  const e = db.prepare("SELECT * FROM events WHERE id=? AND status='scheduled'").get(req.params.id);
  if (!e) return res.status(400).json({ error: "Only scheduled events can be edited." });
  const { title, description, starts_at, auto_start } = req.body;
  db.prepare("UPDATE events SET title=?, description=?, starts_at=?, auto_start=?, auto_flagged=0, reminded=0 WHERE id=?")
    .run(title || e.title, description ?? e.description, starts_at || e.starts_at,
         auto_start === undefined ? e.auto_start : (auto_start ? 1 : 0), e.id);
  res.json({ ok: true });
});

app.post("/api/admin/events/:id/cancel", auth, requireRole("admin"), (req, res) => {
  const e = db.prepare("SELECT * FROM events WHERE id=? AND status='scheduled'").get(req.params.id);
  if (!e) return res.status(400).json({ error: "Only scheduled events can be cancelled." });
  db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(e.id);
  const sellers = db.prepare("SELECT DISTINCT seller_id FROM lots WHERE event_id=? AND status IN ('pending','approved')").all(e.id);
  for (const { seller_id } of sellers)
    notify(seller_id, "Lane cancelled", `${e.title} was cancelled. Relist your items into another upcoming lane from your dashboard.`);
  res.json({ ok: true });
});

app.post("/api/admin/lots/:id/order", auth, requireRole("admin"), (req, res) => {
  db.prepare("UPDATE lots SET lot_order=? WHERE id=?").run(Number(req.body.lot_order) || 0, req.params.id);
  res.json({ ok: true });
});

/* ---------- Relist (inventory recovery for passed / defaulted lots) ---------- */
app.post("/api/lots/:id/relist", auth, (req, res) => {
  const lot = db.prepare("SELECT * FROM lots WHERE id=?").get(req.params.id);
  if (!lot) return res.status(404).json({ error: "Lot not found." });
  const owner = req.user.id === lot.seller_id || req.user.role === "admin";
  if (!owner) return res.status(403).json({ error: "Not your lot." });
  const stranded = db.prepare("SELECT status FROM events WHERE id=?").get(lot.event_id)?.status === "cancelled"
    && ["pending", "approved"].includes(lot.status);
  const eligible = stranded || lot.status === "passed" || (lot.status === "sold" && lot.penalized === 1 && lot.paid === 0);
  if (!eligible) return res.status(400).json({ error: "Only passed or defaulted lots can be relisted." });
  const ev = db.prepare("SELECT id FROM events WHERE id=? AND status='scheduled'").get(req.body.event_id);
  if (!ev) return res.status(400).json({ error: "Choose an upcoming event to relist into." });
  const info = db.prepare(
    `INSERT INTO lots (event_id,seller_id,title,description,image_url,images,thumb,start_price,reserve_price,
                       category,condition,defects,buy_now_price,location,specs,status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'approved')`
  ).run(ev.id, lot.seller_id, lot.title, lot.description, lot.image_url, lot.images, lot.thumb,
        lot.start_price, lot.reserve_price, lot.category, lot.condition, lot.defects, lot.buy_now_price, lot.location, lot.specs);
  if (req.user.role === "admin")
    notify(lot.seller_id, "Lot relisted", `${lot.title} has been relisted into an upcoming lane by HaloBid.`);
  alertSavedSearches({ ...lot, id: info.lastInsertRowid });
  res.json({ id: info.lastInsertRowid });
});

/* ---------- Admin stats overview ---------- */
app.get("/api/admin/stats", auth, requireRole("admin"), (req, res) => {
  const g = (sql, args = []) => db.prepare(sql).get(...args);
  const gmvRow = g("SELECT COALESCE(SUM(final_price),0) v, COUNT(*) c FROM lots WHERE status='sold' AND paid=1");
  const fees = g("SELECT COALESCE(SUM(p.amount - l.final_price),0) v FROM payments p JOIN lots l ON l.id=p.lot_id WHERE p.type='invoice' AND p.status='success'");
  res.json({
    users: {
      total: g("SELECT COUNT(*) c FROM users WHERE role!='admin'").c,
      kyc_pending: g("SELECT COUNT(*) c FROM users WHERE kyc_status='submitted'").c,
      suspended: g("SELECT COUNT(*) c FROM users WHERE status='suspended'").c,
    },
    lots: {
      pending: g("SELECT COUNT(*) c FROM lots WHERE status='pending'").c,
      approved: g("SELECT COUNT(*) c FROM lots WHERE status='approved'").c,
      sold: g("SELECT COUNT(*) c FROM lots WHERE status='sold'").c,
      passed: g("SELECT COUNT(*) c FROM lots WHERE status='passed'").c,
    },
    money: {
      gmv: gmvRow.v, paid_sales: gmvRow.c,
      fees_earned: Math.round(fees.v * 100) / 100,
      deposits_held: g("SELECT COALESCE(SUM(deposit_total),0) v FROM users").v,
      escrow_held: g("SELECT COALESCE(SUM(final_price),0) v FROM lots WHERE escrow_status='held'").v,
    },
    sell_through: (() => {
      const done = g("SELECT COUNT(*) c FROM lots WHERE status IN ('sold','passed')").c;
      const sold = g("SELECT COUNT(*) c FROM lots WHERE status='sold'").c;
      return done ? Math.round((sold / done) * 100) : null;
    })(),
  });
});

/* ---------- Seller ---------- */
app.post("/api/seller/lots", auth, requireRole("seller"), (req, res) => {
  if (req.user.kyc_status !== "approved")
    return res.status(403).json({ error: req.user.kyc_submitted ? "Your KYC is still under review." : "Complete KYC verification before listing items." });
  if (req.user.status !== "verified") return res.status(403).json({ error: "Your account is awaiting verification." });
  const { event_id, title, description, images, thumb, start_price, reserve_price, category, condition, defects, buy_now_price, location, specs } = req.body;
  if (!event_id || !title || !start_price) return res.status(400).json({ error: "Event, title and starting price are required." });
  let imgs = Array.isArray(images) ? images.slice(0, 10) : [];
  imgs = imgs.filter((i) => typeof i === "string" && i.startsWith("data:image") && i.length < 2_000_000);
  const info = db.prepare(
    `INSERT INTO lots (event_id,seller_id,title,description,image_url,images,thumb,start_price,reserve_price,category,condition,defects,buy_now_price,location,specs)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(event_id, req.user.id, title, description || "", imgs[0] || "", JSON.stringify(imgs),
        typeof thumb === "string" && thumb.startsWith("data:image") && thumb.length < 120000 ? thumb : imgs[0] || "",
        Number(start_price), Number(reserve_price || 0),
        CATEGORIES.includes(category) ? category : "Other", condition || "", defects || "",
        buy_now_price ? Number(buy_now_price) : null, location || "",
        JSON.stringify(cleanSpecs(CATEGORIES.includes(category) ? category : "Other", specs)));
  res.json({ id: info.lastInsertRowid });
});
app.put("/api/seller/lots/:id", auth, requireRole("seller"), (req, res) => {
  const lot = db.prepare(
    `SELECT l.*, e.status estatus FROM lots l JOIN events e ON e.id=l.event_id WHERE l.id=? AND l.seller_id=?`
  ).get(req.params.id, req.user.id);
  if (!lot) return res.status(404).json({ error: "Lot not found." });
  if (!["pending", "approved"].includes(lot.status) || lot.estatus !== "scheduled")
    return res.status(400).json({ error: "This lot can no longer be edited." });
  const { title, description, start_price, reserve_price, category, condition, defects, buy_now_price, location, specs } = req.body;
  // Edits to an approved lot go back through review
  db.prepare(
    `UPDATE lots SET title=?, description=?, start_price=?, reserve_price=?, category=?, condition=?, defects=?, buy_now_price=?, location=?, specs=?, status='pending' WHERE id=?`
  ).run(title || lot.title, description ?? lot.description, Number(start_price) || lot.start_price,
        Number(reserve_price || 0), category || lot.category, condition ?? lot.condition,
        defects ?? lot.defects, buy_now_price ? Number(buy_now_price) : null, location ?? lot.location,
        JSON.stringify(cleanSpecs(category || lot.category, specs)), lot.id);
  res.json({ ok: true, back_to_review: lot.status === "approved" });
});

app.delete("/api/seller/lots/:id", auth, requireRole("seller"), (req, res) => {
  const lot = db.prepare(
    `SELECT l.*, e.status estatus FROM lots l JOIN events e ON e.id=l.event_id WHERE l.id=? AND l.seller_id=?`
  ).get(req.params.id, req.user.id);
  if (!lot) return res.status(404).json({ error: "Lot not found." });
  if (!["pending", "approved"].includes(lot.status) || lot.estatus !== "scheduled")
    return res.status(400).json({ error: "This lot can no longer be withdrawn." });
  db.prepare("UPDATE lots SET status='withdrawn' WHERE id=?").run(lot.id);
  res.json({ ok: true });
});

app.get("/api/seller/lots", auth, requireRole("seller"), (req, res) => {
  releaseDueEscrow();
  res.json(db.prepare(
    `SELECT l.*, e.title event_title, e.starts_at, w.name winner_name, d.status delivery_status FROM lots l
     JOIN events e ON e.id=l.event_id LEFT JOIN users w ON w.id=l.winner_id
     LEFT JOIN deliveries d ON d.lot_id=l.id
     WHERE l.seller_id=? ORDER BY l.created_at DESC`
  ).all(req.user.id));
});

/* ---------- Escrow lifecycle ---------- */
function releaseDueEscrow() {
  const due = db.prepare("SELECT id, seller_id, title FROM lots WHERE escrow_status='held' AND inspection_ends <= datetime('now')").all();
  for (const l of due) {
    db.prepare("UPDATE lots SET escrow_status='released' WHERE id=?").run(l.id);
    notify(l.seller_id, "Funds released 💰", `The inspection window for ${l.title} closed with no issues. Your payout is being processed.`, { sms: true });
  }
}
setInterval(releaseDueEscrow, 10 * 60 * 1000);

app.post("/api/escrow/:lotId/confirm", auth, (req, res) => {
  const lot = db.prepare("SELECT * FROM lots WHERE id=? AND winner_id=? AND escrow_status='held'").get(req.params.lotId, req.user.id);
  if (!lot) return res.status(400).json({ error: "Nothing to confirm on this item." });
  db.prepare("UPDATE lots SET escrow_status='released' WHERE id=?").run(lot.id);
  notify(lot.seller_id, "Funds released 💰", `${req.user.name} confirmed receipt of ${lot.title}. Your payout is being processed.`, { sms: true });
  res.json({ ok: true });
});

app.post("/api/escrow/:lotId/dispute", auth, (req, res) => {
  const lot = db.prepare("SELECT * FROM lots WHERE id=? AND winner_id=? AND escrow_status='held'").get(req.params.lotId, req.user.id);
  if (!lot) return res.status(400).json({ error: "Nothing to dispute on this item." });
  db.prepare("UPDATE lots SET escrow_status='disputed' WHERE id=?").run(lot.id);
  notify(lot.seller_id, "Issue raised on your sale", `The buyer reported a problem with ${lot.title}. Funds stay in escrow while HaloBid reviews.`);
  notifyAdmins("Escrow dispute", `Lot #${lot.id} (${lot.title}) was disputed by the buyer.`);
  res.json({ ok: true });
});

/* ---------- Browse & search ---------- */
app.get("/api/lots/search", (req, res) => {
  const { q = "", category = "", min = "", max = "", region = "", offset = 0 } = req.query;
  let sql = `SELECT l.id, l.title, l.description, l.start_price, l.buy_now_price, l.category, l.condition,
                    COALESCE(NULLIF(l.thumb,''), l.image_url) thumb, l.event_id, l.seller_id, l.location, l.specs, l.promoted,
                    u.name seller_name, e.title event_title, e.starts_at, e.status event_status
             FROM lots l JOIN users u ON u.id=l.seller_id JOIN events e ON e.id=l.event_id
             WHERE l.status='approved' AND e.status!='ended'`;
  const args = [];
  if (q) { sql += " AND (l.title LIKE ? OR l.description LIKE ? OR l.specs LIKE ?)"; args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (category) { sql += " AND l.category=?"; args.push(category); }
  if (region) { sql += " AND l.location=?"; args.push(region); }
  if (min) { sql += " AND l.start_price>=?"; args.push(Number(min)); }
  if (max) { sql += " AND l.start_price<=?"; args.push(Number(max)); }
  sql += " ORDER BY l.promoted DESC, e.starts_at, l.id LIMIT 60 OFFSET ?";
  args.push(Math.max(0, Number(offset) || 0));
  res.json(db.prepare(sql).all(...args).map((r) => ({ ...r, specs: r.specs ? JSON.parse(r.specs) : {} })));
});

/* ---------- Lot detail page ---------- */
app.get("/api/lots/:id/detail", (req, res) => {
  const lot = db.prepare(
    `SELECT l.*, u.name seller_name, e.title event_title, e.starts_at, e.status event_status
     FROM lots l JOIN users u ON u.id=l.seller_id JOIN events e ON e.id=l.event_id
     WHERE l.id=? AND l.status IN ('approved','sold','passed')`
  ).get(req.params.id);
  if (!lot) return res.status(404).json({ error: "Lot not found." });
  db.prepare("INSERT INTO lot_views (lot_id, views) VALUES (?,1) ON CONFLICT(lot_id) DO UPDATE SET views=views+1").run(lot.id);
  const rating = db.prepare("SELECT COUNT(*) c, AVG(stars) avg FROM ratings WHERE seller_id=?").get(lot.seller_id);
  const bids = db.prepare(
    `SELECT b.amount, b.created_at, u.name FROM bids b JOIN users u ON u.id=b.bidder_id
     WHERE b.lot_id=? ORDER BY b.id DESC LIMIT 15`
  ).all(lot.id).map((b) => ({
    amount: b.amount, at: b.created_at,
    bidder: b.name.split(" ")[0] + " " + (b.name.split(" ")[1]?.[0] || "").toUpperCase() + ".",
  }));
  const similar = db.prepare(
    `SELECT l.id, l.title, l.start_price, l.buy_now_price, l.condition,
            COALESCE(NULLIF(l.thumb,''), l.image_url) thumb
     FROM lots l JOIN events e ON e.id=l.event_id
     WHERE l.category=? AND l.id!=? AND l.status='approved' AND e.status!='ended' ORDER BY l.id DESC LIMIT 4`
  ).all(lot.category, lot.id);
  const { images, id_image, specs, ...pub } = lot;
  res.json({
    ...pub,
    specs: specs ? JSON.parse(specs) : {},
    spec_schema: SPEC_SCHEMAS[lot.category] || SPEC_SCHEMAS.Other,
    images: images ? JSON.parse(images) : lot.image_url ? [lot.image_url] : [],
    seller_rating: { count: rating.c, avg: rating.avg ? Math.round(rating.avg * 10) / 10 : null },
    bids, similar,
  });
});

/* ---------- Results archive (sold prices) ---------- */
app.get("/api/results", (req, res) => {
  const { q = "", category = "" } = req.query;
  let sql = `SELECT l.id, l.title, l.category, l.condition, l.final_price, l.start_price, l.location,
                    COALESCE(NULLIF(l.thumb,''), l.image_url) thumb, e.title event_title, e.starts_at
             FROM lots l JOIN events e ON e.id=l.event_id WHERE l.status='sold' AND l.final_price IS NOT NULL`;
  const args = [];
  if (q) { sql += " AND l.title LIKE ?"; args.push(`%${q}%`); }
  if (category) { sql += " AND l.category=?"; args.push(category); }
  sql += " ORDER BY l.id DESC LIMIT 60";
  res.json(db.prepare(sql).all(...args));
});

/* ---------- Bidding power ---------- */
app.get("/api/power", auth, (req, res) =>
  res.json({ deposit_total: req.user.deposit_total || 0, power: biddingPower(req.user) }));

function tradeGate(user, { needDeposit = false } = {}) {
  if (user?.status === "suspended") return "Your account is suspended after unpaid wins. Contact support.";
  if (!user || user.role !== "bidder" || user.status !== "verified") return "Only verified bidders can do this.";
  if (user.kyc_status !== "approved") return "Your KYC must be approved first.";
  if (needDeposit && !user.deposit_paid) return "Pay your bidder deposit first.";
  return null;
}

/* ---------- Pre-bidding ---------- */
app.get("/api/prebids/mine", auth, (req, res) => {
  const rows = db.prepare("SELECT lot_id, max FROM prebids WHERE user_id=?").all(req.user.id);
  res.json(Object.fromEntries(rows.map((r) => [r.lot_id, r.max])));
});
app.post("/api/prebids", auth, (req, res) => {
  const gate = tradeGate(req.user, { needDeposit: true });
  if (gate) return res.status(403).json({ error: gate });
  const { lot_id, max } = req.body;
  const lot = db.prepare(
    "SELECT l.*, e.status estatus FROM lots l JOIN events e ON e.id=l.event_id WHERE l.id=? AND l.status='approved'"
  ).get(lot_id);
  if (!lot || lot.estatus !== "scheduled") return res.status(400).json({ error: "Pre-bids close once the lane opens." });
  if (!Number(max) || Number(max) < lot.start_price)
    return res.status(400).json({ error: `Your max must be at least the GH₵ ${lot.start_price.toLocaleString()} opening bid.` });
  const power = biddingPower(req.user);
  if (Number(max) > power)
    return res.status(400).json({ error: `Your max exceeds your GH₵ ${power.toLocaleString()} bidding power. Top up your deposit to raise it.` });
  db.prepare("INSERT INTO prebids (user_id, lot_id, max) VALUES (?,?,?) ON CONFLICT(user_id, lot_id) DO UPDATE SET max=excluded.max")
    .run(req.user.id, lot_id, Number(max));
  res.json({ ok: true, max: Number(max) });
});

/* ---------- Buy It Now ---------- */
function isBlocked(sellerId, bidderId) {
  return !!db.prepare("SELECT id FROM blocked_bidders WHERE seller_id=? AND bidder_id=?").get(sellerId, bidderId);
}
app.post("/api/lots/:id/buy-now", auth, (req, res) => {
  const gate = tradeGate(req.user);
  if (gate) return res.status(403).json({ error: gate });
  const lot = db.prepare(
    `SELECT l.*, e.status estatus FROM lots l JOIN events e ON e.id=l.event_id
     WHERE l.id=? AND l.status='approved' AND l.buy_now_price IS NOT NULL`
  ).get(req.params.id);
  if (!lot || lot.estatus === "live") return res.status(400).json({ error: "Buy It Now isn't available on this lot." });
  if (isBlocked(lot.seller_id, req.user.id)) return res.status(403).json({ error: "This seller isn't accepting your bids." });
  db.prepare("UPDATE lots SET status='sold', final_price=?, winner_id=?, pay_deadline=datetime('now','+2 days') WHERE id=?")
    .run(lot.buy_now_price, req.user.id, lot.id);
  db.prepare("INSERT INTO payments (user_id, lot_id, type, amount, status) VALUES (?,?, 'invoice', ?, 'pending')")
    .run(req.user.id, lot.id, withFee(lot.buy_now_price));
  notify(lot.seller_id, "Sold via Buy It Now! ⚡", `${lot.title} sold instantly for GH₵ ${lot.buy_now_price.toLocaleString()}.`, { sms: true });
  notify(req.user.id, "You bought it! ⚡", `${lot.title} is yours — pay from your dashboard to start the escrow.`);
  res.json({ ok: true });
});

/* ---------- Make an Offer & counteroffers (Copart-style) ---------- */
function sellLotViaOffer(lot, buyerId, price) {
  db.prepare("UPDATE lots SET status='sold', final_price=?, winner_id=?, pay_deadline=datetime('now','+2 days') WHERE id=?")
    .run(price, buyerId, lot.id);
  db.prepare("INSERT INTO payments (user_id, lot_id, type, amount, status) VALUES (?,?, 'invoice', ?, 'pending')")
    .run(buyerId, lot.id, withFee(price));
  db.prepare("UPDATE offers SET status='expired' WHERE lot_id=? AND status IN ('pending','countered')").run(lot.id);
}

app.post("/api/lots/:id/offers", auth, (req, res) => {
  const gate = tradeGate(req.user);
  if (gate) return res.status(403).json({ error: gate });
  const lot = db.prepare(
    `SELECT l.*, e.status estatus FROM lots l JOIN events e ON e.id=l.event_id WHERE l.id=? AND l.status='approved'`
  ).get(req.params.id);
  if (!lot || lot.estatus !== "scheduled") return res.status(400).json({ error: "Offers close once the lane opens." });
  if (isBlocked(lot.seller_id, req.user.id)) return res.status(403).json({ error: "This seller isn't accepting your offers." });
  const amount = Number(req.body.amount);
  if (!amount || amount <= 0) return res.status(400).json({ error: "Enter a real offer amount." });
  if (db.prepare("SELECT id FROM offers WHERE lot_id=? AND buyer_id=? AND status IN ('pending','countered')").get(lot.id, req.user.id))
    return res.status(400).json({ error: "You already have an open offer on this lot." });
  const info = db.prepare("INSERT INTO offers (lot_id, buyer_id, amount) VALUES (?,?,?)").run(lot.id, req.user.id, amount);
  notify(lot.seller_id, "💬 New offer received",
    `${req.user.name.split(" ")[0]} offered GH₵ ${amount.toLocaleString()} for ${lot.title}. Accept, counter, or decline from your dashboard.`, { sms: true });
  res.json({ id: info.lastInsertRowid });
});

app.get("/api/seller/offers", auth, requireRole("seller"), (req, res) => {
  res.json(db.prepare(
    `SELECT o.*, l.title, l.start_price, l.buy_now_price, u.name buyer_name FROM offers o
     JOIN lots l ON l.id=o.lot_id JOIN users u ON u.id=o.buyer_id
     WHERE l.seller_id=? AND o.status IN ('pending','countered') ORDER BY o.id DESC`
  ).all(req.user.id));
});

app.get("/api/lots/:id/my-offer", auth, (req, res) => {
  res.json(db.prepare(
    "SELECT * FROM offers WHERE lot_id=? AND buyer_id=? ORDER BY id DESC"
  ).get(req.params.id, req.user.id) || null);
});

app.post("/api/offers/:id/respond", auth, requireRole("seller"), (req, res) => {
  const o = db.prepare(
    `SELECT o.*, l.seller_id, l.title, l.status lstatus FROM offers o JOIN lots l ON l.id=o.lot_id WHERE o.id=?`
  ).get(req.params.id);
  if (!o || o.seller_id !== req.user.id) return res.status(404).json({ error: "Offer not found." });
  if (o.status !== "pending" || o.lstatus !== "approved") return res.status(400).json({ error: "This offer can no longer be actioned." });
  const { action, counter_amount } = req.body;
  if (action === "accept") {
    const lot = db.prepare("SELECT * FROM lots WHERE id=?").get(o.lot_id);
    db.prepare("UPDATE offers SET status='accepted' WHERE id=?").run(o.id);
    sellLotViaOffer(lot, o.buyer_id, o.amount);
    notify(o.buyer_id, "Offer accepted! 🎉", `Your GH₵ ${o.amount.toLocaleString()} offer on ${o.title} was accepted — pay within 48h from your dashboard.`, { sms: true });
  } else if (action === "counter") {
    const c = Number(counter_amount);
    if (!c || c <= o.amount) return res.status(400).json({ error: "Counter must be above the buyer's offer." });
    db.prepare("UPDATE offers SET status='countered', counter_amount=? WHERE id=?").run(c, o.id);
    notify(o.buyer_id, "💬 Seller countered", `The seller countered your offer on ${o.title} at GH₵ ${c.toLocaleString()}. Accept it from the lot page.`);
  } else {
    db.prepare("UPDATE offers SET status='declined' WHERE id=?").run(o.id);
    notify(o.buyer_id, "Offer declined", `Your offer on ${o.title} was declined — you can still bid when the lane opens.`);
  }
  res.json({ ok: true });
});

app.post("/api/offers/:id/accept-counter", auth, (req, res) => {
  const o = db.prepare("SELECT * FROM offers WHERE id=? AND buyer_id=? AND status='countered'").get(req.params.id, req.user.id);
  if (!o) return res.status(400).json({ error: "No counter to accept." });
  const lot = db.prepare("SELECT * FROM lots WHERE id=? AND status='approved'").get(o.lot_id);
  if (!lot) return res.status(400).json({ error: "This lot is no longer available." });
  db.prepare("UPDATE offers SET status='accepted' WHERE id=?").run(o.id);
  sellLotViaOffer(lot, o.buyer_id, o.counter_amount);
  notify(lot.seller_id, "Counter accepted ✓", `${lot.title} sold at your GH₵ ${o.counter_amount.toLocaleString()} counter. Invoice sent to the buyer.`, { sms: true });
  res.json({ ok: true });
});

/* ---------- Lot Q&A ---------- */
app.get("/api/lots/:id/questions", (req, res) => {
  res.json(db.prepare(
    `SELECT q.id, q.question, q.answer, q.created_at, u.name asker FROM questions q
     JOIN users u ON u.id=q.asker_id WHERE q.lot_id=? ORDER BY q.id DESC LIMIT 30`
  ).all(req.params.id).map((q) => ({ ...q, asker: q.asker.split(" ")[0] })));
});
app.post("/api/lots/:id/questions", auth, (req, res) => {
  const text = String(req.body.question || "").trim().slice(0, 300);
  if (!text) return res.status(400).json({ error: "Type your question first." });
  const lot = db.prepare("SELECT id, seller_id, title FROM lots WHERE id=? AND status IN ('approved','sold')").get(req.params.id);
  if (!lot) return res.status(404).json({ error: "Lot not found." });
  db.prepare("INSERT INTO questions (lot_id, asker_id, question) VALUES (?,?,?)").run(lot.id, req.user.id, text);
  notify(lot.seller_id, "❓ Question on your lot", `Someone asked about ${lot.title}. Answer it from your dashboard to build buyer confidence.`);
  res.json({ ok: true });
});
app.post("/api/questions/:id/answer", auth, requireRole("seller"), (req, res) => {
  const q = db.prepare(
    "SELECT q.*, l.seller_id, l.title FROM questions q JOIN lots l ON l.id=q.lot_id WHERE q.id=?"
  ).get(req.params.id);
  if (!q || q.seller_id !== req.user.id) return res.status(404).json({ error: "Question not found." });
  const ans = String(req.body.answer || "").trim().slice(0, 400);
  if (!ans) return res.status(400).json({ error: "Type your answer." });
  db.prepare("UPDATE questions SET answer=? WHERE id=?").run(ans, q.id);
  notify(q.asker_id, "✅ Your question was answered", `The seller replied about ${q.title}.`);
  res.json({ ok: true });
});
app.get("/api/seller/questions", auth, requireRole("seller"), (req, res) => {
  res.json(db.prepare(
    `SELECT q.id, q.question, q.created_at, l.title, u.name asker FROM questions q
     JOIN lots l ON l.id=q.lot_id JOIN users u ON u.id=q.asker_id
     WHERE l.seller_id=? AND q.answer IS NULL ORDER BY q.id DESC`
  ).all(req.user.id).map((q) => ({ ...q, asker: q.asker.split(" ")[0] })));
});

/* ---------- Follow sellers ---------- */
app.post("/api/follow/:sellerId", auth, (req, res) => {
  const ex = db.prepare("SELECT id FROM follows WHERE user_id=? AND seller_id=?").get(req.user.id, req.params.sellerId);
  if (ex) db.prepare("DELETE FROM follows WHERE id=?").run(ex.id);
  else db.prepare("INSERT INTO follows (user_id, seller_id) VALUES (?,?)").run(req.user.id, req.params.sellerId);
  res.json({ following: !ex });
});
app.get("/api/follow/mine", auth, (req, res) =>
  res.json(db.prepare("SELECT seller_id FROM follows WHERE user_id=?").all(req.user.id).map((r) => r.seller_id)));

/* ---------- Two-way feedback: sellers rate buyers ---------- */
app.post("/api/buyer-ratings", auth, requireRole("seller"), (req, res) => {
  const { lot_id, stars, comment } = req.body;
  const lot = db.prepare("SELECT * FROM lots WHERE id=? AND seller_id=? AND status='sold' AND paid=1").get(lot_id, req.user.id);
  if (!lot) return res.status(400).json({ error: "You can rate a buyer once they've paid." });
  const n = Math.max(1, Math.min(5, Number(stars) || 0));
  try {
    db.prepare("INSERT INTO buyer_ratings (lot_id, buyer_id, seller_id, stars, comment) VALUES (?,?,?,?,?)")
      .run(lot_id, lot.winner_id, req.user.id, n, (comment || "").slice(0, 300));
  } catch { return res.status(400).json({ error: "Already rated." }); }
  notify(lot.winner_id, `New ${n}★ buyer rating`, `${req.user.name} rated you as a buyer on ${lot.title}.`);
  res.json({ ok: true });
});
app.get("/api/buyer-rating/me", auth, (req, res) => {
  const r = db.prepare("SELECT COUNT(*) c, AVG(stars) avg FROM buyer_ratings WHERE buyer_id=?").get(req.user.id);
  res.json({ count: r.c, avg: r.avg ? Math.round(r.avg * 10) / 10 : null });
});

/* ---------- Blocked bidders ---------- */
app.get("/api/seller/blocked", auth, requireRole("seller"), (req, res) => {
  res.json(db.prepare(
    "SELECT b.bidder_id, u.name FROM blocked_bidders b JOIN users u ON u.id=b.bidder_id WHERE b.seller_id=?"
  ).all(req.user.id));
});
app.post("/api/seller/blocked/:bidderId", auth, requireRole("seller"), (req, res) => {
  const ex = db.prepare("SELECT id FROM blocked_bidders WHERE seller_id=? AND bidder_id=?").get(req.user.id, req.params.bidderId);
  if (ex) db.prepare("DELETE FROM blocked_bidders WHERE id=?").run(ex.id);
  else db.prepare("INSERT INTO blocked_bidders (seller_id, bidder_id) VALUES (?,?)").run(req.user.id, req.params.bidderId);
  res.json({ blocked: !ex });
});

/* ---------- Seller analytics ---------- */
app.get("/api/seller/analytics", auth, requireRole("seller"), (req, res) => {
  const g = (sql) => db.prepare(sql).get(req.user.id);
  const sold = g("SELECT COUNT(*) c, COALESCE(SUM(final_price),0) v FROM lots WHERE seller_id=? AND status='sold'");
  const done = g("SELECT COUNT(*) c FROM lots WHERE seller_id=? AND status IN ('sold','passed')").c;
  const rating = g("SELECT COUNT(*) c, AVG(stars) avg FROM ratings WHERE seller_id=?");
  const lots = db.prepare(
    `SELECT l.id, l.title, l.status, l.start_price, l.final_price, l.promoted,
            COALESCE(v.views,0) views,
            (SELECT COUNT(*) FROM watchlist w WHERE w.lot_id=l.id) watchers,
            (SELECT COUNT(*) FROM bids b WHERE b.lot_id=l.id) bids
     FROM lots l LEFT JOIN lot_views v ON v.lot_id=l.id
     WHERE l.seller_id=? ORDER BY l.id DESC LIMIT 40`
  ).all(req.user.id);
  res.json({
    revenue: sold.v, sold: sold.c,
    sell_through: done ? Math.round((sold.c / done) * 100) : null,
    avg_premium: sold.c ? Math.round(((sold.v / sold.c)) * 100) / 100 : 0,
    rating: { count: rating.c, avg: rating.avg ? Math.round(rating.avg * 10) / 10 : null },
    followers: db.prepare("SELECT COUNT(*) c FROM follows WHERE seller_id=?").get(req.user.id).c,
    lots,
  });
});

/* ---------- Promoted listings (revenue) ---------- */
app.post("/api/seller/lots/:id/promote", auth, requireRole("seller"), async (req, res) => {
  const lot = db.prepare("SELECT * FROM lots WHERE id=? AND seller_id=? AND status='approved' AND promoted=0").get(req.params.id, req.user.id);
  if (!lot) return res.status(400).json({ error: "Only approved, un-promoted lots can be promoted." });
  const fee = Number(process.env.PROMO_FEE || 50);
  const data = await paystack("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: req.user.email, amount: Math.round(fee * 100), currency: "GHS",
      channels: ["mobile_money", "card"],
      callback_url: `${CLIENT_URL}/pay/callback`,
      metadata: { user_id: req.user.id, type: "promo", lot_id: lot.id },
    }),
  });
  if (!data.status) return res.status(502).json({ error: "Could not start payment." });
  db.prepare("INSERT INTO payments (user_id, lot_id, type, amount, reference) VALUES (?,?, 'promo', ?, ?)")
    .run(req.user.id, lot.id, fee, data.data.reference);
  res.json({ url: data.data.authorization_url });
});

/* ---------- Price guidance ---------- */
app.get("/api/price-guide", auth, (req, res) => {
  const { category = "", q = "" } = req.query;
  let sql = "SELECT final_price FROM lots WHERE status='sold' AND final_price IS NOT NULL";
  const args = [];
  if (category) { sql += " AND category=?"; args.push(category); }
  if (q) { sql += " AND title LIKE ?"; args.push(`%${q}%`); }
  const prices = db.prepare(sql + " ORDER BY id DESC LIMIT 30").all(...args).map((r) => r.final_price).sort((a, b) => a - b);
  if (!prices.length) return res.json({ count: 0 });
  res.json({
    count: prices.length,
    low: prices[0], high: prices[prices.length - 1],
    median: prices[Math.floor(prices.length / 2)],
  });
});

/* ---------- Recommendations ---------- */
app.get("/api/recommendations", auth, (req, res) => {
  const cats = db.prepare(
    `SELECT l.category c, COUNT(*) n FROM (
       SELECT lot_id FROM watchlist WHERE user_id=$u
       UNION ALL SELECT lot_id FROM bids WHERE bidder_id=$u
       UNION ALL SELECT id FROM lots WHERE winner_id=$u
     ) x JOIN lots l ON l.id=x.lot_id GROUP BY l.category ORDER BY n DESC LIMIT 3`
  ).all({ u: req.user.id }).map((r) => r.c);
  let rows;
  if (cats.length) {
    rows = db.prepare(
      `SELECT l.id, l.title, l.start_price, l.buy_now_price, COALESCE(NULLIF(l.thumb,''), l.image_url) thumb
       FROM lots l JOIN events e ON e.id=l.event_id
       WHERE l.status='approved' AND e.status!='ended' AND l.category IN (${cats.map(() => "?").join(",")})
         AND l.id NOT IN (SELECT lot_id FROM watchlist WHERE user_id=?)
       ORDER BY l.id DESC LIMIT 8`
    ).all(...cats, req.user.id);
  } else {
    rows = db.prepare(
      `SELECT l.id, l.title, l.start_price, l.buy_now_price, COALESCE(NULLIF(l.thumb,''), l.image_url) thumb
       FROM lots l JOIN events e ON e.id=l.event_id
       WHERE l.status='approved' AND e.status!='ended' ORDER BY l.id DESC LIMIT 8`
    ).all();
  }
  res.json(rows);
});

/* ---------- Payment history ---------- */
app.get("/api/payments/history", auth, (req, res) => {
  res.json(db.prepare(
    `SELECT p.id, p.type, p.amount, p.status, p.reference, p.created_at, l.title lot_title
     FROM payments p LEFT JOIN lots l ON l.id=p.lot_id
     WHERE p.user_id=? ORDER BY p.id DESC LIMIT 50`
  ).all(req.user.id));
});

/* ---------- Seller stores & ratings ---------- */
app.get("/api/store/:sellerId", (req, res) => {
  const seller = db.prepare("SELECT id, name, created_at FROM users WHERE id=? AND role='seller'").get(req.params.sellerId);
  if (!seller) return res.status(404).json({ error: "Store not found." });
  const agg = db.prepare("SELECT COUNT(*) c, AVG(stars) avg FROM ratings WHERE seller_id=?").get(seller.id);
  const reviews = db.prepare(
    `SELECT r.stars, r.comment, r.created_at, u.name buyer_name, l.title FROM ratings r
     JOIN users u ON u.id=r.buyer_id JOIN lots l ON l.id=r.lot_id WHERE r.seller_id=? ORDER BY r.id DESC LIMIT 20`
  ).all(seller.id);
  const lots = db.prepare(
    `SELECT id, title, start_price, buy_now_price, final_price, status, condition, category,
            COALESCE(NULLIF(thumb,''), image_url) thumb
     FROM lots WHERE seller_id=? AND status IN ('approved','sold') ORDER BY id DESC LIMIT 30`
  ).all(seller.id);
  res.json({ seller, rating: { count: agg.c, avg: agg.avg ? Math.round(agg.avg * 10) / 10 : null }, reviews, lots });
});

app.post("/api/ratings", auth, (req, res) => {
  const { lot_id, stars, comment } = req.body;
  const lot = db.prepare("SELECT * FROM lots WHERE id=? AND winner_id=? AND escrow_status='released'").get(lot_id, req.user.id);
  if (!lot) return res.status(400).json({ error: "You can rate once the sale completes." });
  const n = Math.max(1, Math.min(5, Number(stars) || 0));
  try {
    db.prepare("INSERT INTO ratings (lot_id, seller_id, buyer_id, stars, comment) VALUES (?,?,?,?,?)")
      .run(lot_id, lot.seller_id, req.user.id, n, (comment || "").slice(0, 300));
  } catch { return res.status(400).json({ error: "You've already rated this sale." }); }
  notify(lot.seller_id, `New ${n}★ review`, `${req.user.name} rated your sale of ${lot.title}.`);
  res.json({ ok: true });
});

/* ---------- Saved searches & alerts ---------- */
app.get("/api/saved-searches", auth, (req, res) => {
  res.json(db.prepare("SELECT * FROM saved_searches WHERE user_id=? ORDER BY id DESC").all(req.user.id));
});
app.post("/api/saved-searches", auth, (req, res) => {
  const { query = "", category = "", max_price = null } = req.body;
  if (!query && !category && !max_price) return res.status(400).json({ error: "Add a keyword, category or max price to save." });
  db.prepare("INSERT INTO saved_searches (user_id, query, category, max_price) VALUES (?,?,?,?)")
    .run(req.user.id, query, category, max_price ? Number(max_price) : null);
  res.json({ ok: true });
});
app.delete("/api/saved-searches/:id", auth, (req, res) => {
  db.prepare("DELETE FROM saved_searches WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  res.json({ ok: true });
});

function alertSavedSearches(lot) {
  const searches = db.prepare("SELECT * FROM saved_searches").all();
  const seen = new Set();
  for (const sch of searches) {
    if (seen.has(sch.user_id) || sch.user_id === lot.seller_id) continue;
    const qOk = !sch.query || lot.title.toLowerCase().includes(sch.query.toLowerCase()) || (lot.description || "").toLowerCase().includes(sch.query.toLowerCase());
    const cOk = !sch.category || sch.category === lot.category;
    const pOk = !sch.max_price || lot.start_price <= sch.max_price;
    if (qOk && cOk && pOk) {
      seen.add(sch.user_id);
      notify(sch.user_id, "🔎 New lot matches your alert",
        `${lot.title} · starts GH₵ ${lot.start_price.toLocaleString()}. Pre-bid before the lane opens.`);
    }
  }
}

/* ---------- HaloRide deliveries ---------- */
function halorideLink(d, lotTitle) {
  const q = new URLSearchParams({
    ref: "HB-" + String(d.id).padStart(5, "0"),
    item: lotTitle || "",
    pickup: d.pickup_address || "",
    dropoff: d.dropoff_address,
    phone: d.dropoff_phone,
  });
  return `${HALORIDE_URL}/request?${q.toString()}`;
}

app.post("/api/deliveries", auth, (req, res) => {
  const { lot_id, dropoff_address, dropoff_phone, note } = req.body;
  if (!dropoff_address || !dropoff_phone) return res.status(400).json({ error: "Delivery address and phone are required." });
  const lot = db.prepare(
    `SELECT l.*, s.name seller_name, s.phone seller_phone FROM lots l JOIN users s ON s.id=l.seller_id
     WHERE l.id=? AND l.winner_id=? AND l.paid=1`
  ).get(lot_id, req.user.id);
  if (!lot) return res.status(400).json({ error: "Delivery is available once the item is paid for." });
  if (db.prepare("SELECT id FROM deliveries WHERE lot_id=?").get(lot_id))
    return res.status(400).json({ error: "A delivery has already been requested for this item." });
  const info = db.prepare(
    "INSERT INTO deliveries (lot_id, buyer_id, pickup_address, dropoff_address, dropoff_phone, note) VALUES (?,?,?,?,?,?)"
  ).run(lot_id, req.user.id, "", dropoff_address, dropoff_phone, note || "");
  const d = db.prepare("SELECT * FROM deliveries WHERE id=?").get(info.lastInsertRowid);
  notify(lot.seller_id, "🚚 HaloRide pickup requested",
    `The buyer of ${lot.title} requested delivery via HaloRide. Have the item ready for pickup.`, { sms: true });
  notifyAdmins("New HaloRide delivery", `Lot #${lot.id} (${lot.title}) → ${dropoff_address}`);
  res.json({ ...d, haloride_url: halorideLink(d, lot.title) });
});

app.get("/api/admin/deliveries", auth, requireRole("admin"), (req, res) => {
  res.json(db.prepare(
    `SELECT d.*, l.title, s.name seller_name, s.phone seller_phone, b.name buyer_name
     FROM deliveries d JOIN lots l ON l.id=d.lot_id
     JOIN users s ON s.id=l.seller_id JOIN users b ON b.id=d.buyer_id ORDER BY d.id DESC`
  ).all());
});

const DELIVERY_FLOW = ["requested", "accepted", "in_transit", "delivered"];
function updateDelivery(id, status) {
  const d = db.prepare(
    "SELECT d.*, l.title, l.seller_id FROM deliveries d JOIN lots l ON l.id=d.lot_id WHERE d.id=?"
  ).get(id);
  if (!d || !DELIVERY_FLOW.includes(status)) return null;
  db.prepare("UPDATE deliveries SET status=? WHERE id=?").run(status, id);
  const labels = { accepted: "Rider assigned — pickup on the way", in_transit: "Your item is on the move", delivered: "Delivered ✓" };
  if (labels[status]) {
    notify(d.buyer_id, `🚚 ${labels[status]}`, `${d.title} · HaloRide ref HB-${String(d.id).padStart(5, "0")}`, { sms: status !== "accepted" });
    notify(d.seller_id, `🚚 Delivery update: ${status.replace("_", " ")}`, d.title);
  }
  return d;
}

app.post("/api/admin/deliveries/:id/status", auth, requireRole("admin"), (req, res) => {
  const d = updateDelivery(req.params.id, req.body.status);
  if (!d) return res.status(400).json({ error: "Invalid delivery or status." });
  res.json({ ok: true });
});

// HaloRide webhook — wire this URL into HaloRide when its API goes live
app.post("/api/haloride/webhook", (req, res) => {
  if (!HALORIDE_WEBHOOK_SECRET || req.headers["x-haloride-secret"] !== HALORIDE_WEBHOOK_SECRET)
    return res.status(401).json({ error: "Bad signature" });
  const { ref, status, haloride_ref } = req.body;
  const id = Number(String(ref || "").replace("HB-", ""));
  const d = updateDelivery(id, status);
  if (d && haloride_ref) db.prepare("UPDATE deliveries SET haloride_ref=? WHERE id=?").run(haloride_ref, id);
  res.json({ ok: !!d });
});

/* ---------- Non-payment penalties ---------- */
function penalizeNonPayers() {
  const overdue = db.prepare(
    `SELECT l.id, l.title, l.winner_id, l.seller_id FROM lots l
     WHERE l.status='sold' AND l.paid=0 AND l.penalized=0 AND l.winner_id IS NOT NULL
       AND l.pay_deadline IS NOT NULL AND l.pay_deadline <= datetime('now')`
  ).all();
  for (const l of overdue) {
    db.prepare("UPDATE lots SET penalized=1 WHERE id=?").run(l.id);
    const u = db.prepare("SELECT * FROM users WHERE id=?").get(l.winner_id);
    if (!u) continue;
    const strikes = (u.strikes || 0) + 1;
    const suspend = strikes >= 2;
    db.prepare("UPDATE users SET strikes=?, deposit_paid=0" + (suspend ? ", status='suspended'" : "") + " WHERE id=?")
      .run(strikes, u.id);
    notify(u.id, "Deposit forfeited ⚠️",
      `You didn't pay for ${l.title} within 48 hours. Your bidder deposit has been forfeited${suspend ? " and your account is suspended" : " — a second default suspends your account"}.`, { sms: true });
    notify(l.seller_id, "Buyer defaulted on payment",
      `The winner of ${l.title} didn't pay in time. You're free to relist it in an upcoming lane.`);
  }
}
setInterval(penalizeNonPayers, 10 * 60 * 1000);

/* ---------- Notifications ---------- */
app.get("/api/notifications", auth, (req, res) => {
  const items = db.prepare("SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 20").all(req.user.id);
  const unread = db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read=0").get(req.user.id).c;
  res.json({ items, unread });
});
app.post("/api/notifications/read", auth, (req, res) => {
  db.prepare("UPDATE notifications SET read=1 WHERE user_id=?").run(req.user.id);
  res.json({ ok: true });
});

/* ---------- Watchlist ---------- */
app.get("/api/watchlist", auth, (req, res) => {
  res.json(db.prepare("SELECT lot_id FROM watchlist WHERE user_id=?").all(req.user.id).map((r) => r.lot_id));
});
app.get("/api/watchlist/lots", auth, (req, res) => {
  res.json(db.prepare(
    `SELECT l.id, l.title, l.start_price, l.buy_now_price, l.status, l.final_price, l.location, l.condition,
            COALESCE(NULLIF(l.thumb,''), l.image_url) thumb,
            e.id event_id, e.title event_title, e.starts_at, e.status event_status
     FROM watchlist w JOIN lots l ON l.id=w.lot_id JOIN events e ON e.id=l.event_id
     WHERE w.user_id=? ORDER BY e.starts_at, l.id`
  ).all(req.user.id));
});

app.post("/api/watchlist/:lotId", auth, (req, res) => {
  const exists = db.prepare("SELECT id FROM watchlist WHERE user_id=? AND lot_id=?").get(req.user.id, req.params.lotId);
  if (exists) db.prepare("DELETE FROM watchlist WHERE id=?").run(exists.id);
  else db.prepare("INSERT INTO watchlist (user_id, lot_id) VALUES (?,?)").run(req.user.id, req.params.lotId);
  res.json({ watched: !exists });
});

/* ---------- Bidder ---------- */
app.get("/api/bidder/wins", auth, (req, res) => {
  releaseDueEscrow();
  const rows = db.prepare(
    `SELECT l.*, e.title event_title, p.status pay_status, p.id payment_id,
            d.id delivery_id, d.status delivery_status, r.id rating_id
     FROM lots l JOIN events e ON e.id=l.event_id
     LEFT JOIN ratings r ON r.lot_id=l.id
     LEFT JOIN payments p ON p.lot_id=l.id AND p.type='invoice' AND p.user_id=?
     LEFT JOIN deliveries d ON d.lot_id=l.id
     WHERE l.winner_id=? ORDER BY l.id DESC`
  ).all(req.user.id, req.user.id);
  res.json(rows.map((r) => ({
    ...r,
    haloride_url: r.delivery_id ? halorideLink({ id: r.delivery_id, dropoff_address: "", dropoff_phone: "" }, r.title) : null,
  })));
});

/* ---------- Admin payouts ---------- */
app.get("/api/admin/payouts", auth, requireRole("admin"), (req, res) => {
  releaseDueEscrow();
  penalizeNonPayers();
  res.json(db.prepare(
    `SELECT l.id, l.title, l.final_price, l.escrow_status, l.inspection_ends, l.paid_out,
            s.name seller_name, s.phone seller_phone, s.payout_momo, s.payout_network, w.name buyer_name
     FROM lots l JOIN users s ON s.id=l.seller_id LEFT JOIN users w ON w.id=l.winner_id
     WHERE l.status='sold' AND l.paid=1 ORDER BY l.id DESC`
  ).all());
});
app.post("/api/admin/payouts/:lotId/paid", auth, requireRole("admin"), (req, res) => {
  const lot = db.prepare("SELECT * FROM lots WHERE id=? AND escrow_status='released' AND paid_out=0").get(req.params.lotId);
  if (!lot) return res.status(400).json({ error: "Payout not ready — funds must be released first." });
  db.prepare("UPDATE lots SET paid_out=1 WHERE id=?").run(lot.id);
  notify(lot.seller_id, "Payout sent ✓", `Your payout of GH₵ ${lot.final_price.toLocaleString()} for ${lot.title} is on its way.`, { sms: true });
  res.json({ ok: true });
});

/* ---------- Payments (Paystack) ---------- */
async function paystack(path, opts = {}) {
  const r = await fetch(`https://api.paystack.co${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${PAYSTACK_SECRET}`, "Content-Type": "application/json" },
  });
  return r.json();
}

app.post("/api/payments/init", auth, async (req, res) => {
  const { type, lot_id } = req.body;
  let amount, meta = {};
  if (type === "deposit") {
    amount = DEPOSIT_AMOUNT; // each payment adds one deposit unit of bidding power
  } else if (type === "invoice") {
    const lot = db.prepare("SELECT * FROM lots WHERE id=? AND winner_id=? AND paid=0").get(lot_id, req.user.id);
    if (!lot) return res.status(400).json({ error: "No unpaid invoice found for this item." });
    amount = withFee(lot.final_price); // hammer + buyer premium
    meta.lot_id = lot.id;
  } else return res.status(400).json({ error: "Unknown payment type." });

  const data = await paystack("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: req.user.email,
      amount: Math.round(amount * 100), // pesewas
      currency: "GHS",
      channels: ["mobile_money", "card"],
      callback_url: `${CLIENT_URL}/pay/callback`,
      metadata: { user_id: req.user.id, type, ...meta },
    }),
  });
  if (!data.status) return res.status(502).json({ error: "Could not start payment. Try again." });
  db.prepare("INSERT INTO payments (user_id, lot_id, type, amount, reference) VALUES (?,?,?,?,?)")
    .run(req.user.id, lot_id || null, type, amount, data.data.reference);
  res.json({ url: data.data.authorization_url, reference: data.data.reference });
});

app.post("/api/deposit/refund", auth, async (req, res) => {
  if (req.user.role !== "bidder" || !req.user.deposit_paid)
    return res.status(400).json({ error: "No active deposit to refund." });
  const unpaid = db.prepare("SELECT COUNT(*) c FROM lots WHERE winner_id=? AND status='sold' AND paid=0").get(req.user.id).c;
  if (unpaid) return res.status(400).json({ error: "Settle your unpaid wins before requesting a refund." });
  const deps = db.prepare(
    "SELECT * FROM payments WHERE user_id=? AND type='deposit' AND status='success' ORDER BY id DESC"
  ).all(req.user.id);
  if (!deps.length) return res.status(400).json({ error: "No deposit payment found." });
  for (const dep of deps) {
    const data = await paystack("/refund", { method: "POST", body: JSON.stringify({ transaction: dep.reference }) });
    if (!data.status) return res.status(502).json({ error: data.message || "Paystack couldn't process the refund — try again shortly." });
    db.prepare("UPDATE payments SET status='refunded' WHERE id=?").run(dep.id);
  }
  db.prepare("UPDATE users SET deposit_paid=0, deposit_total=0 WHERE id=?").run(req.user.id);
  notify(req.user.id, "Deposit refund on the way 💸",
    "Your bidder deposit refund has been initiated with Paystack. Pay a new deposit any time you want back in the lane.", { sms: true });
  res.json({ ok: true });
});

app.get("/api/payments/verify/:reference", auth, async (req, res) => {
  const data = await paystack(`/transaction/verify/${req.params.reference}`);
  const p = db.prepare("SELECT * FROM payments WHERE reference=?").get(req.params.reference);
  if (!p) return res.status(404).json({ error: "Payment not found." });
  if (data.status && data.data.status === "success") {
    db.prepare("UPDATE payments SET status='success' WHERE id=?").run(p.id);
    if (p.type === "deposit") db.prepare("UPDATE users SET deposit_paid=1, deposit_total=deposit_total+? WHERE id=?").run(p.amount, p.user_id);
    if (p.type === "promo" && p.lot_id) db.prepare("UPDATE lots SET promoted=1 WHERE id=?").run(p.lot_id);
    if (p.type === "invoice" && p.lot_id) {
      db.prepare("UPDATE lots SET paid=1, escrow_status='held', inspection_ends=datetime('now','+2 days') WHERE id=?").run(p.lot_id);
      const lot = db.prepare("SELECT seller_id, title, final_price FROM lots WHERE id=?").get(p.lot_id);
      if (lot) notify(lot.seller_id, "Buyer paid — funds in escrow",
        `GH₵ ${lot.final_price.toLocaleString()} for ${lot.title} is held safely. It releases after the 48h inspection window.`, { sms: true });
    }
    return res.json({ ok: true, type: p.type });
  }
  db.prepare("UPDATE payments SET status='failed' WHERE id=?").run(p.id);
  res.json({ ok: false });
});

/* ---------- Receipts ---------- */
app.get("/api/receipts/:lotId", auth, (req, res) => {
  const lot = db.prepare(
    `SELECT l.*, e.title event_title, s.name seller_name, w.name buyer_name, w.email buyer_email, w.phone buyer_phone
     FROM lots l JOIN events e ON e.id=l.event_id JOIN users s ON s.id=l.seller_id JOIN users w ON w.id=l.winner_id
     WHERE l.id=? AND l.status='sold'`
  ).get(req.params.lotId);
  if (!lot) return res.status(404).json({ error: "Receipt not found." });
  const allowed = req.user.role === "admin" || req.user.id === lot.winner_id || req.user.id === lot.seller_id;
  if (!allowed) return res.status(403).json({ error: "Not allowed." });
  if (!lot.paid) return res.status(400).json({ error: "This item hasn't been paid for yet." });
  const pay = db.prepare(
    "SELECT * FROM payments WHERE lot_id=? AND type='invoice' AND status='success' ORDER BY id DESC"
  ).get(lot.id);
  const total = pay?.amount ?? lot.final_price;
  res.json({
    buyer_fee: Math.max(0, Math.round((total - lot.final_price) * 100) / 100),
    total_paid: total,
    receipt_no: "HB-" + String(pay?.id || lot.id).padStart(6, "0"),
    event_title: lot.event_title,
    item: lot.title,
    description: lot.description,
    hammer_price: lot.final_price,
    buyer: { name: lot.buyer_name, email: lot.buyer_email, phone: lot.buyer_phone },
    seller: lot.seller_name,
    reference: pay?.reference || "—",
    paid_at: pay?.created_at || null,
  });
});

/* ---------- Live state (REST snapshot) ---------- */
app.get("/api/live/:eventId", (req, res) => res.json(getState(req.params.eventId) || {}));

/* ---------- Event reminders (30 min before start) ---------- */
setInterval(() => {
  const soon = db.prepare(
    "SELECT * FROM events WHERE status='scheduled' AND reminded=0 AND starts_at <= datetime('now','+30 minutes') AND starts_at > datetime('now')"
  ).all();
  for (const e of soon) {
    db.prepare("UPDATE events SET reminded=1 WHERE id=?").run(e.id);
    const bidders = db.prepare("SELECT id FROM users WHERE role='bidder' AND kyc_status='approved'").all();
    for (const b of bidders)
      notify(b.id, "⏰ Lane opens soon", `${e.title} goes live at ${new Date(e.starts_at).toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit" })}. Choose your lane and get your paddle ready.`, { sms: true });
  }
}, 60 * 1000);

/* ---------- Socket.IO ---------- */
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: [CLIENT_URL, "http://localhost:5173"] } });

io.use((socket, next) => {
  try {
    const { id } = jwt.verify(socket.handshake.auth?.token || "", JWT_SECRET);
    socket.user = getUser(id);
  } catch { socket.user = null; }
  next();
});

function roomCount(eventId) {
  return io.sockets.adapter.rooms.get(`event:${eventId}`)?.size || 0;
}
io.on("connection", (socket) => {
  socket.on("join_event", (eventId) => {
    socket.join(`event:${eventId}`);
    socket.data.eventId = eventId;
    const s = getState(eventId);
    if (s) socket.emit("auction_state", s);
    io.to(`event:${eventId}`).emit("viewers", roomCount(eventId));
  });
  socket.on("disconnect", () => {
    const id = socket.data.eventId;
    if (id) io.to(`event:${id}`).emit("viewers", roomCount(id));
  });
  socket.on("chat", (eventId, text, cb) => {
    if (!socket.user) return cb?.({ error: "Sign in to chat." });
    if (socket.user.status === "suspended") return cb?.({ error: "Your account is suspended." });
    const msg = String(text || "").trim().slice(0, 240);
    if (!msg) return cb?.({ error: "Say something first." });
    const now = Date.now();
    socket.data.chatTimes = (socket.data.chatTimes || []).filter((t) => now - t < 10000);
    if (socket.data.chatTimes.length >= 5) return cb?.({ error: "Slow down a little." });
    socket.data.chatTimes.push(now);
    io.to(`event:${eventId}`).emit("chat", {
      name: socket.user.name.split(" ")[0],
      role: socket.user.role, text: msg, at: now,
    });
    cb?.({ ok: true });
  });
  socket.on("set_max_bid", (eventId, max, cb) => {
    if (!socket.user) return cb?.({ error: "Sign in to bid." });
    cb?.(setMaxBid(io, eventId, socket.user, max));
  });
  socket.on("start_event", (eventId, cb) => {
    if (!socket.user || socket.user.role !== "admin") return cb?.({ error: "Admin only." });
    cb?.(startEvent(io, eventId));
  });
  socket.on("place_bid", (eventId, cb) => {
    if (!socket.user) return cb?.({ error: "Sign in to bid." });
    cb?.(placeBid(io, eventId, socket.user));
  });
});

restoreLiveEvents(io);

/* ---------- Lane consistency: auto-open scheduled lanes on time ---------- */
setInterval(() => {
  const due = db.prepare(
    "SELECT * FROM events WHERE status='scheduled' AND auto_start=1 AND starts_at <= datetime('now')"
  ).all();
  for (const e of due) {
    const ready = db.prepare("SELECT COUNT(*) c FROM lots WHERE event_id=? AND status='approved'").get(e.id).c;
    if (ready > 0) {
      const r = startEvent(io, e.id);
      if (!r.error) notifyAdmins("🔴 Lane auto-opened", `${e.title} went live on schedule with ${ready} lots.`);
    } else if (!e.auto_flagged) {
      db.prepare("UPDATE events SET auto_flagged=1 WHERE id=?").run(e.id);
      notifyAdmins("⚠️ Lane couldn't auto-open", `${e.title} reached its start time with no approved lots. Approve lots or open it manually.`);
    }
  }
}, 30 * 1000);

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => console.log(`HaloBid server on :${PORT}`));
