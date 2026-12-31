// Panel admin: autentikasi aman, audit log, paket dinamis, pengaturan pembayaran.
// Diekspor sebagai fungsi registerAdmin({ app, db, ...helpers }).
import crypto from "node:crypto";
import jwt from "jsonwebtoken";

export function registerAdmin(ctx) {
  const {
    app,
    db,
    jwt,
    bcrypt,
    JWT_SECRET,
    PUBLIC_URL,
    getConfig,
    setConfig,
    DEFAULT_CONFIG,
    getPaymentConfig,
    setPaymentConfig,
    borderpayTestKey,
    borderpayStatus,
    creditPayment,
    addCoins,
    userById,
    publicMe,
    calcAge,
    clean,
    onlineUsers,
    waitingUsers,
    isVip,
    push,
    kickBanned,
  } = ctx;

  const ADMIN_JWT_SECRET = crypto.createHash("sha256").update(`${JWT_SECRET}:admin:v2`).digest("hex");

  /* ---------- keamanan: rate limit & lockout ---------- */
  const loginAttempts = new Map(); // key -> { fails, lockedUntil }
  const LOGIN_WINDOW_MS = 10 * 60 * 1000;
  const LOGIN_MAX_FAILS = 8;
  const LOGIN_LOCK_MS = 15 * 60 * 1000;

  function clientIp(req) {
    return (req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
  }
  function loginKey(req) {
    return clientIp(req);
  }

  function getPasswordHash() {
    const h = getConfig("admin_password");
    return h && h.hash ? h : null;
  }

  function adminConfigured() {
    return !!getPasswordHash() || !!(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);
  }

  function verifyAdminPassword(password) {
    const stored = getPasswordHash();
    if (stored) return bcrypt.compareSync(String(password), stored.hash);
    const envPass = process.env.ADMIN_PASSWORD || "";
    if (!envPass) return false;
    const a = crypto.createHash("sha256").update(String(password)).digest();
    const b = crypto.createHash("sha256").update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }

  function adminEmail() {
    const stored = getConfig("admin_password");
    return (stored?.email || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  }

  function logAction(req, action, detail = "") {
    try {
      db.prepare("INSERT INTO admin_audit (admin, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)").run(
        adminEmail() || "admin",
        action,
        String(req?.params?.id || ""),
        String(detail).slice(0, 500),
        Date.now()
      );
    } catch {}
  }

  function adminAuth(req, res, next) {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: "no token" });
    try {
      const p = jwt.verify(token, ADMIN_JWT_SECRET);
      if (!p.admin || p.pwv !== passwordVersion()) throw new Error("revoked");
      req.admin = p;
      next();
    } catch {
      return res.status(401).json({ error: "invalid token" });
    }
  }

  // Versi password: perubahan password otomatis membatalkan semua token admin lama.
  function passwordVersion() {
    const v = getConfig("admin_password");
    return v?.version || 0;
  }

  function signAdmin() {
    return jwt.sign({ admin: true, pwv: passwordVersion() }, ADMIN_JWT_SECRET, { expiresIn: "8h" });
  }

  /* ---------- public endpoints ---------- */
  app.get("/api/admin/status", (_req, res) => {
    const attempts = loginAttempts.get("global") || {};
    res.json({ configured: adminConfigured(), locked: (attempts.lockedUntil || 0) > Date.now() });
  });

  app.post("/api/admin/login", (req, res) => {
    if (!adminConfigured()) {
      return res.status(503).json({ error: "Panel admin belum dikonfigurasi. Set ADMIN_EMAIL dan ADMIN_PASSWORD di environment server." });
    }
    const key = loginKey(req);
    const now = Date.now();
    const rec = loginAttempts.get(key) || { fails: 0, first: now, lockedUntil: 0 };
    if (rec.lockedUntil > now) {
      const mins = Math.ceil((rec.lockedUntil - now) / 60000);
      return res.status(429).json({ error: `Terlalu banyak percobaan. Coba lagi dalam ${mins} menit.`, locked: true });
    }
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const okEmail = email === adminEmail();
    const okPass = verifyAdminPassword(password);
    if (!okEmail || !okPass) {
      rec.fails += 1;
      if (now - rec.first > LOGIN_WINDOW_MS) { rec.fails = 1; rec.first = now; }
      if (rec.fails >= LOGIN_MAX_FAILS) rec.lockedUntil = now + LOGIN_LOCK_MS;
      loginAttempts.set(key, rec);
      db.prepare("INSERT INTO admin_log (email, action, detail, ip, created_at) VALUES (?, 'login_failed', ?, ?, ?)").run(
        email, `percobaan ke-${rec.fails}`, clientIp(req), now
      );
      return res.status(401).json({ error: "Email atau password admin salah." });
    }
    loginAttempts.delete(key);
    db.prepare("INSERT INTO admin_log (email, action, detail, ip, created_at) VALUES (?, 'login_ok', '', ?, ?)").run(adminEmail(), clientIp(req), now);
    res.json({ ok: true, token: signAdmin(), email: adminEmail() });
  });

  app.post("/api/admin/logout", adminAuth, (req, res) => {
    logAction(req, "logout");
    res.json({ ok: true });
  });

  /* ---------- notifikasi push owner/admin (perangkat panel admin, user_id = 0) ---------- */
  app.get("/api/admin/push/status", adminAuth, (_req, res) => {
    res.json({
      enabled: !!push?.enabled,
      public_key: push?.publicKey || "",
      subscribed: push ? push.countFor(0) > 0 : false,
    });
  });

  app.post("/api/admin/push/subscribe", adminAuth, (req, res) => {
    if (!push?.enabled) return res.status(503).json({ error: "Web Push belum dikonfigurasi di server." });
    const ok = push.subscribe(0, req.body?.subscription);
    if (!ok) return res.status(400).json({ error: "Subscription push tidak valid." });
    logAction(req, "push_subscribe", "perangkat owner");
    res.status(201).json({ ok: true });
  });

  app.post("/api/admin/push/unsubscribe", adminAuth, (req, res) => {
    push?.unsubscribe(0, req.body?.endpoint);
    res.json({ ok: true });
  });

  function notifyBuyer(userId, title, body, url = "/vip") {
    push?.sendToUser(userId, { type: "payment_user", title, body, url, tag: `ngobrolyuk-buyer-${Date.now()}` }).catch(() => {});
  }

  /* ---------- dashboard ---------- */
  app.get("/api/admin/dashboard", adminAuth, (_req, res) => {
    const now = Date.now();
    const day = 24 * 3600 * 1000;
    const one = (sql, ...args) => db.prepare(sql).get(...args);
    const count = (sql, ...args) => one(sql, ...args).c || 0;
    const pay = getPaymentConfig();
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
        revenue_paid_today: one("SELECT COALESCE(SUM(amount), 0) c FROM payments WHERE status = 'paid' AND paid_at > ?", now - day).c || 0,
        payments_pending: count("SELECT COUNT(*) c FROM payments WHERE status = 'pending'"),
      },
      reports: {
        total: count("SELECT COUNT(*) c FROM reports"),
        today: count("SELECT COUNT(*) c FROM reports WHERE created_at > ?", now - day),
      },
      payment: {
        active_gateway: pay.gateway,
        manual_enabled: !!pay.manual_enabled,
        borderpay_configured: !!pay.api_key,
        mode: pay.mode,
      },
    });
  });

  /* ---------- pengguna ---------- */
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
        online: onlineUsers.has(u.id),
        created_at: u.created_at,
      })),
    });
  });

  app.patch("/api/admin/users/:id", adminAuth, (req, res) => {
    const id = Number(req.params.id);
    const u = userById(id);
    if (!u) return res.status(404).json({ error: "Pengguna tidak ditemukan." });
    const { coins_delta, coins_set, vip_days, vip_clear, ban_days, ban_clear, ban_reason } = req.body || {};
    // validasi ban dulu, supaya permintaan yang salah tidak mengubah apa pun
    const banDays = Number(ban_days);
    const banReason = clean(ban_reason || "").slice(0, 200);
    if (ban_days !== undefined) {
      if (!Number.isInteger(banDays) || banDays < 1 || banDays > 36500) {
        return res.status(400).json({ error: "Lama ban harus 1 sampai 36500 hari." });
      }
      if (!banReason) return res.status(400).json({ error: "Alasan ban wajib diisi." });
      if (u.is_admin) return res.status(403).json({ error: "Akun admin tidak bisa diban." });
    }
    const changed = [];
    if (coins_set !== undefined) {
      const v = Math.max(0, Math.floor(Number(coins_set) || 0));
      db.prepare("UPDATE users SET coins = ? WHERE id = ?").run(v, id);
      changed.push(`koin=${v}`);
    }
    if (coins_delta !== undefined) {
      const d = Math.floor(Number(coins_delta) || 0);
      if (d) { addCoins(id, d, "admin", "Penyesuaian oleh admin"); changed.push(`koin ${d > 0 ? "+" : ""}${d}`); }
    }
    if (vip_days !== undefined) {
      const days = Math.max(0, Number(vip_days) || 0);
      if (days === 0) db.prepare("UPDATE users SET vip_until = 0 WHERE id = ?").run(id);
      else {
        const base = Math.max(u.vip_until || 0, Date.now());
        db.prepare("UPDATE users SET vip_until = ? WHERE id = ?").run(base + days * 24 * 3600 * 1000, id);
      }
      changed.push(`VIP ${days} hari`);
    }
    if (vip_clear) { db.prepare("UPDATE users SET vip_until = 0 WHERE id = ?").run(id); changed.push("cabut VIP"); }
    if (ban_clear) { db.prepare("UPDATE users SET banned_until = 0, ban_reason = '' WHERE id = ?").run(id); changed.push("buka ban"); }
    if (ban_days !== undefined) {
      db.prepare("UPDATE users SET banned_until = ?, ban_reason = ? WHERE id = ?").run(Date.now() + banDays * 24 * 3600 * 1000, banReason, id);
      kickBanned(id);
      changed.push(`ban ${banDays} hari: ${banReason}`);
    }
    logAction(req, "user_update", `#${id}: ${changed.join(", ")}`);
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
    if (u.is_admin) return res.status(403).json({ error: "Akun admin tidak bisa dihapus." });
    try {
      db.exec("BEGIN");
      // friend_requests punya FK ke pairs → wajib dihapus sebelum pairs/users
      db.prepare("DELETE FROM friend_requests WHERE from_id = ? OR to_id = ?").run(id, id);
      db.prepare("DELETE FROM friend_requests WHERE pair_id IN (SELECT id FROM pairs WHERE user_a = ? OR user_b = ?)").run(id, id);
      db.prepare("DELETE FROM messages WHERE pair_id IN (SELECT id FROM pairs WHERE user_a = ? OR user_b = ?)").run(id, id);
      db.prepare("DELETE FROM messages WHERE sender_id = ?").run(id);
      db.prepare("DELETE FROM pairs WHERE user_a = ? OR user_b = ?").run(id, id);
      db.prepare("DELETE FROM friends WHERE user_id = ? OR friend_id = ?").run(id, id);
      db.prepare("DELETE FROM friend_messages WHERE user_a = ? OR user_b = ? OR sender_id = ?").run(id, id, id);
      db.prepare("DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?").run(id, id);
      db.prepare("DELETE FROM reports WHERE reporter_id = ? OR reported_id = ?").run(id, id);
      db.prepare("DELETE FROM coin_transactions WHERE user_id = ?").run(id);
      db.prepare("DELETE FROM payments WHERE user_id = ?").run(id);
      db.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").run(id);
      db.prepare("DELETE FROM users WHERE id = ?").run(id);
      db.exec("COMMIT");
    } catch (e) {
      try { db.exec("ROLLBACK"); } catch {}
      return res.status(500).json({ error: `Gagal menghapus pengguna: ${e.message}` });
    }
    onlineUsers.delete(id);
    waitingUsers.delete(id);
    logAction(req, "user_delete", `#${id} (${u.email || u.username || "-"})`);
    res.json({ ok: true });
  });

  /* ---------- laporan ---------- */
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
    logAction(req, "report_dismiss", `#${req.params.id}`);
    res.json({ ok: true });
  });

  /* ---------- transaksi & pembayaran ---------- */
  app.get("/api/admin/payments", adminAuth, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT p.*, u.email AS user_email, u.username AS user_username
         FROM payments p LEFT JOIN users u ON u.id = p.user_id
         ORDER BY p.id DESC LIMIT 200`
      )
      .all();
    res.json({
      payments: rows.map((p) => ({
        id: p.id,
        reference_id: p.reference_id,
        user: { id: p.user_id, email: p.user_email, username: p.user_username },
        kind: p.kind,
        pack_id: p.pack_id,
        coins: p.coins,
        amount: p.amount,
        status: p.status,
        method: p.method,
        pay_url: p.pay_url,
        proof_url: p.proof_url || "",
        proof_note: p.proof_note || "",
        proof_uploaded_at: p.proof_uploaded_at || 0,
        reject_reason: p.reject_reason || "",
        paid_at: p.paid_at,
        created_at: p.created_at,
      })),
    });
  });

  // Konfirmasi manual: tandai lunas dan kreditkan koin (idempoten).
  app.post("/api/admin/payments/:id/confirm", adminAuth, (req, res) => {
    const row = db.prepare("SELECT * FROM payments WHERE id = ?").get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: "Pembayaran tidak ditemukan." });
    const fresh = creditPayment(row, "admin");
    if (fresh) {
      notifyBuyer(row.user_id, "Pembayaran dikonfirmasi", `${row.coins} koin sudah masuk ke akunmu. Terima kasih!`, "/vip");
    }
    logAction(req, "payment_confirm", `${row.reference_id} ${fresh ? "dikreditkan" : "sudah lunas"}`);
    res.json({ ok: true, credited: fresh, payment: { id: row.id, status: "paid" } });
  });

  app.post("/api/admin/payments/:id/cancel", adminAuth, (req, res) => {
    const row = db.prepare("SELECT * FROM payments WHERE id = ?").get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: "Pembayaran tidak ditemukan." });
    if (row.status === "paid") return res.status(409).json({ error: "Pembayaran sudah lunas." });
    db.prepare("UPDATE payments SET status = 'expired' WHERE id = ?").run(row.id);
    notifyBuyer(row.user_id, "Pembayaran dibatalkan", `Transaksi ${row.reference_id} dibatalkan admin. Buat pembayaran baru bila mau top-up lagi.`, "/vip");
    logAction(req, "payment_cancel", row.reference_id);
    res.json({ ok: true });
  });

  // Tolak bukti transfer: pengguna bisa unggah ulang.
  app.post("/api/admin/payments/:id/reject", adminAuth, (req, res) => {
    const row = db.prepare("SELECT * FROM payments WHERE id = ?").get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: "Pembayaran tidak ditemukan." });
    if (row.status === "paid") return res.status(409).json({ error: "Pembayaran sudah lunas." });
    const reason = clean(req.body?.reason || "Bukti transfer tidak valid.").slice(0, 200);
    db.prepare("UPDATE payments SET proof_url = '', proof_uploaded_at = 0, reject_reason = ? WHERE id = ?").run(reason, row.id);
    notifyBuyer(row.user_id, "Bukti transfer ditolak", reason, `/bayar/${encodeURIComponent(row.reference_id)}`);
    logAction(req, "payment_proof_reject", `${row.reference_id}: ${reason}`);
    res.json({ ok: true });
  });

  /* ---------- log & audit ---------- */
  app.get("/api/admin/logs", adminAuth, (req, res) => {
    const logins = db.prepare("SELECT * FROM admin_log ORDER BY id DESC LIMIT 60").all();
    const audit = db.prepare("SELECT * FROM admin_audit ORDER BY id DESC LIMIT 100").all();
    res.json({ logins, audit });
  });

  /* ---------- konfigurasi aplikasi ---------- */
  app.get("/api/admin/config", adminAuth, (_req, res) => {
    res.json({
      vip_plans: getConfig("vip_plans") || DEFAULT_CONFIG.vip_plans,
      coin_packs: getConfig("coin_packs") || DEFAULT_CONFIG.coin_packs,
      checkin_reward: getConfig("checkin_reward") || DEFAULT_CONFIG.checkin_reward,
      features: getConfig("features") || DEFAULT_CONFIG.features,
      app: getConfig("app") || DEFAULT_CONFIG.app,
      payment: publicPaymentView(),
      defaults: DEFAULT_CONFIG,
    });
  });

  function publicPaymentView() {
    const p = getPaymentConfig();
    const key = p.api_key || "";
    return {
      gateway: p.gateway,
      mode: p.mode,
      manual_enabled: !!p.manual_enabled,
      methods: p.methods,
      borderpay_key_set: !!key,
      borderpay_key_hint: key ? `${key.slice(0, 6)}…${key.slice(-4)}` : "",
      borderpay_key_is_test: key.startsWith("bp_test_"),
      webhook_token_set: !!p.webhook_token,
      webhook_url: `${PUBLIC_URL}/api/payments/webhook/borderpay`,
      manual_note: p.manual_note || "",
      manual_dana: p.manual_dana || "",
      manual_merchant: p.manual_merchant || "",
      manual_qris_image: p.manual_qris_image || "",
    };
  }

  app.put("/api/admin/config", adminAuth, (req, res) => {
    const b = req.body || {};
    const errors = [];

    /* paket VIP: bisa ditambah / dihapus / diubah */
    if (b.vip_plans !== undefined) {
      if (!b.vip_plans || typeof b.vip_plans !== "object") errors.push("Format paket VIP tidak valid.");
      else {
        const plans = {};
        for (const [id, p] of Object.entries(b.vip_plans)) {
          const sid = String(id).trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
          if (!sid) continue;
          plans[sid] = {
            id: sid,
            label: clean(p.label || sid).slice(0, 30),
            days: Math.max(1, Math.min(365, Number(p.days) || 1)),
            price: Math.max(0, Math.floor(Number(p.price) || 0)),
            price_idr: p.price_idr ? Math.max(1000, Math.floor(Number(p.price_idr) || 0)) : undefined,
          };
        }
        setConfig("vip_plans", plans);
        logAction(req, "config_vip_plans", `${Object.keys(plans).length} paket`);
      }
    }

    /* paket koin: bisa ditambah / dihapus / diubah */
    if (b.coin_packs !== undefined) {
      if (!Array.isArray(b.coin_packs)) errors.push("Format paket koin tidak valid.");
      else {
        const packs = [];
        const seen = new Set();
        for (const p of b.coin_packs) {
          if (!p) continue;
          let id = String(p.id || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
          if (!id || seen.has(id)) id = `pack-${Date.now().toString(36)}-${packs.length}`;
          seen.add(id);
          packs.push({
            id,
            label: clean(p.label || "").slice(0, 30),
            coins: Math.max(1, Math.floor(Number(p.coins) || 1)),
            price_idr: Math.max(1000, Math.floor(Number(p.price_idr) || 0)),
          });
        }
        setConfig("coin_packs", packs);
        logAction(req, "config_coin_packs", `${packs.length} paket`);
      }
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

    if (errors.length) return res.status(400).json({ error: errors.join(" ") });
    res.json({ ok: true });
  });

  /* ---------- konfigurasi pembayaran ---------- */
  app.put("/api/admin/payment", adminAuth, async (req, res) => {
    const b = req.body || {};
    const cur = getPaymentConfig();
    const next = { ...cur };
    const errors = [];

    if (b.gateway !== undefined) {
      if (!["borderpay", "manual"].includes(b.gateway)) errors.push("Gateway tidak dikenal.");
      else next.gateway = b.gateway;
    }
    if (b.mode !== undefined) {
      if (!["auto", "manual"].includes(b.mode)) errors.push("Mode harus auto atau manual.");
      else next.mode = b.mode;
    }
    if (b.manual_enabled !== undefined) next.manual_enabled = !!b.manual_enabled;
    if (b.manual_note !== undefined) next.manual_note = clean(b.manual_note).slice(0, 300);
    if (b.manual_dana !== undefined) next.manual_dana = clean(b.manual_dana).slice(0, 60);
    if (b.manual_merchant !== undefined) next.manual_merchant = clean(b.manual_merchant).slice(0, 80);
    if (typeof b.manual_qris_image === "string") {
      if (b.manual_qris_image === "") next.manual_qris_image = "";
      else {
        const saved = ctx.saveDataUrl(b.manual_qris_image);
        if (saved.error) errors.push("Gambar QRIS: " + saved.error);
        else next.manual_qris_image = saved.url;
      }
    }
    if (b.manual_qris_clear) next.manual_qris_image = "";
    if (b.methods && typeof b.methods === "object") {
      next.methods = {
        qris: b.methods.qris !== undefined ? !!b.methods.qris : cur.methods.qris,
        va: b.methods.va !== undefined ? !!b.methods.va : cur.methods.va,
      };
      if (!next.methods.qris && !next.methods.va) errors.push("Minimal satu metode pembayaran harus aktif.");
    }
    if (typeof b.api_key === "string" && b.api_key.trim()) {
      const k = b.api_key.trim();
      if (!/^bp_(live|test)_[A-Za-z0-9_-]{8,}$/.test(k)) errors.push("API key BorderPay harus diawali bp_live_ atau bp_test_.");
      else next.api_key = k;
    }
    if (b.api_key_clear) next.api_key = "";
    if (typeof b.webhook_token === "string" && b.webhook_token.trim()) {
      const t = b.webhook_token.trim();
      if (!/^bpt_[A-Za-z0-9_-]{6,}$/.test(t)) errors.push("Token webhook BorderPay harus diawali bpt_.");
      else next.webhook_token = t;
    }
    if (b.webhook_token_clear) next.webhook_token = "";

    if (errors.length) return res.status(400).json({ error: errors.join(" ") });

    // Uji API key sebelum disimpan (jika diminta / key berubah)
    if (b.test_key || (next.api_key && next.api_key !== cur.api_key)) {
      if (next.api_key) {
        try {
          const r = await borderpayTestKey(next.api_key);
          if (!r.ok) return res.status(400).json({ error: "API key BorderPay ditolak: " + (r.error || "tidak valid") });
        } catch (e) {
          if (b.test_key) return res.status(502).json({ error: "Tidak bisa menghubungi BorderPay: " + e.message });
        }
      }
    }

    setPaymentConfig(next);
    logAction(req, "payment_config", `gateway=${next.gateway} mode=${next.mode} manual=${!!next.manual_enabled}`);
    res.json({ ok: true, payment: publicPaymentView() });
  });

  app.post("/api/admin/payment/test", adminAuth, async (req, res) => {
    const key = String(req.body?.api_key || getPaymentConfig().api_key || "").trim();
    if (!key) return res.status(400).json({ error: "API key belum diisi." });
    try {
      const r = await borderpayTestKey(key);
      if (!r.ok) return res.status(400).json({ error: "API key ditolak: " + (r.error || "tidak valid") });
      res.json({ ok: true, message: `API key valid (mode ${key.startsWith("bp_test_") ? "test/sandbox" : "live"}).` });
    } catch (e) {
      res.status(502).json({ error: "Gagal menghubungi BorderPay: " + e.message });
    }
  });

  /* ---------- ganti password admin ---------- */
  app.post("/api/admin/password", adminAuth, (req, res) => {
    const { current_password, new_password } = req.body || {};
    if (!verifyAdminPassword(current_password || "")) {
      return res.status(401).json({ error: "Password saat ini salah." });
    }
    if (!new_password || String(new_password).length < 10) {
      return res.status(400).json({ error: "Password baru minimal 10 karakter." });
    }
    if (!/[A-Za-z]/.test(new_password) || !/[0-9]/.test(new_password)) {
      return res.status(400).json({ error: "Password baru harus mengandung huruf dan angka." });
    }
    const hash = bcrypt.hashSync(String(new_password), 12);
    const version = passwordVersion() + 1;
    setConfig("admin_password", { email: adminEmail(), hash, version });
    logAction(req, "password_change", "password admin diganti");
    res.json({ ok: true, message: "Password admin diganti. Semua sesi admin lain otomatis keluar." });
  });

  /* ---------- kupon diskon ---------- */
  app.get("/api/admin/coupons", adminAuth, (_req, res) => {
    const rows = db.prepare("SELECT * FROM coupons ORDER BY id DESC LIMIT 200").all();
    res.json({ coupons: rows });
  });

  app.post("/api/admin/coupons", adminAuth, (req, res) => {
    const b = req.body || {};
    const code = clean(b.code || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
    if (!code) return res.status(400).json({ error: "Kode kupon wajib diisi (huruf/angka)." });
    if (db.prepare("SELECT 1 FROM coupons WHERE code = ?").get(code)) return res.status(409).json({ error: "Kode kupon sudah ada." });
    const kind = b.kind === "fixed" ? "fixed" : "percent";
    const value = Math.max(1, Math.floor(Number(b.value) || 0));
    if (kind === "percent" && value > 90) return res.status(400).json({ error: "Diskon persen maksimal 90%." });
    const maxUses = Math.max(0, Math.floor(Number(b.max_uses) || 0));
    const minAmount = Math.max(0, Math.floor(Number(b.min_amount) || 0));
    const expiresAt = b.expires_at ? Number(b.expires_at) : null;
    const info = db.prepare(
      "INSERT INTO coupons (code, kind, value, max_uses, used_count, min_amount, expires_at, active, created_at) VALUES (?, ?, ?, ?, 0, ?, ?, 1, ?)"
    ).run(code, kind, value, maxUses, minAmount, expiresAt, Date.now());
    logAction(req, "coupon_create", `${code} ${kind} ${value}`);
    res.status(201).json({ ok: true, coupon: db.prepare("SELECT * FROM coupons WHERE id = ?").get(info.lastInsertRowid) });
  });

  app.patch("/api/admin/coupons/:id", adminAuth, (req, res) => {
    const row = db.prepare("SELECT * FROM coupons WHERE id = ?").get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: "Kupon tidak ditemukan." });
    if (req.body?.active !== undefined) {
      db.prepare("UPDATE coupons SET active = ? WHERE id = ?").run(req.body.active ? 1 : 0, row.id);
    }
    logAction(req, "coupon_toggle", `${row.code} active=${req.body?.active ? 1 : 0}`);
    res.json({ ok: true });
  });

  app.delete("/api/admin/coupons/:id", adminAuth, (req, res) => {
    db.prepare("DELETE FROM coupons WHERE id = ?").run(Number(req.params.id));
    res.json({ ok: true });
  });

  /* ---------- error klien ---------- */
  app.get("/api/admin/client-errors", adminAuth, (_req, res) => {
    const rows = db.prepare("SELECT * FROM client_errors ORDER BY id DESC LIMIT 100").all();
    res.json({ errors: rows });
  });
  app.delete("/api/admin/client-errors", adminAuth, (_req, res) => {
    db.prepare("DELETE FROM client_errors").run();
    res.json({ ok: true });
  });

  /* ---------- backup database ---------- */
  app.get("/api/admin/backups", adminAuth, (_req, res) => {
    res.json({ backups: db.prepare("SELECT * FROM scheduled_backups ORDER BY id DESC LIMIT 30").all() });
  });

  app.post("/api/admin/backup", adminAuth, (req, res) => {
    const result = ctx.createBackup ? ctx.createBackup("manual") : null;
    if (!result) return res.status(500).json({ error: "Backup tidak tersedia." });
    logAction(req, "backup", result.filename);
    res.json({ ok: true, backup: result });
  });

  return { adminAuth, adminConfigured };
}
