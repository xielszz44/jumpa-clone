import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button, PageLoading } from "../components/ui.jsx";

export default function Checkin() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState("");
  const [error, setError] = useState("");

  const load = () => api("/vip").then(setData).catch(() => {});
  useEffect(() => { load(); }, []);

  async function checkin() {
    setBusy(true);
    setError("");
    setOk("");
    try {
      const d = await api("/vip/checkin", { method: "POST" });
      setUser(d.user);
      setOk(`+${d.reward} koin masuk ke dompetmu.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <PageLoading />;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 border-b border-neutral-100 px-3 py-3">
        <button
          onClick={() => navigate("/profil")}
          className="grid h-10 w-10 place-items-center rounded-xl text-neutral-500 transition hover:bg-neutral-100"
          aria-label="Kembali"
        >
          <Icon.ArrowLeft size={20} />
        </button>
        <h1 className="text-[17px] font-bold tracking-tight">Check-in harian</h1>
      </header>

      <div className="chat-scroll flex-1 overflow-y-auto px-5 py-6">
        <div className="flex flex-col items-center text-center animate-fade-up">
          <span className="grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-float">
            <Icon.Gift size={48} />
          </span>
          <h2 className="mt-5 text-[22px] font-black tracking-tight">Hadiah harian</h2>
          <p className="mt-1.5 max-w-[280px] text-sm leading-relaxed text-neutral-600">
            Ambil <b className="text-brand">+{data.checkin_reward} koin</b> setiap hari. Koin bisa ditukar dengan VIP.
          </p>

          <div className="mt-6 grid w-full max-w-xs grid-cols-2 gap-2">
            <div className="rounded-2xl border border-neutral-200 bg-white p-3">
              <p className="text-lg font-black">{data.coins}</p>
              <p className="text-[11px] text-neutral-500">saldo koin</p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-3">
              <p className="text-lg font-black">{data.vip ? "Aktif" : "Biasa"}</p>
              <p className="text-[11px] text-neutral-500">status VIP</p>
            </div>
          </div>

          {error && (
            <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-4 w-full max-w-xs text-left">
              {error}
            </Banner>
          )}
          {ok && (
            <Banner tone="success" icon={<Icon.Check size={16} />} className="mt-4 w-full max-w-xs text-left">
              {ok}
            </Banner>
          )}

          <Button
            size="lg"
            className="mt-6 w-full max-w-xs"
            disabled={data.checked_in_today || busy}
            onClick={checkin}
          >
            <Icon.Gift size={18} />
            {data.checked_in_today ? "Sudah check-in hari ini" : busy ? "Mengambil…" : `Ambil +${data.checkin_reward} koin`}
          </Button>

          <Link
            to="/vip"
            className="mt-3 flex w-full max-w-xs items-center justify-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 py-3 text-sm font-semibold text-amber-700 transition hover:bg-amber-100"
          >
            <Icon.Crown size={17} /> Tukar koin dengan VIP
          </Link>
        </div>
      </div>
    </div>
  );
}
