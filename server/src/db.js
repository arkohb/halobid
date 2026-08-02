import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";

const db = new DatabaseSync(process.env.DB_PATH || "halobid.db");
db.exec("PRAGMA journal_mode = WAL;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'bidder',          -- admin | seller | bidder
  status TEXT NOT NULL DEFAULT 'pending',       -- pending | verified | rejected
  deposit_paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',     -- scheduled | live | ended
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS lots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL,
  seller_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  start_price REAL NOT NULL,
  reserve_price REAL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',       -- pending | approved | rejected | sold | passed
  final_price REAL,
  winner_id INTEGER,
  paid INTEGER NOT NULL DEFAULT 0,
  lot_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS bids (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lot_id INTEGER NOT NULL,
  bidder_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  lot_id INTEGER,
  type TEXT NOT NULL,                            -- deposit | invoice
  amount REAL NOT NULL,
  reference TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',        -- pending | success | failed
  created_at TEXT DEFAULT (datetime('now'))
);
`);

// Lightweight migrations for existing databases
function addColumn(table, definition) {
  try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`); } catch { /* exists */ }
}
addColumn("users", "id_type TEXT");
addColumn("users", "id_number TEXT");
addColumn("users", "id_image TEXT");
addColumn("users", "kyc_submitted INTEGER NOT NULL DEFAULT 0");
addColumn("lots", "images TEXT");
addColumn("users", "kyc_status TEXT NOT NULL DEFAULT 'none'"); // none | submitted | approved | rejected
db.exec("UPDATE users SET kyc_status='submitted' WHERE kyc_submitted=1 AND kyc_status='none'");
db.exec("UPDATE users SET kyc_status='approved' WHERE role='admin'");
addColumn("lots", "escrow_status TEXT");            // held | released | disputed
addColumn("lots", "inspection_ends TEXT");
addColumn("lots", "paid_out INTEGER NOT NULL DEFAULT 0");
addColumn("events", "reminded INTEGER NOT NULL DEFAULT 0");
addColumn("lots", "category TEXT DEFAULT 'Other'");
addColumn("lots", "condition TEXT");
addColumn("lots", "defects TEXT");
addColumn("lots", "buy_now_price REAL");
addColumn("lots", "thumb TEXT");
addColumn("lots", "pay_deadline TEXT");
addColumn("lots", "penalized INTEGER NOT NULL DEFAULT 0");
addColumn("users", "payout_momo TEXT");
addColumn("users", "payout_network TEXT");
addColumn("users", "strikes INTEGER NOT NULL DEFAULT 0");
addColumn("users", "deposit_total REAL NOT NULL DEFAULT 0");
addColumn("lots", "location TEXT");
addColumn("lots", "specs TEXT"); // category-specific details as JSON
addColumn("lots", "promoted INTEGER NOT NULL DEFAULT 0");
addColumn("events", "auto_start INTEGER NOT NULL DEFAULT 1");
addColumn("events", "auto_flagged INTEGER NOT NULL DEFAULT 0");
db.exec(`CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lot_id INTEGER NOT NULL,
  asker_id INTEGER NOT NULL,
  question TEXT NOT NULL,
  answer TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS buyer_ratings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lot_id INTEGER NOT NULL UNIQUE,
  buyer_id INTEGER NOT NULL,
  seller_id INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  comment TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS blocked_bidders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL,
  bidder_id INTEGER NOT NULL,
  UNIQUE(seller_id, bidder_id)
);
CREATE TABLE IF NOT EXISTS follows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  seller_id INTEGER NOT NULL,
  UNIQUE(user_id, seller_id)
);
CREATE TABLE IF NOT EXISTS lot_views (
  lot_id INTEGER PRIMARY KEY,
  views INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lot_id INTEGER NOT NULL,
  buyer_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  counter_amount REAL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | countered | accepted | declined | expired
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS live_state (
  event_id INTEGER PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS prebids (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  lot_id INTEGER NOT NULL,
  max REAL NOT NULL,
  UNIQUE(user_id, lot_id)
);
CREATE TABLE IF NOT EXISTS ratings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lot_id INTEGER NOT NULL UNIQUE,
  seller_id INTEGER NOT NULL,
  buyer_id INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  comment TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS saved_searches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  query TEXT,
  category TEXT,
  max_price REAL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lot_id INTEGER NOT NULL UNIQUE,
  buyer_id INTEGER NOT NULL,
  pickup_address TEXT,
  dropoff_address TEXT NOT NULL,
  dropoff_phone TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'requested',  -- requested | accepted | in_transit | delivered | cancelled
  haloride_ref TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS watchlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  lot_id INTEGER NOT NULL,
  UNIQUE(user_id, lot_id)
);`);

// Seed super admin from env on first boot
export function seedAdmin() {
  const email = process.env.ADMIN_EMAIL || "admin@halobid.app";
  const exists = db.prepare("SELECT id FROM users WHERE role='admin'").get();
  if (!exists) {
    const hash = bcrypt.hashSync(process.env.ADMIN_PASSWORD || "ChangeMe123!", 10);
    db.prepare(
      "INSERT INTO users (name,email,password_hash,role,status,deposit_paid) VALUES (?,?,?,?,?,1)"
    ).run("Super Admin", email, hash, "admin", "verified");
    console.log(`Seeded super admin: ${email}`);
  }
}

export default db;
