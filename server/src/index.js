import express from "express";
import http from "http";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { Server } from "socket.io";
import db, { seedAdmin } from "./db.js";
import { startEvent, placeBid, getState } from "./live.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY || "";
const DEPOSIT_AMOUNT = Number(process.env.DEPOSIT_AMOUNT || 300); // GHS refundable bidder deposit

seedAdmin();

const app = express();
app.use(cors({ origin: [CLIENT_URL, "http://localhost:5173"], credentials: true }));
app.use(express.json({ limit: "35mb" }));

const sign = (u) => jwt.sign({ id: u.id }, JWT_SECRET, { expiresIn: "7d" });
const getUser = (id) =>
  db.prepare("SELECT id,name,email,phone,role,status,deposit_paid,kyc_submitted,id_type,id_number FROM users WHERE id=?").get(id);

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
  if (!id_image || !id_image.startsWith("data:image")) return res.status(400).json({ error: "Attach a clear photo of your ID." });
  if (id_image.length > 3_000_000) return res.status(400).json({ error: "ID photo is too large — retake or crop it." });
  db.prepare("UPDATE users SET id_type=?, id_number=?, id_image=?, kyc_submitted=1 WHERE id=?")
    .run(id_type, id_number, id_image, req.user.id);
  res.json({ ok: true });
});

/* ---------- Public events ---------- */
app.get("/api/events", (req, res) => {
  const events = db.prepare("SELECT * FROM events ORDER BY starts_at").all();
  const count = db.prepare("SELECT COUNT(*) c FROM lots WHERE event_id=? AND status IN ('approved','sold','passed')");
  res.json(events.map((e) => ({ ...e, lot_count: count.get(e.id).c })));
});
app.get("/api/events/:id/lots", (req, res) => {
  const rows = db.prepare(
    `SELECT l.id, l.title, l.description, l.start_price, l.status, l.final_price, l.images, l.image_url,
            u.name seller_name FROM lots l JOIN users u ON u.id=l.seller_id
     WHERE l.event_id=? AND l.status IN ('approved','sold','passed') ORDER BY l.lot_order, l.id`
  ).all(req.params.id);
  res.json(rows.map(({ images, ...r }) => ({ ...r, thumb: images ? JSON.parse(images)[0] : r.image_url || null })));
});

app.get("/api/lots/:id/images", (req, res) => {
  const lot = db.prepare("SELECT images, image_url FROM lots WHERE id=?").get(req.params.id);
  if (!lot) return res.status(404).json({ error: "Lot not found." });
  res.json(lot.images ? JSON.parse(lot.images) : lot.image_url ? [lot.image_url] : []);
});

/* ---------- Admin ---------- */
app.get("/api/admin/users", auth, requireRole("admin"), (req, res) => {
  res.json(db.prepare("SELECT id,name,email,phone,role,status,deposit_paid,kyc_submitted,id_type,id_number,id_image,created_at FROM users WHERE role!='admin' ORDER BY created_at DESC").all());
});
app.post("/api/admin/users/:id/status", auth, requireRole("admin"), (req, res) => {
  const status = req.body.status === "verified" ? "verified" : "rejected";
  db.prepare("UPDATE users SET status=? WHERE id=?").run(status, req.params.id);
  res.json({ ok: true });
});
app.post("/api/admin/events", auth, requireRole("admin"), (req, res) => {
  const { title, description, starts_at } = req.body;
  if (!title || !starts_at) return res.status(400).json({ error: "Title and date are required." });
  const info = db.prepare("INSERT INTO events (title,description,starts_at) VALUES (?,?,?)").run(title, description || "", starts_at);
  res.json({ id: info.lastInsertRowid });
});
app.get("/api/admin/lots", auth, requireRole("admin"), (req, res) => {
  res.json(db.prepare(
    `SELECT l.*, u.name seller_name, e.title event_title FROM lots l
     JOIN users u ON u.id=l.seller_id JOIN events e ON e.id=l.event_id ORDER BY l.created_at DESC`
  ).all());
});
app.post("/api/admin/lots/:id/status", auth, requireRole("admin"), (req, res) => {
  const status = req.body.status === "approved" ? "approved" : "rejected";
  db.prepare("UPDATE lots SET status=? WHERE id=? AND status='pending'").run(status, req.params.id);
  res.json({ ok: true });
});

/* ---------- Seller ---------- */
app.post("/api/seller/lots", auth, requireRole("seller"), (req, res) => {
  if (!req.user.kyc_submitted) return res.status(403).json({ error: "Complete KYC verification before listing items." });
  if (req.user.status !== "verified") return res.status(403).json({ error: "Your account is awaiting verification." });
  const { event_id, title, description, images, start_price, reserve_price } = req.body;
  if (!event_id || !title || !start_price) return res.status(400).json({ error: "Event, title and starting price are required." });
  let imgs = Array.isArray(images) ? images.slice(0, 10) : [];
  imgs = imgs.filter((i) => typeof i === "string" && i.startsWith("data:image") && i.length < 2_000_000);
  const info = db.prepare(
    "INSERT INTO lots (event_id,seller_id,title,description,image_url,images,start_price,reserve_price) VALUES (?,?,?,?,?,?,?,?)"
  ).run(event_id, req.user.id, title, description || "", imgs[0] || "", JSON.stringify(imgs), Number(start_price), Number(reserve_price || 0));
  res.json({ id: info.lastInsertRowid });
});
app.get("/api/seller/lots", auth, requireRole("seller"), (req, res) => {
  res.json(db.prepare(
    `SELECT l.*, e.title event_title, e.starts_at, w.name winner_name FROM lots l
     JOIN events e ON e.id=l.event_id LEFT JOIN users w ON w.id=l.winner_id
     WHERE l.seller_id=? ORDER BY l.created_at DESC`
  ).all(req.user.id));
});

/* ---------- Bidder ---------- */
app.get("/api/bidder/wins", auth, (req, res) => {
  res.json(db.prepare(
    `SELECT l.*, e.title event_title, p.status pay_status, p.id payment_id FROM lots l
     JOIN events e ON e.id=l.event_id
     LEFT JOIN payments p ON p.lot_id=l.id AND p.type='invoice' AND p.user_id=?
     WHERE l.winner_id=? ORDER BY l.id DESC`
  ).all(req.user.id, req.user.id));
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
    if (req.user.deposit_paid) return res.status(400).json({ error: "Deposit already paid." });
    amount = DEPOSIT_AMOUNT;
  } else if (type === "invoice") {
    const lot = db.prepare("SELECT * FROM lots WHERE id=? AND winner_id=? AND paid=0").get(lot_id, req.user.id);
    if (!lot) return res.status(400).json({ error: "No unpaid invoice found for this item." });
    amount = lot.final_price;
    meta.lot_id = lot.id;
  } else return res.status(400).json({ error: "Unknown payment type." });

  const data = await paystack("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: req.user.email,
      amount: Math.round(amount * 100), // pesewas
      currency: "GHS",
      callback_url: `${CLIENT_URL}/pay/callback`,
      metadata: { user_id: req.user.id, type, ...meta },
    }),
  });
  if (!data.status) return res.status(502).json({ error: "Could not start payment. Try again." });
  db.prepare("INSERT INTO payments (user_id, lot_id, type, amount, reference) VALUES (?,?,?,?,?)")
    .run(req.user.id, lot_id || null, type, amount, data.data.reference);
  res.json({ url: data.data.authorization_url, reference: data.data.reference });
});

app.get("/api/payments/verify/:reference", auth, async (req, res) => {
  const data = await paystack(`/transaction/verify/${req.params.reference}`);
  const p = db.prepare("SELECT * FROM payments WHERE reference=?").get(req.params.reference);
  if (!p) return res.status(404).json({ error: "Payment not found." });
  if (data.status && data.data.status === "success") {
    db.prepare("UPDATE payments SET status='success' WHERE id=?").run(p.id);
    if (p.type === "deposit") db.prepare("UPDATE users SET deposit_paid=1 WHERE id=?").run(p.user_id);
    if (p.type === "invoice" && p.lot_id) db.prepare("UPDATE lots SET paid=1 WHERE id=?").run(p.lot_id);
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
  res.json({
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

io.on("connection", (socket) => {
  socket.on("join_event", (eventId) => {
    socket.join(`event:${eventId}`);
    const s = getState(eventId);
    if (s) socket.emit("auction_state", s);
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

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => console.log(`HaloBid server on :${PORT}`));
