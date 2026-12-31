import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..");
const db = new DatabaseSync(path.join(DATA_DIR, "data.db"));
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  google_id TEXT UNIQUE,
  email TEXT,
  username TEXT UNIQUE,
  password_hash TEXT,
  birth_date TEXT,
  gender TEXT,
  bio TEXT DEFAULT '',
  gender_filter TEXT DEFAULT 'any',
  min_age INTEGER DEFAULT 18,
  max_age INTEGER DEFAULT 99,
  birth_date_changed INTEGER DEFAULT 0,
  username_changed_at INTEGER,
  coins INTEGER NOT NULL DEFAULT 0,
  vip_until INTEGER NOT NULL DEFAULT 0,
  photo TEXT,
  last_checkin_day TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pairs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_a INTEGER NOT NULL,
  user_b INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  end_reason TEXT,
  last_activity INTEGER NOT NULL,
  dismissed_a INTEGER DEFAULT 0,
  dismissed_b INTEGER DEFAULT 0,
  FOREIGN KEY(user_a) REFERENCES users(id),
  FOREIGN KEY(user_b) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_pairs_users ON pairs(user_a, user_b, status);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pair_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(pair_id) REFERENCES pairs(id),
  FOREIGN KEY(sender_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(pair_id, id);

CREATE TABLE IF NOT EXISTS friend_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pair_id INTEGER NOT NULL UNIQUE,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  FOREIGN KEY(pair_id) REFERENCES pairs(id)
);

CREATE TABLE IF NOT EXISTS friends (
  user_id INTEGER NOT NULL,
  friend_id INTEGER NOT NULL,
  origin TEXT DEFAULT 'anon',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS friend_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_a INTEGER NOT NULL,
  user_b INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_friend_messages ON friend_messages(user_a, user_b, id);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id INTEGER NOT NULL,
  blocked_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL,
  reported_id INTEGER NOT NULL,
  pair_id INTEGER,
  reason TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS coin_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  kind TEXT NOT NULL,
  note TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coin_tx_user ON coin_transactions(user_id, id);
`);

/* migrasi aman untuk database lama */
function ensureColumn(table, col, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
ensureColumn("users", "coins", "coins INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "vip_until", "vip_until INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "photo", "photo TEXT");
ensureColumn("users", "last_checkin_day", "last_checkin_day TEXT");
ensureColumn("friend_messages", "image", "image TEXT");
ensureColumn("friend_messages", "kind", "kind TEXT NOT NULL DEFAULT 'text'");
ensureColumn("pairs", "kind", "kind TEXT NOT NULL DEFAULT 'anon'");
ensureColumn("users", "display_name", "display_name TEXT DEFAULT ''");
ensureColumn("users", "is_admin", "is_admin INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "banned_until", "banned_until INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "ban_reason", "ban_reason TEXT DEFAULT ''");

db.exec(`
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_id TEXT UNIQUE NOT NULL,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  pack_id TEXT,
  coins INTEGER DEFAULT 0,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  method TEXT,
  pay_url TEXT,
  qr_string TEXT,
  expires_at TEXT,
  paid_at INTEGER,
  credited INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, id);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT,
  action TEXT NOT NULL,
  detail TEXT DEFAULT '',
  ip TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_log_created ON admin_log(created_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin TEXT,
  action TEXT NOT NULL,
  target TEXT DEFAULT '',
  detail TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit(created_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);
`);

ensureColumn("payments", "proof_url", "proof_url TEXT");
ensureColumn("payments", "proof_note", "proof_note TEXT DEFAULT ''");
ensureColumn("payments", "proof_uploaded_at", "proof_uploaded_at INTEGER DEFAULT 0");
ensureColumn("payments", "reject_reason", "reject_reason TEXT DEFAULT ''");

/* lokasi (untuk fitur dekat) */
ensureColumn("users", "latitude", "latitude REAL");
ensureColumn("users", "longitude", "longitude REAL");
ensureColumn("users", "city", "city TEXT DEFAULT ''");
ensureColumn("users", "location_updated_at", "location_updated_at INTEGER");
ensureColumn("users", "max_distance_km", "max_distance_km INTEGER DEFAULT 0");
ensureColumn("pairs", "icebreaker", "icebreaker TEXT");

/* referral */
ensureColumn("users", "referral_code", "referral_code TEXT");
ensureColumn("users", "referred_by", "referred_by INTEGER");
ensureColumn("users", "referral_rewarded", "referral_rewarded INTEGER NOT NULL DEFAULT 0");

/* streak check-in */
ensureColumn("users", "checkin_streak", "checkin_streak INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "longest_streak", "longest_streak INTEGER NOT NULL DEFAULT 0");

/* mute notifikasi per teman */
db.exec(`
CREATE TABLE IF NOT EXISTS friend_mutes (
  user_id INTEGER NOT NULL,
  friend_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL DEFAULT 'percent',
  value INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 0,
  used_count INTEGER NOT NULL DEFAULT 0,
  min_amount INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  coupon_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  payment_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS scheduled_backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS client_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  message TEXT NOT NULL,
  stack TEXT DEFAULT '',
  page TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_client_errors_created ON client_errors(created_at DESC);
`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_referral_code ON users(referral_code)`);

export default db;
