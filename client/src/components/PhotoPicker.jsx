import { useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { fileToDataUrl } from "../lib/image.js";
import { Icon } from "./Icons.jsx";
import { Banner, Sheet, Spinner } from "./ui.jsx";

// Tombol edit di pojok avatar: pilih sumber foto (kamera / galeri) lalu unggah.
export default function PhotoPicker({ size = 96, editable = true }) {
  const { user, setUser } = useAuth();
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const galleryRef = useRef(null);
  const cameraRef = useRef(null);

  const initials = (user?.display_name || user?.username || user?.gender_label || user?.email || "A")[0].toUpperCase();
  const src = user?.photo || null;
  const shownSrc = preview || src;

  async function upload(file) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const image = await fileToDataUrl(file, { maxDim: 800, quality: 0.85 });
      setPreview(image);
      const d = await api("/me/photo", { method: "PUT", body: { image } });
      setUser(d.user);
      setPreview(null);
      setSheet(false);
    } catch (err) {
      setPreview(null);
      setError(err.message || "Gagal mengunggah foto.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const d = await api("/me/photo", { method: "DELETE" });
      setUser(d.user);
      setSheet(false);
    } catch (err) {
      setError(err.message || "Gagal menghapus foto.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <span className="relative inline-block" style={{ width: size, height: size }}>
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/90 backdrop-blur z-10">
            <Spinner className="h-5 w-5" />
          </span>
        )}
        <span
          className="grid h-full w-full place-items-center overflow-hidden rounded-full bg-gradient-to-br from-brand-400 to-brand-600 font-black text-white"
          style={{ fontSize: Math.round(size * 0.38) }}
        >
          {shownSrc ? <img src={shownSrc} alt="Foto profil" className="h-full w-full object-cover" /> : initials}
        </span>
        {editable && (
          <button
            type="button"
            onClick={() => { setError(""); setSheet(true); }}
            className="absolute -bottom-0.5 -right-0.5 grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-ink text-white shadow-soft transition hover:bg-neutral-700 active:scale-95"
            aria-label="Ubah foto profil"
          >
            <Icon.Camera size={16} />
          </button>
        )}
      </span>

      {sheet && (
        <Sheet title="Foto profil" subtitle="Pilih dari kamera atau galeri" onClose={() => !busy && setSheet(false)}>
          {error && (
            <Banner tone="danger" icon={<Icon.X size={16} />} className="mb-3">
              {error}
            </Banner>
          )}
          <div className="grid gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => cameraRef.current?.click()}
              className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition hover:bg-neutral-50 disabled:opacity-50"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand">
                <Icon.Camera size={20} />
              </span>
              <div className="flex-1">
                <p className="text-sm font-bold">Ambil dari kamera</p>
                <p className="text-xs text-neutral-500">Foto langsung dengan kamera</p>
              </div>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => galleryRef.current?.click()}
              className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition hover:bg-neutral-50 disabled:opacity-50"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand">
                <Icon.Image size={20} />
              </span>
              <div className="flex-1">
                <p className="text-sm font-bold">Pilih dari galeri</p>
                <p className="text-xs text-neutral-500">JPG, PNG, WEBP, GIF · maks 4 MB</p>
              </div>
            </button>
            {src && (
              <button
                type="button"
                disabled={busy}
                onClick={remove}
                className="flex items-center gap-3 rounded-2xl border border-red-100 bg-red-50 p-3.5 text-left text-red-600 transition hover:bg-red-100 disabled:opacity-50"
              >
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-red-500">
                  <Icon.Trash size={20} />
                </span>
                <p className="text-sm font-bold">Hapus foto</p>
              </button>
            )}
          </div>
          {busy && (
            <p className="mt-3 flex items-center justify-center gap-2 text-xs text-neutral-500">
              <Spinner className="h-4 w-4" /> Mengunggah foto…
            </p>
          )}
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }}
          />
          <input
            ref={galleryRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }}
          />
        </Sheet>
      )}
    </>
  );
}
