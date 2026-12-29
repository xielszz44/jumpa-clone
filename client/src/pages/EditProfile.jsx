import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import PhotoPicker from "../components/PhotoPicker.jsx";
import { Banner, Button, Field, inputCls } from "../components/ui.jsx";

const fmtDate = (s) =>
  s ? new Date(`${s}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "-";

function Locked({ label, value }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold text-neutral-700">{label}</p>
      <div className="flex items-center gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-500">
        <Icon.Lock size={15} />
        <span>{value}</span>
      </div>
      <p className="mt-1.5 text-xs text-neutral-400">Belum bisa diubah</p>
    </div>
  );
}

export default function EditProfile() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(user?.display_name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const changed =
    displayName.trim() !== (user?.display_name || "") ||
    username !== (user?.username || "") ||
    bio.trim() !== (user?.bio || "");

  async function save(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const d = await api("/me", { method: "PATCH", body: { display_name: displayName.trim(), username, bio: bio.trim() } });
      setUser(d.user);
      navigate("/profil");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex h-full flex-col">
      <header className="flex items-center gap-2 border-b border-neutral-100 px-3 py-3">
        <button
          type="button"
          onClick={() => navigate("/profil")}
          className="grid h-10 w-10 place-items-center rounded-xl text-neutral-500 transition hover:bg-neutral-100"
          aria-label="Kembali"
        >
          <Icon.ArrowLeft size={20} />
        </button>
        <h1 className="text-[17px] font-bold tracking-tight">Edit profil</h1>
      </header>

      <div className="chat-scroll flex-1 overflow-y-auto px-5 py-5">
        <div className="flex justify-center pb-2">
          <PhotoPicker size={88} />
        </div>
        <p className="mb-4 text-center text-xs text-neutral-400">Ketuk ikon kamera untuk mengganti foto</p>

        <div className="space-y-4">
          <Field label="Nama tampilan" hint="1 sampai 40 karakter">
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} className={inputCls} placeholder="Nama kamu" />
          </Field>
          <Field label="Username" hint="Huruf kecil, angka, garis bawah. Bisa diganti 1 kali tiap 30 hari.">
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-neutral-400">@</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                maxLength={20}
                className={`${inputCls} pl-8`}
                placeholder="username"
              />
            </div>
          </Field>
          <Locked label="Gender" value={user?.gender_label || "-"} />
          <Locked label="Tanggal lahir" value={fmtDate(user?.birth_date)} />
          <Field label="Bio" hint={`${bio.length}/256 · tanpa link atau kontak`}>
            <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={256} rows={3} className={inputCls} placeholder="Ceritakan sedikit tentangmu…" />
          </Field>

          {error && (
            <Banner tone="danger" icon={<Icon.X size={16} />}>
              {error}
            </Banner>
          )}
        </div>
      </div>

      <div className="safe-bottom border-t border-neutral-100 bg-white px-4 pt-3">
        <Button type="submit" size="lg" disabled={busy || !changed} className="w-full">
          {busy ? "Menyimpan…" : "Simpan"}
        </Button>
      </div>
    </form>
  );
}
