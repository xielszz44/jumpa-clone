import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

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
    <form onSubmit={save} className="space-y-4 p-5">
      <h1 className="text-xl font-black">Profil</h1>
      <p className="text-sm text-neutral-600">
        Lawan bicara di Anon Chat <b>tidak pernah melihat profil ini</b> — mereka hanya melihat gender dan umurmu.
      </p>

      <div>
        <label className="mb-1 block text-sm font-medium">Email Google</label>
        <input value={user?.email || ""} disabled className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-neutral-500" />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Username</label>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          maxLength={20}
          placeholder="min 3, huruf kecil/angka/_"
          className="w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-brand"
        />
        <p className="mt-1 text-xs text-neutral-400">Bisa diganti 1 kali tiap 30 hari.</p>
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Gender</label>
        <input value={user?.gender_label || "-"} disabled className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-neutral-500" />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Umur</label>
        <input value={user?.age ? `${user.age} tahun` : "-"} disabled className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-neutral-500" />
        <p className="mt-1 text-xs text-neutral-400">Dihitung dari tanggal lahir {user?.birth_date}.</p>
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Bio</label>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={256}
          rows={3}
          placeholder="Tanpa link atau kontak"
          className="w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-brand"
        />
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}
      {saved && <p className="text-sm text-green-600">Profil tersimpan ✅</p>}

      <button disabled={busy} className="w-full rounded-2xl bg-brand py-4 font-semibold text-white">
        Simpan
      </button>

      <Link to="/pengaturan" className="block rounded-2xl border border-neutral-300 py-4 text-center font-semibold">
        Pengaturan
      </Link>
    </form>
  );
}
