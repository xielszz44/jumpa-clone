import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button } from "../components/ui.jsx";

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

const selectCls =
  "w-full appearance-none rounded-2xl border border-neutral-200 bg-white px-3 py-3 text-sm font-medium text-ink outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-100";

function GenderCard({ value, label, desc, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex flex-col items-start gap-1 rounded-2xl border p-4 text-left transition ${
        selected
          ? "border-brand bg-brand-50 ring-4 ring-brand-100"
          : "border-neutral-200 bg-white hover:border-neutral-300"
      }`}
    >
      <span
        className={`grid h-10 w-10 place-items-center rounded-xl ${
          selected ? "bg-brand text-white" : "bg-neutral-100 text-neutral-500"
        }`}
      >
        <Icon.User size={20} />
      </span>
      <span className="mt-1 text-sm font-bold">{label}</span>
      <span className="text-xs text-neutral-500">{desc}</span>
    </button>
  );
}

export default function Onboarding() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const now = new Date();
  const [day, setDay] = useState(1);
  const [month, setMonth] = useState(1);
  const [year, setYear] = useState(2000);
  const [gender, setGender] = useState(user?.gender || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const years = useMemo(() => Array.from({ length: 100 }, (_, i) => now.getFullYear() - i), [now]);
  const days = useMemo(() => Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1), [year, month]);

  const birth_date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!gender) return setError("Pilih jenis kelamin dulu.");
    setBusy(true);
    try {
      const data = await api("/onboarding", { method: "POST", body: { birth_date, gender } });
      setUser(data.user);
      navigate("/match", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-backdrop min-h-full">
      <div className="mx-auto flex min-h-full max-w-md flex-col px-6 py-10">
        <div className="animate-fade-up">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-8 rounded-full bg-brand" />
            <span className="h-1.5 w-8 rounded-full bg-brand/40" />
            <span className="h-1.5 w-8 rounded-full bg-neutral-200" />
          </div>
          <h1 className="mt-5 text-[28px] font-black tracking-tight">Kapan kamu lahir?</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">
            Umurmu tampil di Anon Chat, tanggal lahirnya tidak. Partner hanya melihat gender dan umurmu.
          </p>
        </div>

        <form onSubmit={submit} className="mt-8 flex flex-1 flex-col gap-7">
          <div className="animate-fade-up">
            <label className="mb-2 block text-[13px] font-semibold text-neutral-700">Tanggal lahir</label>
            <div className="grid grid-cols-3 gap-2">
              <select value={day} onChange={(e) => setDay(Number(e.target.value))} className={selectCls} aria-label="Tanggal">
                {days.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={selectCls} aria-label="Bulan">
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>{m}</option>
                ))}
              </select>
              <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={selectCls} aria-label="Tahun">
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <p className="mt-2 text-xs text-neutral-500">
              Terpilih: <span className="font-semibold text-ink">{day} {MONTHS[month - 1]} {year}</span>
            </p>
          </div>

          <div className="animate-fade-up">
            <label className="mb-2 block text-[13px] font-semibold text-neutral-700">Jenis kelamin</label>
            <div className="grid grid-cols-2 gap-2.5">
              <GenderCard
                value="F"
                label="Perempuan"
                desc="Tampil sebagai Perempuan"
                selected={gender === "F"}
                onSelect={() => setGender("F")}
              />
              <GenderCard
                value="M"
                label="Laki-laki"
                desc="Tampil sebagai Laki-laki"
                selected={gender === "M"}
                onSelect={() => setGender("M")}
              />
            </div>
          </div>

          <Banner tone="neutral" icon={<Icon.Info size={17} />}>
            Isi sesuai tanggal lahir aslimu. Sesudah tersimpan, gratis diubah 1 kali.
          </Banner>

          {error && (
            <Banner tone="danger" icon={<Icon.X size={17} />}>
              {error}
            </Banner>
          )}

          <div className="mt-auto pt-2">
            <Button size="lg" disabled={busy} className="w-full">
              {busy ? "Menyimpan…" : "Lanjut"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
