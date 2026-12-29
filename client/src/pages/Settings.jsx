import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button, Field, inputCls } from "../components/ui.jsx";

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

const selectCls =
  "w-full appearance-none rounded-2xl border border-neutral-200 bg-white px-3 py-3 text-sm font-medium outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-100";

export default function Settings() {
  const { user, setUser } = useAuth();
  const [blocks, setBlocks] = useState([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    const birth_date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    try {
      const data = await api("/onboarding", { method: "POST", body: { birth_date, gender: user.gender } });
      setUser(data.user);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function unblock(id) {
    await api(`/blocks/${id}`, { method: "DELETE" });
    setBlocks((b) => b.filter((x) => x.user_id !== id));
  }

  return (
    <div className="pb-8">
      <header className="flex items-center gap-2 px-4 py-4">
        <Link
          to="/profil"
          className="grid h-10 w-10 place-items-center rounded-xl text-neutral-500 transition hover:bg-neutral-100"
          aria-label="Kembali"
        >
          <Icon.ArrowLeft size={20} />
        </Link>
        <h1 className="text-[20px] font-black tracking-tight">Pengaturan</h1>
      </header>

      <div className="space-y-4 px-5">
        <section className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand">
              <Icon.Clock size={18} />
            </span>
            <div>
              <h2 className="text-sm font-bold">Tanggal lahir</h2>
              <p className="text-xs text-neutral-500">Gratis diubah 1 kali.</p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <select value={day} onChange={(e) => setDay(Number(e.target.value))} className={selectCls}>
              {days.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={selectCls}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={selectCls}>
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          {error && (
            <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-3">
              {error}
            </Banner>
          )}
          {saved && (
            <Banner tone="success" icon={<Icon.Check size={16} />} className="mt-3">
              Tanggal lahir tersimpan
            </Banner>
          )}
          <Button size="md" disabled={busy} onClick={saveBirthDate} className="mt-3 w-full">
            Simpan tanggal lahir
          </Button>
        </section>

        <section className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-neutral-100 text-neutral-600">
              <Icon.Ban size={18} />
            </span>
            <div>
              <h2 className="text-sm font-bold">Daftar blokir</h2>
              <p className="text-xs text-neutral-500">Membuka blokir tidak mengembalikan pertemanan.</p>
            </div>
          </div>
          {blocks.length === 0 ? (
            <p className="mt-4 rounded-xl bg-neutral-50 px-3 py-3 text-center text-sm text-neutral-500">
              Belum ada yang diblokir.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-neutral-100">
              {blocks.map((b) => (
                <li key={b.user_id} className="flex items-center justify-between py-2.5">
                  <span className="text-sm text-neutral-600">Pengguna #{b.user_id}</span>
                  <Button size="sm" variant="secondary" onClick={() => unblock(b.user_id)}>
                    Buka blokir
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
