/* NgobrolYuk service worker — notifikasi panggilan teman saat aplikasi ditutup */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    return;
  }
  if (data.type !== "friend_call") return;

  const title = data.title || `Panggilan dari ${data.name || "Teman"}`;
  const options = {
    body: data.body || "Ketuk untuk menerima atau menolak panggilan suara",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: "ngobrolyuk-friend-call",
    renotify: true,
    requireInteraction: true,
    vibrate: [250, 180, 250, 180, 250],
    data: { url: data.url || "/teman" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/teman";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if (c.url.startsWith(self.location.origin)) {
          c.focus();
          if ("navigate" in c) c.navigate(url).catch(() => {});
          return;
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
