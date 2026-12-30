import * as webpush from "web-push";

/* Web Push untuk notifikasi panggilan teman saat aplikasi ditutup.
   Aktif bila VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY disetel di environment. */
export function createPush({ db }) {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:admin@ngobrolyuk.app").trim();
  const enabled = !!(publicKey && privateKey);
  if (enabled) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
    } catch (e) {
      console.error("VAPID tidak valid:", e.message);
    }
  }

  function subscribe(userId, sub) {
    const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : "";
    const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh : "";
    const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth : "";
    if (!endpoint.startsWith("https://") || !p256dh || !auth) return false;
    db.prepare(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`
    ).run(userId, endpoint, p256dh, auth, Date.now());
    return true;
  }

  function unsubscribe(userId, endpoint) {
    if (endpoint) {
      db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").run(userId, endpoint);
    } else {
      db.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").run(userId);
    }
  }

  function countFor(userId) {
    return db.prepare("SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?").get(userId).c;
  }

  async function sendRows(rows, payload, ttl) {
    let sent = 0;
    for (const r of rows) {
      try {
        await webpush.sendNotification(
          { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          JSON.stringify(payload),
          { TTL: ttl, urgency: "high" }
        );
        sent += 1;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) unsubscribe(r.user_id, r.endpoint);
        else console.error("Web Push gagal:", e.statusCode || e.message);
      }
    }
    return sent;
  }

  async function sendToUser(userId, payload, { ttl = 60 } = {}) {
    if (!enabled) return 0;
    const rows = db.prepare("SELECT * FROM push_subscriptions WHERE user_id = ?").all(userId);
    return sendRows(rows, payload, ttl);
  }

  /* Notifikasi ke owner/admin: perangkat yang berlangganan dari panel admin
     (user_id = 0) ditambah akun pengguna berflag is_admin. */
  async function sendToAdmins(payload, { ttl = 3600 } = {}) {
    if (!enabled) return 0;
    const rows = db
      .prepare(
        `SELECT ps.* FROM push_subscriptions ps
         LEFT JOIN users u ON u.id = ps.user_id
         WHERE ps.user_id = 0 OR COALESCE(u.is_admin, 0) = 1`
      )
      .all();
    return sendRows(rows, payload, ttl);
  }

  return { enabled, publicKey, subscribe, unsubscribe, countFor, sendToUser, sendToAdmins };
}
