import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Banner, Button, Field, inputCls } from "../components/ui.jsx";

export default function Profile() {
  const { user, setUser } = useAuth();
  const [username, setUsername] = useState(user?.username || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    setSaved(false);
    setError("");
    setBusy(true);
    try {
      const data = await api("/me", { method: "PATCH", body: { username, bio } });
      setUser(data.user);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-8">
      <div className="px-5 pb-2 pt-5">
        <h1 className="text-[22px] font-black tracking-tight">Profil</h1>
      </div>

      <div className="px-5">
        <div className="flex items-center gap-3 rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm">
          <Avatar label={(user?.gender_label || "A")[0]} size={56} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-black">
              {user?.username ? `@${user.username}` : "Belum ada username"}
            </p>
            <p className="truncate text-xs text-neutral-500">{user?.email}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand">
                {user?.gender_label || "Gender belum diisi"}
              </span>
              <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-bold text-neutral-600">
                {user?.age ? `${user.age} tahun` : "Umur belum dihitung"}
              </span>
            </div>
          </div>
        </div>

        <Banner tone="info" icon={<Icon.Lock size={16} />} className="mt-3">
          Lawan bicara di Anon Chat <b>tidak pernah melihat profil ini</b> — mereka hanya melihat gender dan umurmu.
        </Banner>

        <form onSubmit={save} className="mt-5 space-y-4">
          <Field label="Username" hint="Minimal 3 karakter: huruf kecil, angka, garis bawah. Bisa diganti 1 kali tiap 30 hari.">
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              maxLength={20}
              placeholder="min 3, huruf kecil/angka/_"
              className={inputCls}
            />
          </Field>

          <Field label="Bio" hint="Tanpa link atau kontak. Maksimal 256 karakter.">
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={256}
              rows={3}
              placeholder="Ceritakan sedikit tentangmu…"
              className={inputCls}
            />
          </Field>

          {error && (
            <Banner tone="danger" icon={<Icon.X size={16} />}>
              {error}
            </Banner>
          )}
          {saved && (
            <Banner tone="success" icon={<Icon.Check size={16} />}>
              Profil tersimpan
            </Banner>
          )}

          <Button size="lg" disabled={busy} className="w-full">
            {busy ? "Menyimpan…" : "Simpan"}
          </Button>
        </form>

        <Link
          to="/pengaturan"
          className="mt-3 flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5 transition hover:bg-neutral-50"
        >
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-neutral-100 text-neutral-600">
            <Icon.Settings size={19} />
          </span>
          <div className="flex-1">
            <p className="text-sm font-bold">Pengaturan</p>
            <p className="text-xs text-neutral-500">Tanggal lahir & daftar blokir</p>
          </div>
          <Icon.ChevronRight size={18} className="text-neutral-300" />
        </Link>
      </div>
    </div>
  );
}
