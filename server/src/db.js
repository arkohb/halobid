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
