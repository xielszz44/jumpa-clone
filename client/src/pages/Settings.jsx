import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

export default function Settings() {
  const { user, setUser } = useAuth();
  const [blocks, setBlocks] = useState([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const now = new Date();
  const init = user?.birth_date?.split("-").map(Number) || [2000, 1, 1];
  const [day, setDay] = useState(init[2] || 1);
  const [month, setMonth] = useState(init[1] || 1);
  const [year, setYear] = useState(init[0] || 2000);

  useEffect(() => {
    api("/blocks").then((d) => setBlocks(d.blocks)).catch(() => {});
  }, []);

  const years = useMemo(() => Array.from({ length: 100 }, (_, i) => now.getFullYear() - i), [now]);
  const days = useMemo(() => Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1), [year, month]);

  async function saveBirthDate() {
    setError("");
    setSaved(false);
    const birth_date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    try {
      const data = await api("/onboarding", { method: "POST", body: { birth_date, gender: user.gender } });
      setUser(data.user);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    }
  }

  async function unblock(id) {
    await api(`/blocks/${id}`, { method: "DELETE" });
    setBlocks((b) => b.filter((x) => x.user_id !== id));
  }

  return (
    <div className="space-y-6 p-5">
      <div className="flex items-center gap-2">
        <Link to="/profil" className="text-sm text-neutral-500">←</Link>
        <h1 className="text-xl font-black">Pengaturan</h1>
      </div>

      <section>
        <h2 className="font-semibold">Tanggal lahir</h2>
        <p className="text-xs text-neutral-500">Gratis diubah 1 kali. Umur dihitung otomatis dari tanggal ini.</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <select value={day} onChange={(e) => setDay(Number(e.target.value))} className="rounded-xl border border-neutral-300 px-2 py-2 text-sm">
            {days.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded-xl border border-neutral-300 px-2 py-2 text-sm">
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-xl border border-neutral-300 px-2 py-2 text-sm">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        {saved && <p className="mt-2 text-sm text-green-600">Tersimpan ✅</p>}
        <button onClick={saveBirthDate} className="mt-3 w-full rounded-xl bg-brand py-3 text-sm font-semibold text-white">Simpan tanggal lahir</button>
      </section>

      <section>
        <h2 className="font-semibold">Daftar blokir</h2>
        <p className="text-xs text-neutral-500">Membuka blokir tidak mengembalikan pertemanan. Lawan Anon Chat tetap tanpa nama.</p>
        {blocks.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-500">Belum ada yang diblokir.</p>
        ) : (
          <ul className="mt-2 divide-y divide-neutral-100">
            {blocks.map((b) => (
              <li key={b.user_id} className="flex items-center justify-between py-2">
                <span className="text-sm text-neutral-600">Pengguna #{b.user_id}</span>
                <button onClick={() => unblock(b.user_id)} className="text-xs text-brand">Buka blokir</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
