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

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const PUBLIC_URL = process.env.PUBLIC_URL || `http://localhost:${PORT}`;
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const ALLOW_DEMO_LOGIN = process.env.ALLOW_DEMO_LOGIN !== "false";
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
};
const VIP_PRICE_USD = { day: 0.49, week: 1.99, month: 5.99 };
const CHECKIN_REWARD = 20;
const COIN_PACKS = {
  small: { id: "small", coins: 100, price_usd: 1.49 },
  medium: { id: "medium", coins: 500, price_usd: 5.99 },
  large: { id: "large", coins: 1200, price_usd: 11.99 },
};
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/* ---------- BorderPay payment gateway ---------- */
const BORDERPAY_API_KEY = process.env.BORDERPAY_API_KEY || "";
const BORDERPAY_WEBHOOK_TOKEN = process.env.BORDERPAY_WEBHOOK_TOKEN || "";
const BORDERPAY_BASE = "https://borderpay.id/api/v1";
const USD_TO_IDR = Number(process.env.USD_TO_IDR || 16000);

function borderpayConfigured() {
  return !!BORDERPAY_API_KEY;
}

function rupiahFromUsd(usd) {
  return Math.max(1000, Math.round(Number(usd || 0) * USD_TO_IDR / 500) * 500);
}

async function borderpayCreate({ amount, method = "qris", bank_code, reference_id, return_url, customer_phone }) {
  const body = { amount, method, reference_id, return_url };
  if (bank_code) body.bank_code = bank_code;
  if (customer_phone) body.customer_phone = customer_phone;
  const res = await fetch(`${BORDERPAY_BASE}/payments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${BORDERPAY_API_KEY}`, "Content-Type": "application/json" },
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
  const res = await fetch(`${BORDERPAY_BASE}/payments/${encodeURIComponent(referenceId)}`, {
    headers: { Authorization: `Bearer ${BORDERPAY_API_KEY}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  return data;
}

// Kredit koin sekali saja (idempoten) setelah pembayaran lunas.
function creditPayment(pay, source = "webhook") {
  const row = db.prepare("SELECT * FROM payments WHERE id = ?").get(pay.id);
  if (!row || row.credited) return false;
  db.prepare("UPDATE payments SET status = 'paid', paid_at = ?, credited = 1 WHERE id = ?").run(Date.now(), row.id);
  if (row.coins > 0) addCoins(row.user_id, row.coins, "topup", `Top-up ${row.coins} koin (${row.pack_id}, ${source})`);
  return true;
}
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";

/* ---------- konfigurasi dinamis (bisa diubah dari panel admin) ---------- */
const DEFAULT_CONFIG = {
  vip_plans: Object.fromEntries(Object.entries(VIP_PLANS).map(([k, v]) => [k, { ...v, price_usd: VIP_PRICE_USD[k] }])),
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

const app = express();
app.use(cors());
app.use(express.json({ limit: "8mb" }));

/* ---------- upload gambar ---------- */
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.env.DATA_DIR || path.join(__dirname, ".."), "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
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
function hasBadWord(text) {
  return BAD_WORDS.some((w) => new RegExp(w, "i").test(text));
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
    preferences: { gender_filter: u.gender_filter || "any", min_age: u.min_age, max_age: u.max_age },
    onboarding: {
      required: !u.birth_date || !u.gender,
      missing: [!u.birth_date && "birth_date", !u.gender && "gender"].filter(Boolean),
    },
  };
}

function publicPartner(u) {
  return { gender: u.gender, gender_label: GENDER_LABEL[u.gender] || "Anonim", age: calcAge(u.birth_date), label: anonLabel(u) };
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
    next();
  } catch {
    return res.status(401).json({ error: "invalid token" });
  }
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

  const waiting = waitingUsers.get(me);
  if (waiting) {
    return { state: "searching", queued_since: waiting.since, queue_kind: waiting.kind || "anon", pair: null, messages: [] };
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
    if (!info.sub || !info.email) throw new Error("profil google tidak lengkap");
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
  if (!user && email) {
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
  if (!ALLOW_DEMO_LOGIN) return res.status(403).json({ error: "demo login dimatikan" });
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "email tidak valid" });
  const user = upsertGoogleUser(`demo:${email}`, email);
  res.json({ token: sign(user), user: publicMe(user) });
});

app.post("/api/logout", (_req, res) => res.json({ ok: true }));

app.get("/api/me", auth, (req, res) => {
  const user = userById(req.user.id);
  if (!user) return res.status(404).json({ error: "not found" });
  res.json({ user: publicMe(user) });
});

/* onboarding: wajib isi tanggal lahir + gender */
app.post("/api/onboarding", auth, (req, res) => {
  const { birth_date, gender } = req.body || {};
  if (!isValidDate(birth_date)) return res.status(400).json({ error: "Tanggal lahir tidak valid." });
  if (!VALID_GENDERS.includes(gender)) return res.status(400).json({ error: "Pilih jenis kelamin." });
  const age = calcAge(birth_date);
  if (age == null || age < 18) {
    return res.status(403).json({ error: "NgobrolYuk hanya untuk 18 tahun ke atas.", code: "underage" });
  }
  const user = userById(req.user.id);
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
  const { gender_filter, min_age, max_age } = req.body || {};
  const gf = ["any", "F", "M"].includes(gender_filter) ? gender_filter : pref.gender_filter;
  const min = Number.isInteger(min_age) ? Math.min(99, Math.max(18, min_age)) : pref.min_age;
  const max = Number.isInteger(max_age) ? Math.min(99, Math.max(min, max_age)) : Math.max(min, pref.max_age);
  db.prepare("UPDATE users SET gender_filter = ?, min_age = ?, max_age = ? WHERE id = ?").run(gf, min, max, cur.id);
  res.json({ preferences: { gender_filter: gf, min_age: min, max_age: max } });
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
  db.prepare("UPDATE users SET last_checkin_day = ? WHERE id = ?").run(today, u.id);
  const reward = getConfig("checkin_reward") || DEFAULT_CONFIG.checkin_reward;
  addCoins(u.id, reward, "checkin", "Hadiah check-in harian");
  res.json({ ok: true, reward, user: publicMe(userById(u.id)) });
});

app.post("/api/vip/coins/buy", auth, async (req, res) => {
  const packs = getConfig("coin_packs") || DEFAULT_CONFIG.coin_packs;
  const pack = packs.find((p) => p.id === String(req.body?.pack || ""));
  if (!pack) return res.status(400).json({ error: "Paket koin tidak ditemukan." });
  const amount = pack.price_idr || rupiahFromUsd(pack.price_usd);
  if (!borderpayConfigured()) {
    return res.status(503).json({ error: "Payment gateway belum dikonfigurasi. Hubungi admin.", code: "payment_not_configured" });
  }
  const reference = `COIN-${req.user.id}-${pack.id}-${Date.now()}`;
  const method = req.body?.method === "va" ? "va" : "qris";
  try {
    const data = await borderpayCreate({
      amount,
      method,
      bank_code: method === "va" ? String(req.body?.bank_code || "BCA") : undefined,
      reference_id: reference,
      return_url: `${PUBLIC_URL}/vip?pay=success&ref=${encodeURIComponent(reference)}`,
    });
    db.prepare(
      "INSERT INTO payments (reference_id, user_id, kind, pack_id, coins, amount, status, method, pay_url, qr_string, expires_at, created_at) VALUES (?, ?, 'coins', ?, ?, ?, 'pending', ?, ?, ?, ?, ?)"
    ).run(reference, req.user.id, pack.id, pack.coins, data.amount || amount, method, data.pay_url || null, data.qr_string || null, data.expires_at || null, Date.now());
    res.json({
      ok: true,
      payment: {
        reference_id: reference,
        amount: data.amount || amount,
        customer_pays: data.customer_pays || data.amount || amount,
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
  if (row.status === "pending" && borderpayConfigured()) {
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
      pay_url: fresh.pay_url,
      qr_string: fresh.qr_string,
      expires_at: fresh.expires_at,
      paid_at: fresh.paid_at,
    },
    user: publicMe(userById(req.user.id)),
  });
});

app.post("/api/payments/webhook/borderpay", (req, res) => {
  if (!BORDERPAY_WEBHOOK_TOKEN) return res.status(503).end();
  if (req.headers["x-borderpay-token"] !== BORDERPAY_WEBHOOK_TOKEN) return res.status(401).end();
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


/* ================= PANEL ADMIN ================= */
const ADMIN_JWT_SECRET = `${JWT_SECRET}:admin`;

function signAdmin() {
  return jwt.sign({ admin: true }, ADMIN_JWT_SECRET, { expiresIn: "12h" });
}

function adminAuth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "no token" });
  try {
    const p = jwt.verify(token, ADMIN_JWT_SECRET);
    if (!p.admin) throw new Error("not admin");
    req.admin = p;
    next();
  } catch {
    return res.status(401).json({ error: "invalid token" });
  }
}

function adminConfigured() {
  return !!(ADMIN_EMAIL && ADMIN_PASSWORD);
}

app.get("/api/admin/status", (_req, res) => {
  res.json({ configured: adminConfigured() });
});

app.post("/api/admin/login", (req, res) => {
  if (!adminConfigured()) {
    return res.status(503).json({ error: "Panel admin belum dikonfigurasi. Set ADMIN_EMAIL dan ADMIN_PASSWORD di environment server." });
  }
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (email !== ADMIN_EMAIL || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Email atau password admin salah." });
  }
  res.json({ ok: true, token: signAdmin(), email: ADMIN_EMAIL });
});

app.get("/api/admin/dashboard", adminAuth, (_req, res) => {
  const now = Date.now();
  const day = 24 * 3600 * 1000;
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const count = (sql, ...args) => one(sql, ...args).c || 0;
  res.json({
    users: {
      total: count("SELECT COUNT(*) c FROM users"),
      today: count("SELECT COUNT(*) c FROM users WHERE created_at > ?", now - day),
      vip: count("SELECT COUNT(*) c FROM users WHERE vip_until > ?", now),
      banned: count("SELECT COUNT(*) c FROM users WHERE banned_until > ?", now),
      online: onlineUsers.size,
    },
    chats: {
      active_pairs: count("SELECT COUNT(*) c FROM pairs WHERE status = 'active'"),
      today_pairs: count("SELECT COUNT(*) c FROM pairs WHERE started_at > ?", now - day),
      messages_today: count("SELECT COUNT(*) c FROM messages WHERE created_at > ?", now - day),
      friend_messages_today: count("SELECT COUNT(*) c FROM friend_messages WHERE created_at > ?", now - day),
      waiting: waitingUsers.size,
    },
    economy: {
      coins_in_circulation: one("SELECT COALESCE(SUM(coins), 0) c FROM users").c || 0,
      topup_today: one("SELECT COALESCE(SUM(amount), 0) c FROM coin_transactions WHERE kind = 'topup' AND created_at > ?", now - day).c || 0,
      vip_purchases_today: count("SELECT COUNT(*) c FROM coin_transactions WHERE kind = 'vip' AND created_at > ?", now - day),
    },
    reports: {
      total: count("SELECT COUNT(*) c FROM reports"),
      today: count("SELECT COUNT(*) c FROM reports WHERE created_at > ?", now - day),
    },
  });
});

app.get("/api/admin/users", adminAuth, (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  const limit = Math.min(100, Number(req.query.limit || 50));
  let rows;
  if (q) {
    const like = `%${q}%`;
    rows = db
      .prepare(
        `SELECT * FROM users WHERE LOWER(COALESCE(email, '')) LIKE ? OR LOWER(COALESCE(username, '')) LIKE ? OR LOWER(COALESCE(display_name, '')) LIKE ? OR CAST(id AS TEXT) = ? ORDER BY id DESC LIMIT ?`
      )
      .all(like, like, like, q, limit);
  } else {
    rows = db.prepare("SELECT * FROM users ORDER BY id DESC LIMIT ?").all(limit);
  }
  const now = Date.now();
  res.json({
    users: rows.map((u) => ({
      id: u.id,
      email: u.email,
      username: u.username,
      display_name: u.display_name || "",
      gender: u.gender,
      age: calcAge(u.birth_date),
      coins: u.coins || 0,
      vip: (u.vip_until || 0) > now,
      vip_until: (u.vip_until || 0) > now ? u.vip_until : null,
      banned_until: (u.banned_until || 0) > now ? u.banned_until : null,
      ban_reason: u.ban_reason || "",
      created_at: u.created_at,
    })),
  });
});

app.patch("/api/admin/users/:id", adminAuth, (req, res) => {
  const id = Number(req.params.id);
  const u = userById(id);
  if (!u) return res.status(404).json({ error: "Pengguna tidak ditemukan." });
  const { coins_delta, coins_set, vip_days, vip_clear, ban_days, ban_clear, ban_reason } = req.body || {};
  if (coins_set !== undefined) {
    const v = Math.max(0, Math.floor(Number(coins_set) || 0));
    db.prepare("UPDATE users SET coins = ? WHERE id = ?").run(v, id);
  }
  if (coins_delta !== undefined) {
    const d = Math.floor(Number(coins_delta) || 0);
    if (d) addCoins(id, d, "admin", "Penyesuaian oleh admin");
  }
  if (vip_days !== undefined) {
    const days = Math.max(0, Number(vip_days) || 0);
    if (days === 0) db.prepare("UPDATE users SET vip_until = 0 WHERE id = ?").run(id);
    else {
      const base = Math.max(u.vip_until || 0, Date.now());
      db.prepare("UPDATE users SET vip_until = ? WHERE id = ?").run(base + days * 24 * 3600 * 1000, id);
    }
  }
  if (vip_clear) db.prepare("UPDATE users SET vip_until = 0 WHERE id = ?").run(id);
  if (ban_clear) db.prepare("UPDATE users SET banned_until = 0, ban_reason = '' WHERE id = ?").run(id);
  if (ban_days !== undefined && Number(ban_days) > 0) {
    const days = Math.min(3650, Number(ban_days));
    db.prepare("UPDATE users SET banned_until = ?, ban_reason = ? WHERE id = ?").run(Date.now() + days * 24 * 3600 * 1000, clean(ban_reason || "").slice(0, 200), id);
  }
  const fresh = userById(id);
  const now = Date.now();
  res.json({
    ok: true,
    user: {
      id: fresh.id,
      coins: fresh.coins || 0,
      vip: (fresh.vip_until || 0) > now,
      vip_until: (fresh.vip_until || 0) > now ? fresh.vip_until : null,
      banned_until: (fresh.banned_until || 0) > now ? fresh.banned_until : null,
      ban_reason: fresh.ban_reason || "",
    },
  });
});

app.delete("/api/admin/users/:id", adminAuth, (req, res) => {
  const id = Number(req.params.id);
  const u = userById(id);
  if (!u) return res.status(404).json({ error: "Pengguna tidak ditemukan." });
  db.prepare("DELETE FROM friends WHERE user_id = ? OR friend_id = ?").run(id, id);
  db.prepare("DELETE FROM friend_messages WHERE user_a = ? OR user_b = ?").run(id, id);
  db.prepare("DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?").run(id, id);
  db.prepare("DELETE FROM messages WHERE pair_id IN (SELECT id FROM pairs WHERE user_a = ? OR user_b = ?)").run(id, id);
  db.prepare("DELETE FROM pairs WHERE user_a = ? OR user_b = ?").run(id, id);
  db.prepare("DELETE FROM coin_transactions WHERE user_id = ?").run(id);
  db.prepare("DELETE FROM users WHERE id = ?").run(id);
  res.json({ ok: true });
});

app.get("/api/admin/reports", adminAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, ru.username AS reporter_username, ru.email AS reporter_email, tu.username AS reported_username, tu.email AS reported_email
       FROM reports r LEFT JOIN users ru ON ru.id = r.reporter_id LEFT JOIN users tu ON tu.id = r.reported_id
       ORDER BY r.id DESC LIMIT 100`
    )
    .all();
  res.json({
    reports: rows.map((r) => ({
      id: r.id,
      reporter: { id: r.reporter_id, username: r.reporter_username, email: r.reporter_email },
      reported: { id: r.reported_id, username: r.reported_username, email: r.reported_email },
      pair_id: r.pair_id,
      reason: r.reason || "",
      created_at: r.created_at,
    })),
  });
});

app.delete("/api/admin/reports/:id", adminAuth, (req, res) => {
  db.prepare("DELETE FROM reports WHERE id = ?").run(Number(req.params.id));
  res.json({ ok: true });
});

app.get("/api/admin/config", adminAuth, (_req, res) => {
  res.json({
    vip_plans: getConfig("vip_plans") || DEFAULT_CONFIG.vip_plans,
    coin_packs: getConfig("coin_packs") || DEFAULT_CONFIG.coin_packs,
    checkin_reward: getConfig("checkin_reward") || DEFAULT_CONFIG.checkin_reward,
    features: getConfig("features") || DEFAULT_CONFIG.features,
    app: getConfig("app") || DEFAULT_CONFIG.app,
    payment: { borderpay_configured: borderpayConfigured(), webhook_configured: !!BORDERPAY_WEBHOOK_TOKEN, usd_to_idr: USD_TO_IDR },
    defaults: DEFAULT_CONFIG,
  });
});

app.put("/api/admin/config", adminAuth, (req, res) => {
  const b = req.body || {};
  if (b.vip_plans && typeof b.vip_plans === "object") {
    const plans = {};
    for (const [id, p] of Object.entries(b.vip_plans)) {
      if (!DEFAULT_CONFIG.vip_plans[id]) continue;
      plans[id] = {
        id,
        label: clean(p.label || DEFAULT_CONFIG.vip_plans[id].label).slice(0, 30),
        days: Math.max(1, Math.min(365, Number(p.days) || DEFAULT_CONFIG.vip_plans[id].days)),
        price: Math.max(0, Math.floor(Number(p.price) || 0)),
        price_usd: Math.max(0, Number(p.price_usd) || 0),
      };
    }
    if (Object.keys(plans).length) setConfig("vip_plans", plans);
  }
  if (Array.isArray(b.coin_packs)) {
    const packs = b.coin_packs
      .filter((p) => p && p.id)
      .map((p) => ({ id: String(p.id).slice(0, 20), coins: Math.max(1, Math.floor(Number(p.coins) || 0)), price_usd: Math.max(0, Number(p.price_usd) || 0) }));
    if (packs.length) setConfig("coin_packs", packs);
  }
  if (b.checkin_reward !== undefined) {
    setConfig("checkin_reward", Math.max(0, Math.floor(Number(b.checkin_reward) || 0)));
  }
  if (b.features && typeof b.features === "object") {
    const cur = getConfig("features") || DEFAULT_CONFIG.features;
    const next = { ...cur };
    for (const k of ["match_call", "filter", "photo", "image_chat", "demo_login"]) {
      if (b.features[k] !== undefined) next[k] = !!b.features[k];
    }
    setConfig("features", next);
  }
  if (b.app && typeof b.app === "object") {
    const cur = getConfig("app") || DEFAULT_CONFIG.app;
    setConfig("app", {
      name: clean(b.app.name ?? cur.name).slice(0, 40) || cur.name,
      tagline: clean(b.app.tagline ?? cur.tagline).slice(0, 120),
    });
  }
  res.json({ ok: true });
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
           WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?)
           AND sender_id = ? AND read_at IS NULL`
        )
        .get(req.user.id, r.friend_id, r.friend_id, req.user.id, r.friend_id).c;
      return {
        user_id: r.friend_id,
        origin: r.origin,
        online: onlineUsers.has(r.friend_id),
        last_message: last ? { mine: last.sender_id === req.user.id, body: last.body, created_at: last.created_at } : null,
        unread_count: unread,
      };
    })
    .filter(Boolean);
  res.json({ friends: out });
});

app.delete("/api/friends/:id", auth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare("DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)").run(
    req.user.id,
    id,
    id,
    req.user.id
  );
  socketsOf(id).forEach((s) => s.emit("friend:removed", { friend_id: req.user.id }));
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
    `UPDATE friend_messages SET read_at = ? WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?) AND sender_id = ? AND read_at IS NULL`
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
  res.json({ message: msg });
});

/* ---------- realtime ---------- */
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const waitingUsers = new Map(); // userId -> { since, socket }
const socketsByUser = new Map(); // userId -> Set<socket>
const onlineUsers = new Set();

function socketsOf(uid) {
  return Array.from(socketsByUser.get(uid) || []);
}
function activeChatCount() {
  return db.prepare("SELECT COUNT(*) AS c FROM pairs WHERE status = 'active'").get().c;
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
    }
    waitingUsers.delete(id);
    // buat pair baru
    const now = Date.now();
    const info = db
      .prepare("INSERT INTO pairs (user_a, user_b, status, started_at, last_activity, kind) VALUES (?, ?, 'active', ?, ?, ?)")
      .run(user.id, id, now, now, kind);
    const p = pairById(info.lastInsertRowid);
    const room = `pair:${p.id}`;
    entry.socket.join(room);
    socket.join(room);
    // di Anon Chat partner tetap anonim: tanpa foto. Panggilan suara (call) tidak menampilkan foto.
    // initiator = pengguna yang baru masuk antrean; lawan bicara yang sudah menunggu menjadi responder.
    const payload = { pair_id: p.id, kind, partner: publicPartner(user), started_at: now, end_allowed_at: now + MIN_END_AFTER_MS, initiator: false };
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

  socket.emit("presence", { online: onlineUsers.size, chatting: activeChatCount() });
  socket.emit("anon:state", anonStateFor(uid));
  // gabungkan socket ke room pair aktif (supaya tetap menerima pesan setelah reload)
  const activePair = db.prepare("SELECT id FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active' ORDER BY id DESC LIMIT 1").get(uid, uid);
  if (activePair) socket.join(`pair:${activePair.id}`);

  socket.on("anon:queue", (payload = {}) => {
    const kind = payload?.kind === "call" ? "call" : "anon";
    if (waitingUsers.has(uid)) return;
    const active = db.prepare("SELECT 1 FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active'").get(uid, uid);
    if (active) return;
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

  socket.on("anon:cancel", () => {
    waitingUsers.delete(uid);
    socket.emit("anon:cancelled");
    pushState(uid);
  });

  socket.on("anon:typing", () => {
    const p = db.prepare("SELECT * FROM pairs WHERE (user_a = ? OR user_b = ?) AND status = 'active'").get(uid, uid);
    if (!p) return;
    io.to(`pair:${p.id}`).emit("anon:typing", { pair_id: p.id, user_id: uid });
  });

  socket.on("anon:send", ({ pair_id, body, client_msg_id }) => {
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

  socket.on("friend:send", ({ friend_id, body, image }) => {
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
  });

  socket.on("friend:read", ({ friend_id }) => {
    const fid = Number(friend_id);
    db.prepare(
      `UPDATE friend_messages SET read_at = ? WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?) AND sender_id = ? AND read_at IS NULL`
    ).run(Date.now(), uid, fid, fid, uid, fid);
  });

  /* ---------- WebRTC signaling untuk Match Call (khusus VIP) ---------- */
  socket.on("call:signal", ({ pair_id, data }) => {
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
      }
    }
    emitPresence();
  });
});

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

server.listen(PORT, () => console.log(`NgobrolYuk server running on http://localhost:${PORT}`));

/* ---------- serve client build (production) ---------- */
const CLIENT_DIST = process.env.CLIENT_DIST || path.resolve(__dirname, "..", "..", "client", "dist");
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/socket.io")) return next();
    res.sendFile(path.join(CLIENT_DIST, "index.html"));
  });
}
