import { api } from "./api.js";

/* Ambil koordinat GPS perangkat (butuh HTTPS + izin browser). */
export function getCurrentPosition(timeout = 10000) {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Browser tidak mendukung lokasi."));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      (err) => {
        const msg =
          err.code === 1
            ? "Izin lokasi ditolak. Aktifkan izin lokasi dari pengaturan browser."
            : err.code === 3
              ? "Lokasi terlalu lama dicari. Coba lagi."
              : "Lokasi tidak tersedia.";
        reject(new Error(msg));
      },
      { enableHighAccuracy: false, timeout, maximumAge: 5 * 60 * 1000 }
    );
  });
}

export async function shareLocation(city = "") {
  const pos = await getCurrentPosition();
  const d = await api("/me/location", { method: "PUT", body: { ...pos, city } });
  return d.user;
}

export function fmtDistance(km) {
  if (km == null) return "-";
  if (km < 1) return "< 1 km";
  if (km < 10) return `${Number(km).toFixed(1).replace(/\.0$/, "")} km`;
  return `${Math.round(km)} km`;
}

export async function removeLocation() {
  const d = await api("/me/location", { method: "DELETE" });
  return d.user;
}
