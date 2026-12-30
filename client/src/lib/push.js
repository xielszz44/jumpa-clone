import { api } from "./api.js";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function getPushStatus() {
  if (!("serviceWorker" in navigator) || typeof Notification === "undefined") {
    return { supported: false, permission: "denied", subscribed: false, enabled: false };
  }
  const status = await api("/push/status");
  const reg = await navigator.serviceWorker.ready;
  const subscription = await reg.pushManager.getSubscription();
  return {
    supported: true,
    enabled: status.enabled,
    permission: Notification.permission,
    subscribed: !!subscription,
    publicKey: status.public_key || "",
  };
}

export async function enablePush(publicKey) {
  if (!publicKey) throw new Error("Web Push belum aktif di server.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Izin notifikasi belum diberikan. Aktifkan dari pengaturan browser.");
  const reg = await navigator.serviceWorker.ready;
  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  await api("/push/subscribe", { method: "POST", body: { subscription: subscription.toJSON() } });
  return true;
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.ready;
  const subscription = await reg.pushManager.getSubscription();
  if (subscription) {
    await api("/push/unsubscribe", { method: "POST", body: { endpoint: subscription.endpoint } }).catch(() => {});
    await subscription.unsubscribe();
  } else {
    await api("/push/unsubscribe", { method: "POST", body: {} }).catch(() => {});
  }
  return true;
}
