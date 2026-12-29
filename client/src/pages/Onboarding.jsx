import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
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
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center px-6 py-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-brand">Satu langkah lagi</p>
      <h1 className="mt-3 text-3xl font-black">Kapan kamu lahir?</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Umurmu tampil di Anon Chat, tanggal lahirnya tidak. Partner hanya melihat gender dan umurmu.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-6">
        <div>
          <label className="mb-2 block text-sm font-medium">Tanggal lahir</label>
          <div className="grid grid-cols-3 gap-2">
            <select
              value={day}
              onChange={(e) => setDay(Number(e.target.value))}
              className="rounded-xl border border-neutral-300 px-3 py-3 text-sm outline-none focus:border-brand"
              aria-label="Tanggal"
            >
              {days.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-xl border border-neutral-300 px-3 py-3 text-sm outline-none focus:border-brand"
              aria-label="Bulan"
            >
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-xl border border-neutral-300 px-3 py-3 text-sm outline-none focus:border-brand"
              aria-label="Tahun"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <p className="mt-2 text-xs text-neutral-500">
            Terpilih: {day} {MONTHS[month - 1]} {year}
          </p>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium">Jenis kelamin</label>
          <div className="grid grid-cols-2 gap-2">
            {[
              ["F", "Perempuan"],
              ["M", "Laki-laki"],
            ].map(([value, label]) => (
              <button
                type="button"
                key={value}
                onClick={() => setGender(value)}
                className={`rounded-xl border py-3 text-sm font-semibold transition ${
                  gender === value
                    ? "border-brand bg-brand text-white"
                    : "border-neutral-300 text-neutral-700 hover:bg-neutral-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <p className="rounded-xl bg-neutral-50 px-4 py-3 text-xs text-neutral-600">
          Isi sesuai tanggal lahir aslimu. Sesudah tersimpan, gratis diubah 1 kali.
        </p>

        {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}

        <button disabled={busy} className="w-full rounded-2xl bg-brand py-4 font-semibold text-white disabled:opacity-60">
          {busy ? "Menyimpan…" : "Lanjut"}
        </button>
      </form>
    </div>
  );
}
