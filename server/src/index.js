import express from "express";
import cors from "cors";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import db from "./db.js";
import bcrypt from "bcryptjs";
import { registerAdmin } from "./admin.js";
import { createPush } from "./push.js";

const push = createPush({ db });

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT || 4000);
/* JWT_SECRET: dari env; kalau kosong/bawaan, buat acak sekali dan simpan di DATA_DIR. */
function loadJwtSecret() {
  const env = (process.env.JWT_SECRET || "").trim();
  if (env && !["dev-secret-change-me", "ganti-dengan-string-acak-panjang"].includes(env)) return env;
  const file = path.join(process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), "jwt_secret");
  console.warn("JWT_SECRET belum disetel; memakai kunci acak di", file);
  try { return fs.readFileSync(file, "utf8").trim() || crypto.randomBytes(48).toString("hex"); } catch {}
  const secret = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}
const JWT_SECRET = loadJwtSecret();
const PUBLIC_URL = process.env.PUBLIC_URL || `http://localhost:${PORT}`;
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const ALLOW_DEMO_LOGIN = process.env.ALLOW_DEMO_LOGIN === "true";
const MAX_MESSAGE_LEN = 1000;
const MIN_END_AFTER_MS = 5000;          // tombol Akhiri aktif setelah 5 detik
const FRIEND_REQUEST_MIN_MS = 60_000;   // ajakan teman baru bisa setelah 1 menit
const INACTIVE_END_MS = 24 * 60 * 60 * 1000;
const LINK_LOCK_MESSAGES = 3;           // link terbuka setelah masing-masing 3 pesan
const FRIEND_REQUEST_DAILY_LIMIT = 10;
const TYPING_MS = 3000;

/* ---------- VIP & koin ---------- */
const VIP_PLANS = {
  day: { id: "day", label: "1 Hari", days: 1, price: 150 },
  week: { id: "week", label: "7 Hari", days: 7, price: 700 },
  month: { id: "month", label: "30 Hari", days: 30, price: 2500 },
  quarter: { id: "quarter", label: "3 Bulan", days: 90, price: 6500 },
};
const VIP_PRICE_IDR = { day: 9_000, week: 39_000, month: 119_000, quarter: 299_000 };
const ICEBREAKERS = [
  "Kalau besok libur seharian, rencanamu apa?",
  "Minuman apa yang paling sering kamu pesan?",
  "Lagu apa yang lagi kamu putar berulang?",
  "Tempat ngopi favoritmu di kota mana?",
  "Kalau bisa teleport sekarang, mau ke mana?",
  "Hobi yang paling bikin kamu lupa waktu?",
  "Makanan apa yang nggak pernah bisa kamu tolak?",
  "Kamu lebih suka pagi atau malam? Kenapa?",
  "Film atau series terakhir yang bikin kamu ketawa?",
  "Satu hal kecil yang bikin harimu lebih baik?",
  "Kalau ada satu skill yang bisa langsung kamu kuasai, apa?",
  "Kamu tim rencana matang atau spontan jalan saja?",
  "Wisata favorit: pantai, gunung, atau kota?",
  "Apa hal paling aneh yang pernah kamu alami?",
  "Kalau bisa ngobrol dengan siapa saja (fiktif/tokoh), siapa?",
  "Kucing atau anjing? Atau keduanya?",
  "Hari ini kamu sudah makan apa saja?",
  "Apa yang paling kamu syukuri bulan ini?",
  "Kamera depan atau belakang kalau foto?",
  "Kamu paling betah ngobrol soal apa?",
];
const randomIcebreaker = () => ICEBREAKERS[Math.floor(Math.random() * ICEBREAKERS.length)];
const CHECKIN_BONUS_STREAK7 = 200;
const CHECKIN_BONUS_STREAK3 = 50;
const REFERRAL_INVITER_REWARD = 100;
const REFERRAL_INVITEE_REWARD = 50;
const CHECKIN_REWARD = 20;
const COIN_PACKS = {
  small: { id: "small", coins: 100, price_idr: 12_000 },
  medium: { id: "medium", coins: 500, price_idr: 55_000 },
  large: { id: "large", coins: 1200, price_idr: 99_000 },
};
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/* ---------- BorderPay payment gateway (konfigurasi dari panel admin) ---------- */
const BORDERPAY_BASE = "https://borderpay.id/api/v1";
const DEFAULT_PAYMENT = {
  gateway: "borderpay",
  mode: "auto",
  manual_enabled: false,
  methods: { qris: true, va: false },
  api_key: process.env.BORDERPAY_API_KEY || "",
  webhook_token: process.env.BORDERPAY_WEBHOOK_TOKEN || "",
  manual_note: "",
};

function getPaymentConfig() {
  const stored = getConfig("payment");
  return { ...DEFAULT_PAYMENT, ...(stored || {} ) };
}
function setPaymentConfig(cfg) {
  setConfig("payment", cfg);
}

function paymentActive() {
  const p = getPaymentConfig();
  return p.gateway === "borderpay" && !!p.api_key;
}

async function borderpayCreate({ amount, method = "qris", bank_code, reference_id, return_url, customer_phone }) {
  const p = getPaymentConfig();
  const body = { amount, method, reference_id, return_url };
  if (bank_code) body.bank_code = bank_code;
  if (customer_phone) body.customer_phone = customer_phone;
  const res = await fetch(`${BORDERPAY_BASE}/payments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${p.api_key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `BorderPay error ${res.status}`);
    err.code = data.code || "borderpay_error";
    throw err;
  }
  return data;
}

async function borderpayStatus(referenceId) {
  const p = getPaymentConfig();
  const res = await fetch(`${BORDERPAY_BASE}/payments/${encodeURIComponent(referenceId)}`, {
    headers: { Authorization: `Bearer ${p.api_key}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  return data;
}

async function borderpayTestKey(key) {
  const res = await fetch(`${BORDERPAY_BASE}/balance`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true };
  return { ok: false, error: data.message || data.error || `HTTP ${res.status}` };
}

/* ---------- notifikasi push pembayaran ---------- */
const fmtRp = (n) => `Rp${Number(n || 0).toLocaleString("id-ID")}`;
function paymentUserLabel(userId) {
  const u = userById(userId);
  if (!u) return `User #${userId}`;
  return u.username ? `@${u.username}` : u.display_name || u.email || `User #${userId}`;
}
/* Owner/admin diberi tahu tiap ada top-up (manual baru, bukti masuk, lunas).
   Fire-and-forget: kegagalan push tidak boleh menggagalkan transaksi. */
function notifyPaymentOwner(title, body, url = "/admin") {
  push.sendToAdmins({ type: "payment_owner", title, body, url, tag: `ngobrolyuk-owner-${Date.now()}` }).catch(() => {});
}
function notifyPaymentUser(userId, title, body, url = "/vip") {
  push.sendToUser(userId, { type: "payment_user", title, body, url, tag: `ngobrolyuk-buyer-${Date.now()}` }).catch(() => {});
}

// Kredit koin sekali saja (idempoten) setelah pembayaran lunas.
function creditPayment(pay, source = "webhook") {
  const row = db.prepare("SELECT * FROM payments WHERE id = ?").get(pay.id);
  if (!row || row.credited) return false;
  db.prepare("UPDATE payments SET status = 'paid', paid_at = ?, credited = 1 WHERE id = ?").run(Date.now(), row.id);
  if (row.coins > 0) addCoins(row.user_id, row.coins, "topup", `Top-up ${row.coins} koin (${row.pack_id}, ${source})`);
  if (source !== "admin") {
    notifyPaymentOwner(
      `Top-up lunas: ${row.coins} koin`,
      `${paymentUserLabel(row.user_id)} \u00b7 ${fmtRp(row.amount)} \u00b7 ${row.reference_id}`
    );
    notifyPaymentUser(row.user_id, "Pembayaran lunas", `${row.coins} koin sudah masuk ke akunmu. Terima kasih!`, "/vip");
  }
  return true;
}
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";

/* ---------- konfigurasi dinamis (bisa diubah dari panel admin) ---------- */
const DEFAULT_CONFIG = {
  vip_plans: Object.fromEntries(Object.entries(VIP_PLANS).map(([k, v]) => [k, { ...v, price_idr: VIP_PRICE_IDR[k] }])),
  coin_packs: Object.values(COIN_PACKS),
  checkin_reward: CHECKIN_REWARD,
  features: { match_call: true, filter: true, photo: true, image_chat: true, demo_login: ALLOW_DEMO_LOGIN },
  app: { name: "NgobrolYuk", tagline: "Ngobrol anonim, temukan teman baru." },
};

function getConfig(key) {
  const row = db.prepare("SELECT value FROM app_config WHERE key = ?").get(key);
  if (row) {
    try { return JSON.parse(row.value); } catch {}
  }
  return DEFAULT_CONFIG[key];
}
function setConfig(key, value) {
  db.prepare(
    "INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).run(key, JSON.stringify(value), Date.now());
}

/* migrasi sekali: config lama masih menyimpan harga USD → ubah ke Rupiah */
function migrateConfigToIdr() {
  try {
    const plans = getConfig("vip_plans");
    if (plans && typeof plans === "object") {
      let changed = false;
      const out = {};
      for (const [id, p] of Object.entries(plans)) {
        const copy = { ...p };
        if (copy.price_usd !== undefined) { delete copy.price_usd; changed = true; }
        if (!copy.price_idr) { copy.price_idr = VIP_PRICE_IDR[id] || VIP_PRICE_IDR.day; changed = true; }
        out[id] = copy;
      }
      if (!out.quarter) { out.quarter = { id: "quarter", label: "3 Bulan", days: 90, price: 6500, price_idr: VIP_PRICE_IDR.quarter }; changed = true; }
      if (changed) setConfig("vip_plans", out);
    }
    const packs = getConfig("coin_packs");
    if (packs) {
      let changed = false;
      const list = Array.isArray(packs) ? packs : Object.values(packs);
      const out = list.map((p) => {
        const copy = { ...p };
        if (copy.price_usd !== undefined) { delete copy.price_usd; changed = true; }
        if (!copy.price_idr) { copy.price_idr = COIN_PACKS[copy.id]?.price_idr || 12_000; changed = true; }
        return copy;
      });
      if (changed) setConfig("coin_packs", out);
    }
  } catch (e) {
    console.error("migrateConfigToIdr:", e.message);
  }
}
migrateConfigToIdr();

const app = express();
app.disable("x-powered-by");
/* ---------- header keamanan ---------- */
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self)");
  res.setHeader("Content-Security-Policy", [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' ws: wss:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; "));
  next();
});
app.use(cors({ origin: (origin, cb) => cb(null, !origin || origin === PUBLIC_URL || /^https?:\/\/localhost(:\d+)?$/.test(origin)), credentials: true }));
app.use(express.json({ limit: "8mb" }));

/* ---------- upload gambar ---------- */
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.env.DATA_DIR || path.join(__dirname, ".."), "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------- backup SQLite (harian + manual dari panel admin) ---------- */
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..");
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(DATA_DIR, "backups");
fs.mkdirSync(BACKUP_DIR, { recursive: true });
function createBackup(reason = "manual") {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `data-${reason}-${stamp}.db`;
    const dest = path.join(BACKUP_DIR, filename);
    db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    const size = fs.statSync(dest).size;
    const info = db.prepare("INSERT INTO scheduled_backups (filename, size, created_at) VALUES (?, ?, ?)").run(filename, size, Date.now());
    // simpan 14 backup terakhir saja
    const olds = db.prepare("SELECT * FROM scheduled_backups ORDER BY id DESC LIMIT -1 OFFSET 14").all();
    for (const o of olds) {
      try { fs.unlinkSync(path.join(BACKUP_DIR, o.filename)); } catch {}
      db.prepare("DELETE FROM scheduled_backups WHERE id = ?").run(o.id);
    }
    return { id: info.lastInsertRowid, filename, size, created_at: Date.now(), reason };
  } catch (e) {
    console.error("Backup gagal:", e.message);
    return null;
  }
}
app.get("/api/admin/backups/:id/download", (req, res, next) => {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : String(req.query.token || "");
  try {
    const p = jwt.verify(token, crypto.createHash("sha256").update(`${JWT_SECRET}:admin:v2`).digest("hex"));
    if (!p.admin) throw new Error("not admin");
  } catch {
    return res.status(401).json({ error: "invalid token" });
  }
  const row = db.prepare("SELECT * FROM scheduled_backups WHERE id = ?").get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Backup tidak ditemukan." });
  const file = path.join(BACKUP_DIR, row.filename);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "File backup tidak ada." });
  res.download(file, row.filename);
});
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "30d", immutable: true }));

const IMG_MIME = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

function saveDataUrl(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) return { error: "Format gambar tidak didukung (jpg, png, webp, gif)." };
  const buf = Buffer.from(m[2], "base64");
  if (!buf.length) return { error: "Gambar kosong." };
  if (buf.length > MAX_UPLOAD_BYTES) return { error: "Gambar terlalu besar (maks 4 MB)." };
  const name = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}.${IMG_MIME[m[1]]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return { url: `/uploads/${name}` };
}

/* ---------- helpers ---------- */
const BAD_WORDS = ["anjing", "bangsat", "goblok", "kontol", "memek", "tai", "babi", "fuck", "shit"];
const LINK_RE = /(https?:\/\/|www\.|t\.me\/|wa\.me\/|@[a-z0-9_.]{3,}|08[0-9]{7,}|\+62[0-9]{7,}|[a-z0-9-]+\.(com|id|net|org|xyz|me)\b)/i;

function clean(text = "") {
  return String(text).slice(0, MAX_MESSAGE_LEN).trim();
}
/* cocokkan kata utuh (huruf boleh diulang, boleh berakhiran), supaya "santai" tidak ikut tersensor */
const BAD_WORD_RE = new RegExp(
  `(?<![a-z])(?:${BAD_WORDS.map((w) => [...w].map((c) => `${c}+`).join("")).join("|")})(?:nya|lah|lu|mu|ku|ing|in|er|ed|ty|s)?(?![a-z])`,
  "i"
);
function hasBadWord(text) {
  return BAD_WORD_RE.test(text);
}
function isLink(text) {
  return LINK_RE.test(text);
}

const GENDER_LABEL = { F: "Perempuan", M: "Laki-laki" };
const VALID_GENDERS = ["F", "M"];

function calcAge(birthDate) {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split("-").map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  let age = now.getFullYear() - y;
  const nowM = now.getMonth() + 1;
  if (nowM < m || (nowM === m && now.getDate() < d)) age--;
  return age;
}

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const d = new Date(`${s}T00:00:00Z`);
  if (isNaN(d.getTime())) return false;
  return d.toISOString().slice(0, 10) === s;
}

function anonLabel(u) {
  const g = GENDER_LABEL[u.gender] || "Anonim";
  const age = calcAge(u.birth_date);
  return age ? `${g}, ${age}` : g;
}

function isVip(u) {
  return !!u && (u.vip_until || 0) > Date.now();
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function haversineKm(aLat, aLon, bLat, bLon) {
  if (aLat == null || aLon == null || bLat == null || bLon == null) return null;
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const la1 = (aLat * Math.PI) / 180;
  const la2 = (bLat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}
/* Jarak antar dua user (km, 1 desimal). Null bila salah satu tak punya lokasi. */
function distanceKm(a, b) {
  if (!a || !b) return null;
  return haversineKm(a.latitude, a.longitude, b.latitude, b.longitude);
}
function fmtDistance(km) {
  if (km == null) return null;
  if (km < 1) return "< 1 km";
  if (km < 10) return `${km} km`;
  return `${Math.round(km)} km`;
}

function isMuted(userId, friendId) {
  return !!db.prepare("SELECT 1 FROM friend_mutes WHERE user_id = ? AND friend_id = ?").get(userId, friendId);
}
function yesterdayKey(from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}
function roundCoord(v) {
  return Math.round(Number(v) * 1000) / 1000;
}
function applyCoupon(code, amount, userId) {
  const c = db.prepare("SELECT * FROM coupons WHERE code = ?").get(String(code || "").trim().toUpperCase());
  if (!c) return { error: "Kode kupon tidak ditemukan." };
  if (!c.active) return { error: "Kode kupon tidak aktif." };
  if (c.expires_at && c.expires_at < Date.now()) return { error: "Kode kupon sudah kedaluwarsa." };
  if (c.max_uses > 0 && c.used_count >= c.max_uses) return { error: "Kode kupon sudah habis." };
  if (amount < (c.min_amount || 0)) return { error: `Kupon berlaku untuk pembelian minimal ${fmtRp(c.min_amount)}.` };
  const already = db.prepare("SELECT 1 FROM coupon_redemptions WHERE coupon_id = ? AND user_id = ?").get(c.id, userId);
  if (already) return { error: "Kupon ini sudah pernah kamu pakai." };
  let discount = c.kind === "percent" ? Math.floor((amount * c.value) / 100) : Number(c.value || 0);
  discount = Math.max(1, Math.min(discount, amount - 1000));
  return { coupon: c, discount, final: amount - discount };
}
function redeemCoupon(coupon, userId) {
  db.prepare("UPDATE coupons SET used_count = used_count + 1 WHERE id = ?").run(coupon.id);
  db.prepare("INSERT INTO coupon_redemptions (coupon_id, user_id, payment_id, created_at) VALUES (?, ?, NULL, ?)").run(coupon.id, userId, Date.now());
}

function addCoins(userId, amount, kind, note = "") {
  db.prepare("UPDATE users SET coins = MAX(0, coins + ?) WHERE id = ?").run(amount, userId);
  db.prepare("INSERT INTO coin_transactions (user_id, amount, kind, note, created_at) VALUES (?, ?, ?, ?, ?)").run(
    userId,
    amount,
    kind,
    note,
    Date.now()
  );
}

function publicMe(u) {
  const vip = isVip(u);
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    display_name: u.display_name || "",
    gender: u.gender,
    gender_label: GENDER_LABEL[u.gender] || null,
    birth_date: u.birth_date,
    age: calcAge(u.birth_date),
    bio: u.bio || "",
    photo: u.photo || null,
    coins: u.coins || 0,
    vip,
    vip_until: vip ? u.vip_until : null,
    preferences: { gender_filter: u.gender_filter || "any", min_age: u.min_age, max_age: u.max_age, max_distance_km: u.max_distance_km || 0 },
    location: u.latitude != null && u.longitude != null ? { latitude: u.latitude, longitude: u.longitude, city: u.city || "", updated_at: u.location_updated_at || null } : null,
    referral_code: u.referral_code || referralCodeOf(u),
    referred_by: u.referred_by || null,
    checkin_streak: u.checkin_streak || 0,
    longest_streak: u.longest_streak || 0,
    onboarding: {
      required: !u.birth_date || !u.gender,
      missing: [!u.birth_date && "birth_date", !u.gender && "gender"].filter(Boolean),
    },
  };
}

function publicPartner(u) {
  return { gender: u.gender, gender_label: GENDER_LABEL[u.gender] || "Anonim", age: calcAge(u.birth_date), label: anonLabel(u) };
}

function referralCodeOf(u) {
  if (u.referral_code) return u.referral_code;
  const code = `NG${String(u.id).padStart(4, "0")}${(u.username || "X").slice(0, 2).toUpperCase()}`;
  try { db.prepare("UPDATE users SET referral_code = ? WHERE id = ?").run(code, u.id); } catch {}
  return code;
}
function publicFriend(u, online = false, me = null) {
  return {
    id: u.id,
    username: u.username || "",
    display_name: u.display_name || "",
    name: u.display_name || u.username || `Pengguna #${u.id}`,
    photo: u.photo || null,
    gender: u.gender,
    gender_label: GENDER_LABEL[u.gender] || null,
    age: calcAge(u.birth_date),
    bio: u.bio || "",
    vip: isVip(u),
    online,
    created_at: u.created_at,
    city: u.city || "",
    distance_km: me ? distanceKm(me, u) : null,
    distance_label: me ? fmtDistance(distanceKm(me, u)) : null,
  };
}

function sign(user) {
  return jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: "30d" });
}

function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "no token" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "invalid token" });
  }
  const u = userById(req.user.id);
  if (!u) return res.status(401).json({ error: "invalid token" });
  const ban = banOf(u);
  if (ban) return res.status(403).json({ error: "Akunmu diblokir.", code: "banned", ...ban });
  next();
}

function banOf(u) {
  if (!u || (u.banned_until || 0) <= Date.now()) return null;
  return { until: u.banned_until, reason: u.ban_reason || "" };
}

function userById(id) {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id);
}

function isBlocked(a, b) {
  return !!db
    .prepare("SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)")
    .get(a, b, b, a);
}

function isFriend(a, b) {
  return !!db.prepare("SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?").get(a, b);
}

function pairById(id) {
  return db.prepare("SELECT * FROM pairs WHERE id = ?").get(id);
}

function pairParticipants(p) {
  return [p.user_a, p.user_b];
}

function otherOf(p, me) {
  return p.user_a === me ? p.user_b : p.user_a;
}

function addFriend(a, b, origin = "anon") {
  const now = Date.now();
  db.prepare("INSERT OR IGNORE INTO friends (user_id, friend_id, origin, created_at) VALUES (?, ?, ?, ?)").run(a, b, origin, now);
  db.prepare("INSERT OR IGNORE INTO friends (user_id, friend_id, origin, created_at) VALUES (?, ?, ?, ?)").run(b, a, origin, now);
}

function friendRequestForPair(pairId) {
  return db.prepare("SELECT * FROM friend_requests WHERE pair_id = ?").get(pairId);
}

function preferencesOf(u) {
  return {
    gender_filter: u.gender_filter || "any",
    min_age: u.min_age || 18,
    max_age: u.max_age || 99,
    max_distance_km: u.max_distance_km || 0,
  };
}

function partnerMatchesPreferences(me, other) {
  const pref = preferencesOf(me);
  if (pref.gender_filter !== "any" && pref.gender_filter !== other.gender) return false;
  const age = calcAge(other.birth_date);
  if (age == null) return false;
  return age >= pref.min_age && age <= pref.max_age;
}

function compatible(a, b) {
  return partnerMatchesPreferences(a, b) && partnerMatchesPreferences(b, a);
}

/* ---------- anonymous state ---------- */
function pairView(p, me) {
  if (!p) return null;
  const other = userById(otherOf(p, me));
  const req = friendRequestForPair(p.id);
  let friendRequest = "none";
  if (req) {
    if (req.status === "pending") friendRequest = req.from_id === me ? "sent" : "received";
    else if (req.status === "accepted") friendRequest = "friends";
    else friendRequest = "declined";
  }
  const msgCount = db.prepare("SELECT COUNT(*) AS c FROM messages WHERE pair_id = ?").get(p.id).c;
  const endedAt = p.ended_at || null;
  const duration = Math.max(0, Math.round(((endedAt || Date.now()) - p.started_at) / 1000));
  return {
    pair_id: p.id,
    kind: p.kind || "anon",
    partner: publicPartner(other),
    started_at: p.started_at,
    end_allowed_at: p.started_at + MIN_END_AFTER_MS,
    friend_request: friendRequest,
    friend_request_id: req ? req.id : null,
    friend: isFriend(me, otherOf(p, me)) ? { id: otherOf(p, me) } : null,
    ended_at: endedAt,
    end_reason: p.end_reason,
    stats: { messages: msgCount, duration_seconds: duration },
    friend_request_available_at: p.started_at + FRIEND_REQUEST_MIN_MS,
    icebreaker: p.icebreaker || "",
  };
}

function messageView(m, me) {
  return { id: m.id, mine: m.sender_id === me, body: m.body, created_at: m.created_at };
}

function anonStateFor(me) {
  // tutup otomatis pair aktif yang sudah 24 jam tidak ada aktivitas
  const now = Date.now();
  const active = db
    .prepare("SELECT * FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active' ORDER BY id DESC LIMIT 1")
    .get(me, me);
  if (active) {
    const last = Math.max(active.last_activity, active.started_at);
    if (now - last > INACTIVE_END_MS) {
      endPair(active, "inactive");
    }
    return {
      state: "matched",
      pair: pairView(active, me),
      messages: db
        .prepare("SELECT * FROM messages WHERE pair_id = ? ORDER BY id ASC LIMIT 500")
        .all(active.id)
        .map((m) => messageView(m, me)),
    };
  }

  // antrean berjalan lebih utama daripada pair lama yang belum ditutup
  const waiting = waitingUsers.get(me);
  if (waiting) {
    return { state: "searching", queued_since: waiting.since, queue_kind: waiting.kind || "anon", pair: null, messages: [] };
  }

  // pair terakhir yang sudah selesai dan belum ditutup
  const ended = db
    .prepare(
      `SELECT * FROM pairs WHERE (user_a = ? OR user_b = ?) AND status != 'active'
       AND ((user_a = ? AND dismissed_a = 0) OR (user_b = ? AND dismissed_b = 0))
       ORDER BY id DESC LIMIT 1`
    )
    .get(me, me, me, me);
  if (ended) {
    return {
      state: "ended",
      pair: pairView(ended, me),
      messages: db
        .prepare("SELECT * FROM messages WHERE pair_id = ? ORDER BY id ASC LIMIT 500")
        .all(ended.id)
        .map((m) => messageView(m, me)),
    };
  }

  return { state: "idle", pair: null, messages: [] };
}

/* ---------- pair lifecycle ---------- */
function endPair(p, reason) {
  if (!p || p.status !== "active") return p;
  const now = Date.now();
  db.prepare("UPDATE pairs SET status = 'ended', ended_at = ?, end_reason = ? WHERE id = ?").run(now, reason, p.id);
  // permintaan teman yang belum dijawab batal otomatis
  db.prepare("UPDATE friend_requests SET status = 'cancelled' WHERE pair_id = ? AND status = 'pending'").run(p.id);
  return pairById(p.id);
}

function pushState(me) {
  for (const s of socketsOf(me)) {
    s.emit("anon:state", anonStateFor(me));
  }
}

/* ---------- REST ---------- */
app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/config", (_req, res) => {
  const cfg = getConfig("features") || DEFAULT_CONFIG.features;
  const app = getConfig("app") || DEFAULT_CONFIG.app;
  res.json({
    google_configured: !!(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET),
    demo_login: !!cfg.demo_login && ALLOW_DEMO_LOGIN,
    features: { match_call: !!cfg.match_call, filter: !!cfg.filter, photo: !!cfg.photo, image_chat: !!cfg.image_chat },
    payment_methods: (() => { const p = getPaymentConfig(); return p.gateway === "borderpay" && p.api_key ? p.methods : { qris: true, va: false }; })(),
    vapid_public_key: push.publicKey,
    push_enabled: push.enabled,
    app,
  });
});

/* --- Google OAuth --- */
app.get("/api/auth/google", (req, res) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(501).json({
      error: "Google OAuth belum dikonfigurasi",
      hint: "Set GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di environment server, atau pakai login demo (POST /api/auth/google/demo).",
    });
  }
  const state = crypto.randomBytes(16).toString("hex");
  const redirect = `${PUBLIC_URL}/api/auth/google/callback`;
  const url =
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: redirect,
      response_type: "code",
      scope: "openid email profile",
      state,
      prompt: "select_account",
    });
  res.json({ url });
});

app.get("/api/auth/google/callback", async (req, res) => {
  const { code, state } = req.query;
  if (!code || !state || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(400).send("Permintaan login Google tidak valid.");
  }
  try {
    const redirect = `${PUBLIC_URL}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(code),
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: redirect,
        grant_type: "authorization_code",
      }),
    });
    const tok = await tokenRes.json();
    if (!tok.access_token) throw new Error("token exchange gagal");
    const infoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tok.access_token}` },
    });
    const info = await infoRes.json();
    if (!info.sub || !info.email || info.email_verified === false) throw new Error("profil google tidak lengkap");
    const user = upsertGoogleUser(info.sub, info.email);
    const token = sign(user);
    // kirim token ke frontend lewat fragment
    res.redirect(`${PUBLIC_URL}/login-google?token=${encodeURIComponent(token)}`);
  } catch (e) {
    res.status(400).send("Gagal masuk dengan Google. Coba lagi.");
  }
});

function upsertGoogleUser(sub, email) {
  const now = Date.now();
  let user = db.prepare("SELECT * FROM users WHERE google_id = ?").get(String(sub));
  // akun demo tidak boleh mengambil alih akun lain lewat email
  const demo = String(sub).startsWith("demo:");
  if (!user && email && !demo) {
    user = db.prepare("SELECT * FROM users WHERE email = ?").get(String(email).toLowerCase());
    if (user) {
      db.prepare("UPDATE users SET google_id = ? WHERE id = ?").run(String(sub), user.id);
      user = userById(user.id);
    }
  }
  if (!user) {
    const info = db
      .prepare("INSERT INTO users (google_id, email, created_at) VALUES (?, ?, ?)")
      .run(String(sub), String(email).toLowerCase(), now);
    user = userById(info.lastInsertRowid);
  }
  return user;
}

/* login demo: hanya untuk pengembangan/testing, mensimulasikan akun Google */
app.post("/api/auth/google/demo", (req, res) => {
  if (!ALLOW_DEMO_LOGIN || !(getConfig("features") || DEFAULT_CONFIG.features).demo_login) {
    return res.status(403).json({ error: "demo login dimatikan" });
  }
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "email tidak valid" });
  if (db.prepare("SELECT 1 FROM users WHERE email = ? AND COALESCE(google_id, '') != ?").get(email, `demo:${email}`)) {
    return res.status(403).json({ error: "Email ini sudah terdaftar. Masuk dengan Google." });
  }
  const user = upsertGoogleUser(`demo:${email}`, email);
  res.json({ token: sign(user), user: publicMe(user) });
});

app.post("/api/logout", (_req, res) => res.json({ ok: true }));

app.get("/api/me", auth, (req, res) => {
  const user = userById(req.user.id);
  if (!user) return res.status(404).json({ error: "not found" });
  res.json({ user: publicMe(user) });
});

/* onboarding: wajib isi tanggal lahir + gender (+ nama tampilan & username) */
app.post("/api/onboarding", auth, (req, res) => {
  const { birth_date, gender, display_name, username } = req.body || {};
  if (!isValidDate(birth_date)) return res.status(400).json({ error: "Tanggal lahir tidak valid." });
  if (!VALID_GENDERS.includes(gender)) return res.status(400).json({ error: "Pilih jenis kelamin." });
  const age = calcAge(birth_date);
  if (age == null || age < 18) {
    return res.status(403).json({ error: "NgobrolYuk hanya untuk 18 tahun ke atas.", code: "underage" });
  }
  const user = userById(req.user.id);
  const firstOnboarding = !user.birth_date || !user.gender;
  const dn = display_name !== undefined ? clean(display_name).slice(0, 40) : user.display_name || "";
  let uname = user.username || "";
  if (username !== undefined) {
    const next = String(username).trim().toLowerCase();
    if (next) {
      if (!/^[a-z0-9_]{3,20}$/.test(next)) {
        return res.status(400).json({ error: "Username 3–20 karakter: huruf kecil, angka, garis bawah." });
      }
      if (next !== user.username) {
        if (user.username && user.username_changed_at && Date.now() - user.username_changed_at < 30 * 24 * 3600 * 1000) {
          return res.status(403).json({ error: "Username bisa diganti 1 kali tiap 30 hari." });
        }
        const taken = db.prepare("SELECT 1 FROM users WHERE username = ? AND id != ?").get(next, user.id);
        if (taken) return res.status(409).json({ error: "Username sudah dipakai." });
        uname = next;
        db.prepare("UPDATE users SET username = ?, username_changed_at = ? WHERE id = ?").run(uname, Date.now(), user.id);
      }
    }
  }
  if (firstOnboarding && !dn) {
    return res.status(400).json({ error: "Isi nama tampilan." });
  }
  if (firstOnboarding && !uname) {
    return res.status(400).json({ error: "Isi username." });
  }
  if (dn !== (user.display_name || "")) {
    db.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(dn, user.id);
  }
  if (user.birth_date && user.birth_date !== birth_date) {
    if (user.birth_date_changed >= 1) {
      return res.status(403).json({ error: "Tanggal lahir hanya bisa diubah 1 kali.", code: "birth_date_locked" });
    }
    db.prepare("UPDATE users SET birth_date = ?, birth_date_changed = 1 WHERE id = ?").run(birth_date, user.id);
  } else {
    db.prepare("UPDATE users SET birth_date = ? WHERE id = ?").run(birth_date, user.id);
  }
  db.prepare("UPDATE users SET gender = ? WHERE id = ?").run(gender, user.id);
  res.json({ user: publicMe(userById(user.id)) });
});

app.patch("/api/me", auth, (req, res) => {
  const { username, bio, display_name } = req.body || {};
  const cur = userById(req.user.id);
  if (display_name !== undefined) {
    db.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(clean(display_name).slice(0, 40), cur.id);
  }
  if (username !== undefined) {
    const uname = String(username).trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(uname)) {
      return res.status(400).json({ error: "Username 3–20 karakter: huruf kecil, angka, garis bawah." });
    }
    if (uname !== cur.username) {
      if (cur.username && cur.username_changed_at && Date.now() - cur.username_changed_at < 30 * 24 * 3600 * 1000) {
        return res.status(403).json({ error: "Username bisa diganti 1 kali tiap 30 hari." });
      }
      const taken = db.prepare("SELECT 1 FROM users WHERE username = ? AND id != ?").get(uname, cur.id);
      if (taken) return res.status(409).json({ error: "Username sudah dipakai." });
      db.prepare("UPDATE users SET username = ?, username_changed_at = ? WHERE id = ?").run(uname, Date.now(), cur.id);
    }
  }
  if (bio !== undefined) {
    db.prepare("UPDATE users SET bio = ? WHERE id = ?").run(clean(bio).slice(0, 256), cur.id);
  }
  const city = req.body?.city;
  if (city !== undefined) {
    db.prepare("UPDATE users SET city = ? WHERE id = ?").run(clean(city).slice(0, 60), cur.id);
  }
  res.json({ user: publicMe(userById(cur.id)) });
});

app.get("/api/username-available", (req, res) => {
  const uname = String(req.query.username || "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(uname)) return res.json({ available: false });
  const taken = !!db.prepare("SELECT 1 FROM users WHERE username = ?").get(uname);
  res.json({ available: !taken });
});

app.put("/api/anon/preferences", auth, (req, res) => {
  const cur = userById(req.user.id);
  if (!isVip(cur)) {
    return res.status(403).json({
      error: "Filter pasangan khusus VIP. Upgrade VIP untuk mengatur gender dan rentang umur.",
      code: "vip_required",
    });
  }
  const pref = preferencesOf(cur);
  const { gender_filter, min_age, max_age, max_distance_km } = req.body || {};
  const gf = ["any", "F", "M"].includes(gender_filter) ? gender_filter : pref.gender_filter;
  const min = Number.isInteger(min_age) ? Math.min(99, Math.max(18, min_age)) : pref.min_age;
  const max = Number.isInteger(max_age) ? Math.min(99, Math.max(min, max_age)) : Math.max(min, pref.max_age);
  const md = Number.isFinite(Number(max_distance_km)) ? Math.max(0, Math.min(500, Math.round(Number(max_distance_km)))) : pref.max_distance_km;
  db.prepare("UPDATE users SET gender_filter = ?, min_age = ?, max_age = ?, max_distance_km = ? WHERE id = ?").run(gf, min, max, md, cur.id);
  res.json({ preferences: { gender_filter: gf, min_age: min, max_age: max, max_distance_km: md } });
});

/* ---------- lokasi ---------- */
app.put("/api/me/location", auth, (req, res) => {
  const lat = Number(req.body?.latitude);
  const lon = Number(req.body?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({ error: "Koordinat lokasi tidak valid." });
  }
  const city = clean(req.body?.city || "").slice(0, 60);
  db.prepare("UPDATE users SET latitude = ?, longitude = ?, city = ?, location_updated_at = ? WHERE id = ?")
    .run(roundCoord(lat), roundCoord(lon), city, Date.now(), req.user.id);
  res.json({ user: publicMe(userById(req.user.id)) });
});

app.delete("/api/me/location", auth, (req, res) => {
  db.prepare("UPDATE users SET latitude = NULL, longitude = NULL, location_updated_at = NULL WHERE id = ?").run(req.user.id);
  res.json({ user: publicMe(userById(req.user.id)) });
});

/* Teman terdekat (yang punya lokasi), urut jarak naik. */
app.get("/api/friends/nearby", auth, (req, res) => {
  const me = userById(req.user.id);
  if (!me || me.latitude == null || me.longitude == null) {
    return res.status(400).json({ error: "Aktifkan lokasi dulu untuk melihat yang terdekat.", code: "no_location" });
  }
  const rows = db.prepare("SELECT friend_id FROM friends WHERE user_id = ?").all(req.user.id);
  const out = rows
    .map((r) => {
      const u = userById(r.friend_id);
      if (!u || u.latitude == null || u.longitude == null) return null;
      const km = distanceKm(me, u);
      const fr = db.prepare(
        `SELECT COUNT(*) AS c FROM friend_messages WHERE ((user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?)) AND sender_id = ? AND read_at IS NULL`
      ).get(req.user.id, u.id, u.id, req.user.id, u.id).c;
      const last = db.prepare(
        `SELECT * FROM friend_messages WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?) ORDER BY id DESC LIMIT 1`
      ).get(req.user.id, u.id, u.id, req.user.id);
      return {
        user_id: u.id,
        online: onlineUsers.has(u.id),
        unread_count: fr,
        distance_km: km,
        distance_label: fmtDistance(km),
        last_message: last
          ? { mine: last.sender_id === req.user.id, body: last.body, image: last.image || null, created_at: last.created_at }
          : null,
        profile: publicFriend(u, onlineUsers.has(u.id), me),
      };
    })
    .filter(Boolean)
    .sort((x, y) => x.distance_km - y.distance_km);
  res.json({ friends: out });
});

/* ---------- referral ---------- */
app.get("/api/referral", auth, (req, res) => {
  const me = userById(req.user.id);
  const code = referralCodeOf(me);
  const invited = db.prepare("SELECT COUNT(*) AS c FROM users WHERE referred_by = ?").get(me.id).c;
  const earned = db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM coin_transactions WHERE user_id = ? AND kind = 'referral'").get(me.id).s;
  res.json({ code, invited_count: invited, earned, referred_by: me.referred_by || null });
});

app.post("/api/referral/redeem", auth, (req, res) => {
  const me = userById(req.user.id);
  if (me.referred_by) return res.status(409).json({ error: "Kamu sudah memakai kode undangan." });
  const code = String(req.body?.code || "").trim().toUpperCase();
  if (!code) return res.status(400).json({ error: "Masukkan kode undangan." });
  const inviter = db.prepare("SELECT * FROM users WHERE referral_code = ?").get(code);
  if (!inviter) return res.status(404).json({ error: "Kode undangan tidak ditemukan." });
  if (inviter.id === me.id) return res.status(400).json({ error: "Tidak bisa memakai kode sendiri." });
  db.prepare("UPDATE users SET referred_by = ? WHERE id = ?").run(inviter.id, me.id);
  addCoins(me.id, REFERRAL_INVITEE_REWARD, "referral", `Bonus memakai kode undangan ${inviter.username || inviter.id}`);
  addCoins(inviter.id, REFERRAL_INVITER_REWARD, "referral", `Undang teman: ${me.username || me.id}`);
  push.sendToUser(inviter.id, { type: "payment_user", title: "Teman baru bergabung", body: `Kamu dapat +${REFERRAL_INVITER_REWARD} koin dari undanganmu.` }).catch(() => {});
  res.json({ ok: true, reward: REFERRAL_INVITEE_REWARD, user: publicMe(userById(me.id)) });
});

/* ---------- riwayat ---------- */
app.get("/api/me/transactions", auth, (req, res) => {
  const limit = Math.min(100, Number(req.query.limit || 50));
  const coinTx = db.prepare("SELECT * FROM coin_transactions WHERE user_id = ? ORDER BY id DESC LIMIT ?").all(req.user.id, limit);
  const payments = db
    .prepare("SELECT id, reference_id, kind, pack_id, coins, amount, status, method, proof_url, reject_reason, paid_at, created_at FROM payments WHERE user_id = ? ORDER BY id DESC LIMIT ?")
    .all(req.user.id, limit);
  res.json({
    coins: coinTx.map((t) => ({ id: t.id, amount: t.amount, kind: t.kind, note: t.note, created_at: t.created_at })),
    payments: payments.map((p) => ({ ...p, proof_url: p.proof_url || "", reject_reason: p.reject_reason || "" })),
  });
});

/* ---------- kupon ---------- */
app.post("/api/coupons/validate", auth, (req, res) => {
  const packs = getConfig("coin_packs") || DEFAULT_CONFIG.coin_packs;
  const pack = packs.find((p) => p.id === String(req.body?.pack || ""));
  if (!pack) return res.status(400).json({ error: "Paket koin tidak ditemukan." });
  const amount = Math.max(1000, Math.floor(Number(pack.price_idr) || 0));
  const r = applyCoupon(req.body?.code, amount, req.user.id);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ ok: true, discount: r.discount, final: r.final, code: r.coupon.code, kind: r.coupon.kind, value: r.coupon.value });
});

/* ---------- hapus akun mandiri ---------- */
app.delete("/api/me/account", auth, (req, res) => {
  const id = req.user.id;
  const u = userById(id);
  if (!u) return res.status(404).json({ error: "Pengguna tidak ditemukan." });
  if (u.is_admin) return res.status(403).json({ error: "Akun admin tidak bisa dihapus dari sini." });
  try {
    db.exec("BEGIN");
    db.prepare("DELETE FROM friend_requests WHERE from_id = ? OR to_id = ? OR pair_id IN (SELECT id FROM pairs WHERE user_a = ? OR user_b = ?)").run(id, id, id, id);
    db.prepare("DELETE FROM messages WHERE pair_id IN (SELECT id FROM pairs WHERE user_a = ? OR user_b = ?) OR sender_id = ?").run(id, id, id);
    db.prepare("DELETE FROM pairs WHERE user_a = ? OR user_b = ?").run(id, id);
    db.prepare("DELETE FROM friends WHERE user_id = ? OR friend_id = ?").run(id, id);
    db.prepare("DELETE FROM friend_messages WHERE user_a = ? OR user_b = ? OR sender_id = ?").run(id, id, id);
    db.prepare("DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?").run(id, id);
    db.prepare("DELETE FROM friend_mutes WHERE user_id = ? OR friend_id = ?").run(id, id);
    db.prepare("DELETE FROM reports WHERE reporter_id = ? OR reported_id = ?").run(id, id);
    db.prepare("DELETE FROM coin_transactions WHERE user_id = ?").run(id);
    db.prepare("DELETE FROM coupon_redemptions WHERE user_id = ?").run(id);
    db.prepare("DELETE FROM payments WHERE user_id = ?").run(id);
    db.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").run(id);
    db.prepare("UPDATE users SET referred_by = NULL WHERE referred_by = ?").run(id);
    db.prepare("DELETE FROM users WHERE id = ?").run(id);
    db.exec("COMMIT");
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch {}
    return res.status(500).json({ error: e.message || "Gagal menghapus akun." });
  }
  res.json({ ok: true });
});

/* ---------- error log klien ---------- */
app.post("/api/client-errors", (req, res) => {
  let userId = null;
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (token) { try { userId = jwt.verify(token, JWT_SECRET).id || null; } catch {} }
  const message = String(req.body?.message || "").slice(0, 500);
  if (!message) return res.json({ ok: true });
  db.prepare("INSERT INTO client_errors (user_id, message, stack, page, created_at) VALUES (?, ?, ?, ?, ?)").run(
    userId, message, String(req.body?.stack || "").slice(0, 2000), String(req.body?.page || "").slice(0, 300), Date.now()
  );
  res.json({ ok: true });
});

/* ---------- VIP, koin, upload foto ---------- */
app.get("/api/vip", auth, (req, res) => {
  const u = userById(req.user.id);
  res.json({
    vip: isVip(u),
    vip_until: isVip(u) ? u.vip_until : null,
    coins: u.coins || 0,
    plans: Object.values(getConfig("vip_plans") || DEFAULT_CONFIG.vip_plans),
    coin_packs: getConfig("coin_packs") || DEFAULT_CONFIG.coin_packs,
    checkin_reward: getConfig("checkin_reward") || DEFAULT_CONFIG.checkin_reward,
    checked_in_today: u.last_checkin_day === todayKey(),
    checkin_streak: u.last_checkin_day === todayKey() || u.last_checkin_day === yesterdayKey() ? u.checkin_streak || 0 : 0,
    longest_streak: u.longest_streak || 0,
    streak_bonus_3: CHECKIN_BONUS_STREAK3,
    streak_bonus_7: CHECKIN_BONUS_STREAK7,
    vip_perks: {
      queue_priority: true,
      match_call: true,
      partner_filter: true,
    },
  });
});

app.post("/api/vip/checkin", auth, (req, res) => {
  const u = userById(req.user.id);
  const today = todayKey();
  if (u.last_checkin_day === today) {
    return res.status(409).json({ error: "Kamu sudah check-in hari ini. Coba lagi besok.", code: "already_checked_in" });
  }
  const reward = getConfig("checkin_reward") || DEFAULT_CONFIG.checkin_reward;
  const streak = u.last_checkin_day === yesterdayKey() ? (u.checkin_streak || 0) + 1 : 1;
  const longest = Math.max(u.longest_streak || 0, streak);
  db.prepare("UPDATE users SET last_checkin_day = ?, checkin_streak = ?, longest_streak = ? WHERE id = ?").run(today, streak, longest, u.id);
  addCoins(u.id, reward, "checkin", "Hadiah check-in harian");
  let bonus = 0;
  if (streak === 3) bonus = CHECKIN_BONUS_STREAK3;
  if (streak > 0 && streak % 7 === 0) bonus = CHECKIN_BONUS_STREAK7;
  if (bonus > 0) addCoins(u.id, bonus, "checkin_bonus", `Bonus streak ${streak} hari`);
  res.json({ ok: true, reward: reward + bonus, base_reward: reward, bonus, streak, longest_streak: longest, user: publicMe(userById(u.id)) });
});

app.post("/api/vip/coins/buy", auth, async (req, res) => {
  const packs = getConfig("coin_packs") || DEFAULT_CONFIG.coin_packs;
  const pack = packs.find((p) => p.id === String(req.body?.pack || ""));
  if (!pack) return res.status(400).json({ error: "Paket koin tidak ditemukan." });
  const pay = getPaymentConfig();
  const amount = Math.max(1000, Math.floor(Number(pack.price_idr) || 0));
  if (!amount) return res.status(400).json({ error: "Harga paket koin belum diatur. Hubungi admin." });
  let couponApplied = null;
  if (req.body?.coupon_code) {
    const cr = applyCoupon(req.body.coupon_code, amount, req.user.id);
    if (cr.error) return res.status(400).json({ error: cr.error });
    couponApplied = cr;
  }
  const reference = `COIN-${req.user.id}-${pack.id}-${Date.now()}`;

  /* Mode manual: buat tagihan menunggu konfirmasi admin */
  const isManual = pay.gateway === "manual" || pay.mode === "manual" || (pay.manual_enabled && !pay.api_key);
  if (isManual) {
    db.prepare(
      "INSERT INTO payments (reference_id, user_id, kind, pack_id, coins, amount, status, method, created_at) VALUES (?, ?, 'coins', ?, ?, ?, 'pending', 'manual', ?)"
    ).run(reference, req.user.id, pack.id, pack.coins, couponApplied ? couponApplied.final : amount, Date.now());
    if (couponApplied) redeemCoupon(couponApplied.coupon, req.user.id);
    notifyPaymentOwner(
      "Top-up manual baru",
      `${paymentUserLabel(req.user.id)} \u00b7 ${pack.coins} koin \u00b7 ${fmtRp(couponApplied ? couponApplied.final : amount)} \u00b7 menunggu bukti transfer`
    );
    return res.json({
      ok: true,
      payment: {
        reference_id: reference,
        amount: couponApplied ? couponApplied.final : amount,
        original_amount: amount,
        discount: couponApplied ? couponApplied.discount : 0,
        coupon_code: couponApplied ? couponApplied.coupon.code : null,
        customer_pays: couponApplied ? couponApplied.final : amount,
        status: "pending",
        method: "manual",
        manual: true,
        manual_note: pay.manual_note || "",
        manual_qris_image: pay.manual_qris_image || "",
        manual_dana: pay.manual_dana || "",
        manual_merchant: pay.manual_merchant || "",
        expires_at: null,
      },
    });
  }

  /* Mode otomatis: BorderPay */
  if (!paymentActive()) {
    return res.status(503).json({ error: "Payment gateway belum dikonfigurasi. Hubungi admin.", code: "payment_not_configured" });
  }
  const finalAmount = couponApplied ? couponApplied.final : amount;
  const wantVa = req.body?.method === "va";
  const method = wantVa && pay.methods.va ? "va" : pay.methods.qris ? "qris" : pay.methods.va ? "va" : "qris";
  if (method === "va" && finalAmount < 10000) {
    return res.status(400).json({ error: "Minimal Rp10.000 untuk pembayaran Virtual Account.", code: "amount_below_min" });
  }
  try {
    const data = await borderpayCreate({
      amount: finalAmount,
      method,
      bank_code: method === "va" ? String(req.body?.bank_code || "BCA") : undefined,
      reference_id: reference,
      return_url: `${PUBLIC_URL}/vip?pay=success&ref=${encodeURIComponent(reference)}`,
    });
    db.prepare(
      "INSERT INTO payments (reference_id, user_id, kind, pack_id, coins, amount, status, method, pay_url, qr_string, expires_at, created_at) VALUES (?, ?, 'coins', ?, ?, ?, 'pending', ?, ?, ?, ?, ?)"
    ).run(reference, req.user.id, pack.id, pack.coins, finalAmount, method, data.pay_url || null, data.qr_string || null, data.expires_at || null, Date.now());
    if (couponApplied) redeemCoupon(couponApplied.coupon, req.user.id);
    res.json({
      ok: true,
      payment: {
        reference_id: reference,
        amount: finalAmount,
        original_amount: amount,
        discount: couponApplied ? couponApplied.discount : 0,
        coupon_code: couponApplied ? couponApplied.coupon.code : null,
        customer_pays: finalAmount,
        status: "pending",
        method,
        pay_url: data.pay_url || null,
        qr_string: data.qr_string || null,
        va_number: data.va_number || null,
        va_bank: data.va_bank || null,
        expires_at: data.expires_at || null,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal membuat pembayaran." });
  }
});

app.get("/api/payments/:ref", auth, async (req, res) => {
  const ref = String(req.params.ref || "");
  const row = db.prepare("SELECT * FROM payments WHERE reference_id = ? AND user_id = ?").get(ref, req.user.id);
  if (!row) return res.status(404).json({ error: "Pembayaran tidak ditemukan." });
  if (row.status === "pending" && row.method !== "manual" && paymentActive()) {
    try {
      const st = await borderpayStatus(ref);
      if (st && st.status === "paid") {
        creditPayment(row, "status-check");
      } else if (st && (st.status === "expired" || st.status === "failed")) {
        db.prepare("UPDATE payments SET status = ? WHERE id = ?").run(st.status, row.id);
      }
    } catch {}
  }
  const fresh = db.prepare("SELECT * FROM payments WHERE id = ?").get(row.id);
  res.json({
    payment: {
      reference_id: fresh.reference_id,
      status: fresh.status,
      coins: fresh.coins,
      pack_id: fresh.pack_id,
      amount: fresh.amount,
      method: fresh.method,
      manual: fresh.method === "manual",
      manual_note: fresh.method === "manual" ? getPaymentConfig().manual_note || "" : "",
      manual_qris_image: fresh.method === "manual" ? getPaymentConfig().manual_qris_image || "" : "",
      manual_dana: fresh.method === "manual" ? getPaymentConfig().manual_dana || "" : "",
      manual_merchant: fresh.method === "manual" ? getPaymentConfig().manual_merchant || "" : "",
      proof_url: fresh.proof_url || "",
      proof_note: fresh.proof_note || "",
      proof_uploaded_at: fresh.proof_uploaded_at || 0,
      reject_reason: fresh.reject_reason || "",
      pay_url: fresh.pay_url,
      qr_string: fresh.qr_string,
      expires_at: fresh.expires_at,
      paid_at: fresh.paid_at,
    },
    user: publicMe(userById(req.user.id)),
  });
});

// Pengguna mengunggah bukti transfer untuk pembayaran manual.
app.post("/api/payments/:ref/proof", auth, (req, res) => {
  const ref = String(req.params.ref || "");
  const row = db.prepare("SELECT * FROM payments WHERE reference_id = ? AND user_id = ?").get(ref, req.user.id);
  if (!row) return res.status(404).json({ error: "Pembayaran tidak ditemukan." });
  if (row.method !== "manual") return res.status(400).json({ error: "Pembayaran ini bukan mode manual.", code: "not_manual" });
  if (row.status === "paid") return res.status(409).json({ error: "Pembayaran sudah lunas." });
  if (row.status === "expired") return res.status(409).json({ error: "Pembayaran sudah dibatalkan. Buat pembayaran baru." });
  const saved = saveDataUrl(req.body?.image);
  if (saved.error) return res.status(400).json({ error: saved.error });
  const note = clean(req.body?.note || "").slice(0, 200);
  db.prepare("UPDATE payments SET proof_url = ?, proof_note = ?, proof_uploaded_at = ?, reject_reason = '' WHERE id = ?").run(
    saved.url, note, Date.now(), row.id
  );
  notifyPaymentOwner(
    "Bukti transfer perlu dikonfirmasi",
    `${paymentUserLabel(row.user_id)} \u00b7 ${row.coins} koin \u00b7 ${fmtRp(row.amount)} \u00b7 ${ref}`
  );
  res.json({ ok: true, proof_url: saved.url, proof_note: note });
});

app.post("/api/payments/webhook/borderpay", (req, res) => {
  const pay = getPaymentConfig();
  const token = pay.webhook_token || "";
  if (!token) return res.status(503).end();
  if (req.headers["x-borderpay-token"] !== token) return res.status(401).end();
  const payload = req.body || {};
  const event = req.headers["x-borderpay-event"] || payload.event;
  const mode = req.headers["x-borderpay-mode"] || payload.mode;
  const data = payload.data || {};
  if (mode === "test" && process.env.NODE_ENV === "production") return res.status(200).end();
  if (event !== "payment.paid" && data.status !== "paid") return res.status(200).end();
  const row = db.prepare("SELECT * FROM payments WHERE reference_id = ?").get(data.reference_id);
  if (row) {
    if (row.status !== "paid") creditPayment(row, "webhook");
  }
  res.status(200).json({ ok: true });
});

app.post("/api/vip/purchase", auth, (req, res) => {
  const plans = getConfig("vip_plans") || DEFAULT_CONFIG.vip_plans;
  const plan = plans[String(req.body?.plan || "")];
  if (!plan) return res.status(400).json({ error: "Paket VIP tidak ditemukan." });
  const u = userById(req.user.id);
  if ((u.coins || 0) < plan.price) {
    return res.status(402).json({ error: `Koin tidak cukup. Butuh ${plan.price} koin.`, code: "insufficient_coins" });
  }
  const base = Math.max(u.vip_until || 0, Date.now());
  const until = base + plan.days * 24 * 3600 * 1000;
  db.prepare("UPDATE users SET vip_until = ? WHERE id = ?").run(until, u.id);
  addCoins(u.id, -plan.price, "vip", `VIP ${plan.label}`);
  res.json({ ok: true, vip_until: until, user: publicMe(userById(u.id)) });
});

app.put("/api/me/photo", auth, (req, res) => {
  const saved = saveDataUrl(req.body?.image);
  if (saved.error) return res.status(400).json({ error: saved.error });
  db.prepare("UPDATE users SET photo = ? WHERE id = ?").run(saved.url, req.user.id);
  res.json({ ok: true, photo: saved.url, user: publicMe(userById(req.user.id)) });
});

app.delete("/api/me/photo", auth, (req, res) => {
  db.prepare("UPDATE users SET photo = NULL WHERE id = ?").run(req.user.id);
  res.json({ ok: true, user: publicMe(userById(req.user.id)) });
});

app.get("/api/anon/filter-locked", auth, (req, res) => {
  const u = userById(req.user.id);
  res.json({ locked: !isVip(u), preferences: preferencesOf(u) });
});

app.get("/api/anon/state", auth, (req, res) => {
  res.json(anonStateFor(req.user.id));
});

app.get("/api/anon/live", (_req, res) => {
  res.json({ online: onlineUsers.size, chatting: activeChatCount() });
});

app.get("/api/pairs/:id/messages", auth, (req, res) => {
  const p = pairById(req.params.id);
  if (!p || (p.user_a !== req.user.id && p.user_b !== req.user.id))
    return res.status(404).json({ error: "pair tidak ditemukan" });
  const msgs = db.prepare("SELECT * FROM messages WHERE pair_id = ? ORDER BY id ASC LIMIT 500").all(p.id);
  res.json({ messages: msgs.map((m) => messageView(m, req.user.id)) });
});

app.post("/api/anon/end", auth, (req, res) => {
  const p = db.prepare("SELECT * FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active' ORDER BY id DESC LIMIT 1").get(req.user.id, req.user.id);
  if (!p) return res.status(409).json({ error: "Tidak ada chat aktif.", code: "not_in_session" });
  if (Date.now() < p.started_at + MIN_END_AFTER_MS) {
    return res.status(409).json({ error: "Tunggu beberapa detik sebelum mengakhiri chat.", code: "too_early" });
  }
  const ended = endPair(p, "user_ended");
  const other = otherOf(p, req.user.id);
  socketsOf(other).forEach((s) => s.emit("anon:ended", { pair_id: p.id, reason: "partner_left" }));
  pushState(req.user.id);
  pushState(other);
  res.json({ ok: true, pair: pairView(ended, req.user.id) });
});

app.post("/api/anon/dismiss", auth, (req, res) => {
  waitingUsers.delete(req.user.id);
  const p = db.prepare("SELECT * FROM pairs WHERE (user_a = ? OR user_b = ?) AND status != 'active' ORDER BY id DESC LIMIT 1").get(req.user.id, req.user.id);
  if (p) {
    if (p.user_a === req.user.id) db.prepare("UPDATE pairs SET dismissed_a = 1 WHERE id = ?").run(p.id);
    else db.prepare("UPDATE pairs SET dismissed_b = 1 WHERE id = ?").run(p.id);
  }
  pushState(req.user.id);
  res.json({ ok: true });
});

app.post("/api/pairs/:id/friend-request", auth, (req, res) => {
  const p = pairById(req.params.id);
  if (!p || (p.user_a !== req.user.id && p.user_b !== req.user.id))
    return res.status(404).json({ error: "pair tidak ditemukan" });
  if (p.status !== "active") return res.status(409).json({ error: "Chat sudah berakhir.", code: "not_in_session" });
  const other = otherOf(p, req.user.id);
  if (isFriend(req.user.id, other)) return res.status(409).json({ error: "Kalian sudah berteman.", code: "already_friends" });
  if (isBlocked(req.user.id, other)) return res.status(403).json({ error: "Tidak bisa menambah teman.", code: "blocked" });
  if (Date.now() < p.started_at + FRIEND_REQUEST_MIN_MS) {
    return res.status(409).json({
      error: "Ajakan teman baru bisa dikirim setelah ngobrol 1 menit.",
      code: "too_early",
    });
  }
  const existing = friendRequestForPair(p.id);
  if (existing) {
    if (existing.status === "pending") return res.status(409).json({ error: "Permintaan sudah dikirim.", code: "friend_request_exists" });
    return res.status(409).json({ error: "Permintaan teman tidak tersedia.", code: "friend_request_closed" });
  }
  // batas harian
  const since = Date.now() - 24 * 3600 * 1000;
  const today = db.prepare("SELECT COUNT(*) AS c FROM friend_requests WHERE from_id = ? AND created_at > ?").get(req.user.id, since).c;
  if (today >= FRIEND_REQUEST_DAILY_LIMIT) {
    return res.status(429).json({ error: "Batas ajakan teman harian tercapai.", code: "daily_limit_reached" });
  }
  db.prepare("INSERT INTO friend_requests (pair_id, from_id, to_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)").run(
    p.id,
    req.user.id,
    other,
    Date.now()
  );
  socketsOf(other).forEach((s) => s.emit("anon:friend-request", { pair_id: p.id }));
  pushState(req.user.id);
  pushState(other);
  push.sendToUser(other, {
    type: "friend_request",
    title: "Ada yang mengajakmu berteman",
    body: "Buka NgobrolYuk untuk menerima ajakan teman sebelum chat berakhir.",
    url: "/obrolan",
    tag: `ngobrolyuk-freq-${p.id}`,
  }).catch(() => {});
  res.json({ ok: true, pair: pairView(p, req.user.id) });
});

app.post("/api/pairs/:id/friend-request/:answer", auth, (req, res) => {
  const p = pairById(req.params.id);
  if (!p || (p.user_a !== req.user.id && p.user_b !== req.user.id))
    return res.status(404).json({ error: "pair tidak ditemukan" });
  const answer = req.params.answer;
  if (!["accept", "decline"].includes(answer)) return res.status(400).json({ error: "jawaban tidak valid" });
  const fr = friendRequestForPair(p.id);
  if (!fr || fr.status !== "pending") return res.status(409).json({ error: "Tidak ada permintaan teman.", code: "friend_request_closed" });
  if (fr.to_id !== req.user.id) return res.status(403).json({ error: "Bukan untukmu.", code: "invalid_state" });
  if (answer === "accept") {
    db.prepare("UPDATE friend_requests SET status = 'accepted' WHERE id = ?").run(fr.id);
    addFriend(fr.from_id, fr.to_id, "anon");
    endPair(p, "befriended");
    [fr.from_id, fr.to_id].forEach((uid) => {
      socketsOf(uid).forEach((s) => {
        s.emit("friend:created", { friend_id: uid === fr.from_id ? fr.to_id : fr.from_id });
        s.emit("anon:ended", { pair_id: p.id, reason: "befriended" });
      });
      pushState(uid);
    });
  } else {
    db.prepare("UPDATE friend_requests SET status = 'declined' WHERE id = ?").run(fr.id);
    [fr.from_id, fr.to_id].forEach((uid) => {
      socketsOf(uid).forEach((s) => s.emit("anon:friend-request-answer", { pair_id: p.id, accepted: false }));
      pushState(uid);
    });
  }
  res.json({ ok: true, pair: pairView(pairById(p.id), req.user.id) });
});

/* blokir + putus pertemanan; dipakai saat melapor */
function blockAfterReport(me, other) {
  db.prepare("INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)").run(me, other, Date.now());
  const wasFriend = isFriend(me, other);
  db.prepare("DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)").run(me, other, other, me);
  endFriendCallBetween(me, other, "removed");
  if (wasFriend) broadcastFriendRemoved(me, other);
}

app.post("/api/pairs/:id/report", auth, (req, res) => {
  const p = pairById(req.params.id);
  if (!p || (p.user_a !== req.user.id && p.user_b !== req.user.id))
    return res.status(404).json({ error: "pair tidak ditemukan" });
  const other = otherOf(p, req.user.id);
  db.prepare("INSERT INTO reports (reporter_id, reported_id, pair_id, reason, created_at) VALUES (?, ?, ?, ?, ?)").run(
    req.user.id,
    other,
    p.id,
    clean(req.body?.reason || "").slice(0, 300),
    Date.now()
  );
  blockAfterReport(req.user.id, other);
  const ended = endPair(p, "reported");
  socketsOf(other).forEach((s) => s.emit("anon:ended", { pair_id: p.id, reason: "partner_left" }));
  pushState(req.user.id);
  pushState(other);
  res.json({ ok: true, pair: pairView(ended, req.user.id) });
});

app.post("/api/pairs/:id/block", auth, (req, res) => {
  const p = pairById(req.params.id);
  if (!p || (p.user_a !== req.user.id && p.user_b !== req.user.id))
    return res.status(404).json({ error: "pair tidak ditemukan" });
  const other = otherOf(p, req.user.id);
  db.prepare("INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)").run(req.user.id, other, Date.now());
  db.prepare("DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)").run(
    req.user.id,
    other,
    other,
    req.user.id
  );
  const ended = endPair(p, "blocked");
  socketsOf(other).forEach((s) => s.emit("anon:ended", { pair_id: p.id, reason: "partner_left" }));
  socketsOf(other).forEach((s) => s.emit("friend:removed", { friend_id: req.user.id }));
  pushState(req.user.id);
  pushState(other);
  res.json({ ok: true, pair: pairView(ended, req.user.id) });
});


app.get("/api/blocks", auth, (req, res) => {
  const rows = db.prepare("SELECT blocked_id, created_at FROM blocks WHERE blocker_id = ? ORDER BY created_at DESC").all(req.user.id);
  res.json({ blocks: rows.map((r) => ({ user_id: r.blocked_id, created_at: r.created_at })) });
});

app.delete("/api/blocks/:id", auth, (req, res) => {
  db.prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(req.user.id, req.params.id);
  res.json({ ok: true });
});

/* ---------- friends ---------- */
app.get("/api/friends", auth, (req, res) => {
  const rows = db.prepare("SELECT * FROM friends WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
  const out = rows
    .map((r) => {
      const u = userById(r.friend_id);
      if (!u) return null;
      const last = db
        .prepare(
          `SELECT * FROM friend_messages
           WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?)
           ORDER BY id DESC LIMIT 1`
        )
        .get(req.user.id, r.friend_id, r.friend_id, req.user.id);
      const unread = db
        .prepare(
          `SELECT COUNT(*) AS c FROM friend_messages
           WHERE ((user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?))
           AND sender_id = ? AND read_at IS NULL`
        )
        .get(req.user.id, r.friend_id, r.friend_id, req.user.id, r.friend_id).c;
      const online = onlineUsers.has(r.friend_id);
      const me = userById(req.user.id);
      const km = distanceKm(me, u);
      return {
        user_id: r.friend_id,
        origin: r.origin,
        online,
        muted: isMuted(req.user.id, r.friend_id),
        distance_km: km,
        distance_label: fmtDistance(km),
        profile: publicFriend(u, online, me),
        last_message: last
          ? { mine: last.sender_id === req.user.id, body: last.body, image: last.image || null, created_at: last.created_at }
          : null,
        unread_count: unread,
      };
    })
    .filter(Boolean);
  res.json({ friends: out });
});

app.get("/api/friends/:id", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!isFriend(req.user.id, id)) return res.status(403).json({ error: "bukan teman" });
  const u = userById(id);
  if (!u) return res.status(404).json({ error: "Pengguna tidak ditemukan." });
  const fr = db.prepare("SELECT created_at FROM friends WHERE user_id = ? AND friend_id = ?").get(req.user.id, id);
  res.json({ friend: { ...publicFriend(u, onlineUsers.has(id), userById(req.user.id)), friend_since: fr?.created_at || null } });
});

app.post("/api/friends/:id/report", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!isFriend(req.user.id, id)) return res.status(403).json({ error: "bukan teman" });
  const u = userById(id);
  if (!u) return res.status(404).json({ error: "Pengguna tidak ditemukan." });
  db.prepare("INSERT INTO reports (reporter_id, reported_id, pair_id, reason, created_at) VALUES (?, ?, NULL, ?, ?)").run(
    req.user.id,
    id,
    clean(req.body?.reason || "").slice(0, 300),
    Date.now()
  );
  blockAfterReport(req.user.id, id);
  res.json({ ok: true });
});

app.post("/api/friends/:id/block", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!userById(id)) return res.status(404).json({ error: "Pengguna tidak ditemukan." });
  db.prepare("INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)").run(req.user.id, id, Date.now());
  db.prepare("DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)").run(
    req.user.id,
    id,
    id,
    req.user.id
  );
  endFriendCallBetween(req.user.id, id, "removed");
  broadcastFriendRemoved(req.user.id, id);
  res.json({ ok: true });
});

app.delete("/api/friends/:id", auth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare("DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)").run(
    req.user.id,
    id,
    id,
    req.user.id
  );
  endFriendCallBetween(req.user.id, id, "removed");
  broadcastFriendRemoved(req.user.id, id);
  res.json({ ok: true });
});

app.post("/api/friends/:id/mute", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!isFriend(req.user.id, id)) return res.status(403).json({ error: "bukan teman" });
  const on = !!req.body?.muted;
  if (on) db.prepare("INSERT OR IGNORE INTO friend_mutes (user_id, friend_id, created_at) VALUES (?, ?, ?)").run(req.user.id, id, Date.now());
  else db.prepare("DELETE FROM friend_mutes WHERE user_id = ? AND friend_id = ?").run(req.user.id, id);
  res.json({ ok: true, muted: on });
});

app.delete("/api/friends/:id/messages", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!isFriend(req.user.id, id)) return res.status(403).json({ error: "bukan teman" });
  db.prepare("DELETE FROM friend_messages WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?)").run(
    req.user.id, id, id, req.user.id
  );
  socketsOf(id).forEach((s) => s.emit("friend:cleared", { friend_id: req.user.id }));
  socketsOf(req.user.id).forEach((s) => s.emit("friend:cleared", { friend_id: id }));
  res.json({ ok: true });
});

app.get("/api/friends/:id/messages", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!isFriend(req.user.id, id)) return res.status(403).json({ error: "bukan teman" });
  const rows = db
    .prepare(
      `SELECT * FROM friend_messages WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?) ORDER BY id ASC LIMIT 500`
    )
    .all(req.user.id, id, id, req.user.id);
  db.prepare(
    `UPDATE friend_messages SET read_at = ? WHERE ((user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?)) AND sender_id = ? AND read_at IS NULL`
  ).run(Date.now(), req.user.id, id, id, req.user.id, id);
  res.json({ messages: rows.map((m) => ({ id: m.id, mine: m.sender_id === req.user.id, body: m.body, image: m.image || null, created_at: m.created_at })) });
});

app.post("/api/friends/:id/messages", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!isFriend(req.user.id, id)) return res.status(403).json({ error: "bukan teman" });
  const text = clean(req.body?.body);
  let image = null;
  if (req.body?.image) {
    const saved = saveDataUrl(req.body.image);
    if (saved.error) return res.status(400).json({ error: saved.error });
    image = saved.url;
  }
  if (!text && !image) return res.status(400).json({ error: "pesan kosong" });
  const now = Date.now();
  const info = db
    .prepare("INSERT INTO friend_messages (user_a, user_b, sender_id, body, image, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(req.user.id, id, req.user.id, text, image, image ? "image" : "text", now);
  const msg = { id: info.lastInsertRowid, mine: true, body: text, image, created_at: now };
  socketsOf(id).forEach((s) => s.emit("friend:message", { friend_id: req.user.id, message: { ...msg, mine: false } }));
  if (!isMuted(id, req.user.id)) {
    const sender = userById(req.user.id);
    const senderName = sender?.display_name || sender?.username || "Teman";
    push.sendToUser(id, {
      type: "friend_message",
      title: `Pesan dari ${senderName}`,
      body: image ? "Mengirim gambar" : text.slice(0, 120),
      url: `/teman/${req.user.id}`,
      tag: `ngobrolyuk-msg-${req.user.id}`,
    }).catch(() => {});
  }
  res.json({ message: msg });
});

/* ---------- Web Push subscription (notifikasi panggilan saat aplikasi ditutup) ---------- */
app.get("/api/push/status", auth, (req, res) => {
  res.json({ enabled: push.enabled, subscribed: push.countFor(req.user.id) > 0, public_key: push.publicKey });
});

app.post("/api/push/subscribe", auth, (req, res) => {
  if (!push.enabled) return res.status(503).json({ error: "Web Push belum dikonfigurasi di server." });
  const ok = push.subscribe(req.user.id, req.body?.subscription);
  if (!ok) return res.status(400).json({ error: "Data subscription tidak valid." });
  res.json({ ok: true });
});

app.post("/api/push/unsubscribe", auth, (req, res) => {
  push.unsubscribe(req.user.id, req.body?.endpoint);
  res.json({ ok: true });
});

/* ---------- realtime ---------- */
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const friendCalls = new Map(); // call_id -> { a, b, from, to, started_at, timer }

function findFriendCall(a, b) {
  for (const [call_id, c] of friendCalls) {
    if ((c.a === a && c.b === b) || (c.a === b && c.b === a)) return { call_id, ...c };
  }
  return null;
}

function endFriendCall(call_id, reason = "ended") {
  const c = friendCalls.get(call_id);
  if (!c) return;
  clearTimeout(c.timer);
  friendCalls.delete(call_id);
  socketsOf(c.a).forEach((s) => s.emit("friend:call-ended", { call_id, reason }));
  socketsOf(c.b).forEach((s) => s.emit("friend:call-ended", { call_id, reason }));
}

function endFriendCallBetween(a, b, reason = "ended") {
  const found = findFriendCall(a, b);
  if (found) endFriendCall(found.call_id, reason);
}

const waitingUsers = new Map(); // userId -> { since, socket }
const socketsByUser = new Map(); // userId -> Set<socket>
const onlineUsers = new Set();

function socketsOf(uid) {
  return Array.from(socketsByUser.get(uid) || []);
}
function activeChatCount() {
  return db.prepare("SELECT COUNT(*) AS c FROM pairs WHERE status = 'active'").get().c;
}

function broadcastFriendRemoved(a, b) {
  // ke teman yang dihapus: friend_id = orang yang menghapus
  socketsOf(b).forEach((s) => s.emit("friend:removed", { friend_id: a }));
  // ke tab lain milik orang yang menghapus: friend_id = teman yang dihapus
  socketsOf(a).forEach((s) => s.emit("friend:removed", { friend_id: b }));
}

function emitPresence() {
  io.emit("presence", { online: onlineUsers.size, chatting: activeChatCount() });
}

function tryMatch(socket, user, kind = "anon") {
  // kandidat antrean diurutkan: VIP lebih dulu, lalu yang paling lama menunggu
  const candidates = Array.from(waitingUsers.entries())
    .filter(([, entry]) => (entry.kind || "anon") === kind)
    .sort((a, b) => {
      const av = isVip(userById(a[0])) ? 1 : 0;
      const bv = isVip(userById(b[0])) ? 1 : 0;
      if (av !== bv) return bv - av;
      return a[1].since - b[1].since;
    });

  for (const [id, entry] of candidates) {
    if (id === user.id) continue;
    const other = userById(id);
    if (!other) continue;
    if (isBlocked(user.id, id)) continue;
    // match call hanya untuk sesama VIP
    if (kind === "call" && !(isVip(user) && isVip(other))) continue;
    if (kind === "anon") {
      // filter pasangan hanya berlaku untuk VIP; non-VIP selalu "semua"
      const a = isVip(user) ? user : { ...user, gender_filter: "any", min_age: 18, max_age: 99 };
      const b = isVip(other) ? other : { ...other, gender_filter: "any", min_age: 18, max_age: 99 };
      if (!compatible(a, b)) continue;
      // filter jarak (VIP) bila keduanya punya lokasi
      const myDist = user.max_distance_km || 0;
      if (myDist > 0) {
        const d = distanceKm(user, other);
        if (d != null && d > myDist) continue;
      }
      const theirDist = other.max_distance_km || 0;
      if (theirDist > 0) {
        const d = distanceKm(other, user);
        if (d != null && d > theirDist) continue;
      }
    }
    waitingUsers.delete(id);
    waitingUsers.delete(user.id);
    // buat pair baru
    const now = Date.now();
    const icebreaker = randomIcebreaker();
    const info = db
      .prepare("INSERT INTO pairs (user_a, user_b, status, started_at, last_activity, kind, icebreaker) VALUES (?, ?, 'active', ?, ?, ?, ?)")
      .run(user.id, id, now, now, kind, icebreaker);
    const p = pairById(info.lastInsertRowid);
    const room = `pair:${p.id}`;
    entry.socket.join(room);
    socket.join(room);
    // di Anon Chat partner tetap anonim: tanpa foto. Panggilan suara (call) tidak menampilkan foto.
    // initiator = pengguna yang baru masuk antrean; lawan bicara yang sudah menunggu menjadi responder.
    const payload = { pair_id: p.id, kind, icebreaker, partner: publicPartner(user), started_at: now, end_allowed_at: now + MIN_END_AFTER_MS, initiator: false };
    const payloadOther = { ...payload, partner: publicPartner(other), initiator: true };
    entry.socket.emit("anon:matched", payload);
    socket.emit("anon:matched", payloadOther);
    pushState(user.id);
    pushState(id);
    emitPresence();
    return true;
  }
  return false;
}

io.use((socket, next) => {
  try {
    socket.user = jwt.verify(socket.handshake.auth?.token, JWT_SECRET);
    const ban = banOf(userById(socket.user.id));
    if (ban) {
      const err = new Error("banned");
      err.data = { code: "banned", ...ban };
      return next(err);
    }
    next();
  } catch {
    next(new Error("unauthorized"));
  }
});

io.on("connection", (socket) => {
  const user = userById(socket.user.id);
  if (!user) return socket.disconnect(true);
  const uid = user.id;
  if (!socketsByUser.has(uid)) socketsByUser.set(uid, new Set());
  socketsByUser.get(uid).add(socket);
  onlineUsers.add(uid);
  socket.join(`user:${uid}`);
  emitPresence();

  const on = (event, handler) =>
    socket.on(event, (payload) => {
      try {
        handler(payload && typeof payload === "object" ? payload : {});
      } catch (e) {
        console.error("Socket error:", event, e?.message || e);
      }
    });

  socket.emit("presence", { online: onlineUsers.size, chatting: activeChatCount() });
  socket.emit("anon:state", anonStateFor(uid));
  // kirim ulang panggilan teman yang masih berlangsung (mis. setelah reload / koneksi sempat putus)
  for (const [call_id, c] of friendCalls) {
    if (c.to === uid && !c.started) {
      const caller = userById(c.from);
      socket.emit("friend:call-incoming", {
        call_id,
        from: c.from,
        name: caller?.display_name || caller?.username || `Pengguna #${c.from}`,
        photo: caller?.photo || null,
      });
    } else if (c.from === uid) {
      socket.emit("friend:calling", { call_id, friend_id: c.to });
    }
    if ((c.a === uid || c.b === uid) && c.started) {
      socket.emit("friend:call-started", {
        call_id,
        friend_id: uid === c.a ? c.b : c.a,
        initiator: c.from === uid,
      });
    }
  }
  // gabungkan socket ke room pair aktif (supaya tetap menerima pesan setelah reload)
  const activePair = db.prepare("SELECT id FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active' ORDER BY id DESC LIMIT 1").get(uid, uid);
  if (activePair) socket.join(`pair:${activePair.id}`);

  on("anon:queue", (payload = {}) => {
    const kind = payload?.kind === "call" ? "call" : "anon";
    if (waitingUsers.has(uid)) return;
    const active = db.prepare("SELECT 1 FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active'").get(uid, uid);
    if (active) return;
    // tandai semua sesi selesai lama sebagai ditutup agar layar "chat selesai" tidak muncul lagi
    db.prepare("UPDATE pairs SET dismissed_a = 1 WHERE user_a = ? AND status != 'active'").run(uid);
    db.prepare("UPDATE pairs SET dismissed_b = 1 WHERE user_b = ? AND status != 'active'").run(uid);
    const u = userById(uid);
    if (!u.birth_date || !u.gender) return socket.emit("anon:error", { code: "onboarding_required" });
    if (kind === "call" && !isVip(u)) {
      return socket.emit("anon:error", { code: "vip_required", message: "Match Call khusus VIP." });
    }
    waitingUsers.set(uid, { since: Date.now(), socket, kind });
    if (!tryMatch(socket, u, kind)) {
      socket.emit("anon:searching", { queued_since: waitingUsers.get(uid).since, queue_kind: kind });
      pushState(uid);
    }
  });

  on("anon:cancel", () => {
    waitingUsers.delete(uid);
    socket.emit("anon:cancelled");
    pushState(uid);
  });

  on("anon:typing", () => {
    const p = db.prepare("SELECT * FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active'").get(uid, uid);
    if (!p) return;
    io.to(`pair:${p.id}`).emit("anon:typing", { pair_id: p.id, user_id: uid });
  });

  on("anon:send", ({ pair_id, body, client_msg_id }) => {
    const p = pairById(pair_id);
    if (!p || p.status !== "active" || (p.user_a !== uid && p.user_b !== uid)) return;
    const other = otherOf(p, uid);
    if (isBlocked(uid, other)) return;
    const text = clean(body);
    if (!text) return;
    if (hasBadWord(text)) {
      return socket.emit("anon:message-rejected", {
        pair_id,
        client_msg_id,
        category: "word",
        message: "Pesan ini memuat kata terlarang.",
      });
    }
    if (isLink(text)) {
      const mineCount = db.prepare("SELECT COUNT(*) AS c FROM messages WHERE pair_id = ? AND sender_id = ?").get(pair_id, uid).c;
      const theirsCount = db.prepare("SELECT COUNT(*) AS c FROM messages WHERE pair_id = ? AND sender_id = ?").get(pair_id, other).c;
      if (mineCount < LINK_LOCK_MESSAGES || theirsCount < LINK_LOCK_MESSAGES) {
        return socket.emit("anon:message-rejected", {
          pair_id,
          client_msg_id,
          category: "url",
          message: "Tautan dan akun sosmed belum terbuka.",
          unlock: { required: LINK_LOCK_MESSAGES, mine: mineCount, theirs: theirsCount },
        });
      }
    }
    const now = Date.now();
    const info = db
      .prepare("INSERT INTO messages (pair_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)")
      .run(pair_id, uid, text, now);
    db.prepare("UPDATE pairs SET last_activity = ? WHERE id = ?").run(now, pair_id);
    const msg = { id: info.lastInsertRowid, body: text, created_at: now };
    socket.emit("anon:message", { pair_id, message: { ...msg, mine: true }, sender_id: uid, client_msg_id });
    socketsOf(other)
      .filter((s) => s.id !== socket.id)
      .forEach((s) => s.emit("anon:message", { pair_id, message: { ...msg, mine: false }, sender_id: uid }));
    // socket lain milik pengirim (tab lain)
    socketsOf(uid)
      .filter((s) => s.id !== socket.id)
      .forEach((s) => s.emit("anon:message", { pair_id, message: { ...msg, mine: true }, sender_id: uid }));
  });

  on("friend:send", ({ friend_id, body, image }) => {
    const fid = Number(friend_id);
    if (!isFriend(uid, fid)) return;
    const text = clean(body);
    let img = null;
    if (image) {
      const saved = saveDataUrl(image);
      if (saved.error) return socket.emit("friend:error", { error: saved.error });
      img = saved.url;
    }
    if (!text && !img) return;
    const now = Date.now();
    const info = db
      .prepare("INSERT INTO friend_messages (user_a, user_b, sender_id, body, image, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(uid, fid, uid, text, img, img ? "image" : "text", now);
    const msg = { id: info.lastInsertRowid, mine: false, body: text, image: img, created_at: now };
    socketsOf(fid).forEach((s) => s.emit("friend:message", { friend_id: uid, message: msg }));
    socket.emit("friend:message", { friend_id: fid, message: { ...msg, mine: true } });
    if (!isMuted(fid, uid)) {
      const sender = userById(uid);
      const senderName = sender?.display_name || sender?.username || "Teman";
      push.sendToUser(fid, {
        type: "friend_message",
        title: `Pesan dari ${senderName}`,
        body: img ? "Mengirim gambar" : text.slice(0, 120),
        url: `/teman/${uid}`,
        tag: `ngobrolyuk-msg-${uid}`,
      }).catch(() => {});
    }
  });

  on("friend:read", ({ friend_id }) => {
    const fid = Number(friend_id);
    db.prepare(
      `UPDATE friend_messages SET read_at = ? WHERE ((user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?)) AND sender_id = ? AND read_at IS NULL`
    ).run(Date.now(), uid, fid, fid, uid, fid);
  });

  /* ---------- Panggilan suara antar teman ---------- */
  on("friend:call", ({ friend_id }) => {
    const fid = Number(friend_id);
    if (!isFriend(uid, fid) || isBlocked(uid, fid)) return;
    const found = findFriendCall(uid, fid);
    if (found) {
      if (found.from === fid && found.to === uid && !found.started) {
        // teman sedang memanggil kita -> menelepon balik berarti menerima
        clearTimeout(found.timer);
        found.started = true;
        socketsOf(found.from).forEach((s) => s.emit("friend:call-started", { call_id: found.call_id, friend_id: uid, initiator: true }));
        socketsOf(found.to).forEach((s) => s.emit("friend:call-started", { call_id: found.call_id, friend_id: fid, initiator: false }));
        return;
      }
      if (found.from === uid) {
        return socketsOf(uid).forEach((s) => s.emit("friend:calling", { call_id: found.call_id, friend_id: fid }));
      }
      return socket.emit("friend:call-error", { message: "Teman sedang dalam panggilan lain." });
    }
    const caller = userById(uid);
    const call_id = crypto.randomUUID();
    const timer = setTimeout(() => endFriendCall(call_id, "missed"), 60_000);
    friendCalls.set(call_id, { a: uid, b: fid, from: uid, to: fid, started_at: Date.now(), started: false, timer });
    const callerName = caller.display_name || caller.username || `Pengguna #${uid}`;
    socketsOf(fid).forEach((s) => s.emit("friend:call-incoming", {
      call_id,
      from: uid,
      name: callerName,
      photo: caller.photo || null,
    }));
    socketsOf(uid).forEach((s) => s.emit("friend:calling", { call_id, friend_id: fid }));
    // notifikasi push agar panggilan tetap terdengar walau aplikasi ditutup
    push.sendToUser(fid, {
      type: "friend_call",
      call_id,
      from: uid,
      name: callerName,
      title: `Panggilan suara dari ${callerName}`,
      body: "Ketuk untuk menerima atau menolak panggilan di NgobrolYuk",
      url: `/teman/${uid}`,
    }).catch(() => {});
  });

  on("friend:call-answer", ({ call_id, accept }) => {
    const c = friendCalls.get(call_id);
    if (!c || c.to !== uid) return;
    if (!accept) return endFriendCall(call_id, "declined");
    clearTimeout(c.timer);
    c.started = true;
    socketsOf(c.from).forEach((s) => s.emit("friend:call-started", { call_id, friend_id: c.to, initiator: true }));
    socketsOf(c.to).forEach((s) => s.emit("friend:call-started", { call_id, friend_id: c.from, initiator: false }));
  });

  on("friend:call-end", ({ call_id }) => {
    const c = friendCalls.get(call_id);
    if (!c || (c.a !== uid && c.b !== uid)) return;
    endFriendCall(call_id, "ended");
  });

  on("friend:call-signal", ({ call_id, data }) => {
    const c = friendCalls.get(call_id);
    if (!c || (c.a !== uid && c.b !== uid)) return;
    const other = c.a === uid ? c.b : c.a;
    socketsOf(other)
      .filter((s) => s.id !== socket.id)
      .forEach((s) => s.emit("friend:call-signal", { call_id, from: uid, data }));
  });

  /* ---------- WebRTC signaling untuk Match Call (khusus VIP) ---------- */
  on("call:signal", ({ pair_id, data }) => {
    const p = pairById(pair_id);
    if (!p || p.status !== "active" || (p.user_a !== uid && p.user_b !== uid)) return;
    if (p.kind !== "call") return;
    const other = otherOf(p, uid);
    socketsOf(other)
      .filter((s) => s.id !== socket.id)
      .forEach((s) => s.emit("call:signal", { pair_id, from: uid, data }));
  });

  socket.on("disconnect", () => {
    waitingUsers.delete(uid);
    const set = socketsByUser.get(uid);
    if (set) {
      set.delete(socket);
      if (set.size === 0) {
        socketsByUser.delete(uid);
        onlineUsers.delete(uid);
        for (const [call_id, c] of friendCalls) {
          if (c.a === uid || c.b === uid) endFriendCall(call_id, "disconnected");
        }
      }
    }
    emitPresence();
  });
});

/* putuskan pengguna yang baru diban: chat, antrean, panggilan, dan socket */
function kickBanned(userId) {
  const ban = banOf(userById(userId));
  if (!ban) return;
  waitingUsers.delete(userId);
  for (const p of db.prepare("SELECT * FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active'").all(userId, userId)) {
    endPair(p, "user_ended");
    const other = otherOf(p, userId);
    socketsOf(other).forEach((s) => s.emit("anon:ended", { pair_id: p.id, reason: "partner_left" }));
    pushState(other);
  }
  for (const [call_id, c] of friendCalls) {
    if (c.a === userId || c.b === userId) endFriendCall(call_id, "ended");
  }
  socketsOf(userId).forEach((s) => {
    s.emit("account:banned", ban);
    s.disconnect(true);
  });
}

/* sweep: tutup chat yang 24 jam tidak aktif */
setInterval(() => {
  const now = Date.now();
  const rows = db.prepare("SELECT * FROM pairs WHERE status = 'active'").all();
  for (const p of rows) {
    const last = Math.max(p.last_activity, p.started_at);
    if (now - last > INACTIVE_END_MS) {
      endPair(p, "inactive");
      pushState(p.user_a);
      pushState(p.user_b);
    }
  }
  emitPresence();
}, 60_000);

/* ================= PANEL ADMIN ================= */
const adminApi = registerAdmin({
  app, db, jwt, bcrypt, JWT_SECRET, PUBLIC_URL,
  getConfig, setConfig, DEFAULT_CONFIG,
  getPaymentConfig, setPaymentConfig,
  borderpayTestKey, borderpayStatus, creditPayment,
  addCoins, userById, publicMe, calcAge, clean,
  onlineUsers, waitingUsers, isVip, saveDataUrl, push, createBackup, kickBanned,
});

/* backup otomatis harian */
let lastBackupDay = "";
setInterval(() => {
  const day = todayKey();
  if (day !== lastBackupDay) {
    lastBackupDay = day;
    const b = createBackup("harian");
    if (b) console.log("Backup harian:", b.filename);
  }
}, 10 * 60_000);

/* alert owner bila ada error server 500 (maks 1 tiap 5 menit agar tidak spam) */
let last500Alert = 0;
app.use((err, req, res, _next) => {
  console.error("Server error:", req.method, req.path, err?.message || err);
  const now = Date.now();
  if (now - last500Alert > 5 * 60_000) {
    last500Alert = now;
    push.sendToAdmins({
      type: "payment_owner",
      title: "Error server 500",
      body: `${req.method} ${req.path}: ${(err?.message || "unknown").slice(0, 120)}`,
      url: "/admin",
    }).catch(() => {});
  }
  if (res.headersSent) return;
  res.status(500).json({ error: "Terjadi kesalahan server." });
});

server.listen(PORT, () => console.log(`NgobrolYuk server running on http://localhost:${PORT} (data: ${DATA_DIR})`));

/* ---------- serve client build (production) ---------- */
const CLIENT_DIST = process.env.CLIENT_DIST || path.resolve(__dirname, "..", "..", "client", "dist");
if (fs.existsSync(CLIENT_DIST)) {
  // file aset ber-hash aman di-cache lama; file lain (index.html, sw.js, manifest) selalu revalidasi
  app.use(
    express.static(CLIENT_DIST, {
      setHeaders: (res, filePath) => {
        if (/[\\/]assets[\\/]/.test(filePath)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    })
  );
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/socket.io")) return next();
    // Jangan pernah kirim index.html untuk aset yang tidak ada (mencegah halaman kosong karena JS lama)
    if (req.path.startsWith("/assets/") || /\.[a-zA-Z0-9]{1,8}$/.test(req.path)) {
      return res.status(404).type("text/plain").send("Not found");
    }
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(path.join(CLIENT_DIST, "index.html"));
  });
}

