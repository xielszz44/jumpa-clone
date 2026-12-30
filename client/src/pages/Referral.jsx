import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button, PageHeader, Skeleton, inputCls } from "../components/ui.jsx";

export default function Referral() {
  const { setUser } = useAuth();
  const [data, setData] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = () => api("/referral").then(setData).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(data.code);
      setMsg("Kode undangan disalin.");
    } catch {
      setMsg("Salin gagal. Salin manual: " + data.code);
    }
  }

  async function redeem(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const d = await api("/referral/redeem", { method: "POST", body: { code } });
      setUser(d.user);
      setMsg(`Berhasil! Kamu dapat +${d.reward} koin.`);
      setCode("");
      await load();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data)
    return (
      <div className="px-5 pt-6">
        <Skeleton h="26px" w="140px" className="mb-5" />
        <Skeleton h="120px" className="!rounded-3xl mb-4" />
        <Skeleton h="80px" className="!rounded-2xl" />
      </div>
    );

  return (
    <div className="pb-8">
      <PageHeader title="Undang teman" subtitle="Dapat koin dari setiap teman baru" right={
        <Link to="/profil" className="grid h-10 w-10 place-items-center rounded-xl text-neutral-400 hover:bg-neutral-100">
          <Icon.ArrowLeft size={20} />
        </Link>
      } />

      <div className="space-y-4 px-5">
        <div className="rounded-3xl bg-gradient-to-br from-brand-500 to-brand-700 p-5 text-white shadow-float">
          <p className="text-xs font-semibold uppercase tracking-widest text-white/80">Kode undanganmu</p>
          <p className="mt-1 select-all text-3xl font-black tracking-widest">{data.code}</p>
          <Button size="sm" variant="secondary" className="mt-3" onClick={copy}>
            Salin kode
          </Button>
          <div className="mt-4 flex gap-4 text-xs text-white/85">
            <span><b className="text-base text-white">{data.invited_count}</b> teman bergabung</span>
            <span><b className="text-base text-white">{data.earned}</b> koin didapat</span>
          </div>
        </div>

        {msg && <Banner tone="success" icon={<Icon.Check size={15} />}>{msg}</Banner>}
        {err && <Banner tone="danger" icon={<Icon.X size={15} />}>{err}</Banner>}

        <section className="rounded-2xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-bold">Punya kode dari teman?</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Masukkan kode undangan mereka. Kamu dapat +50 koin, temanmu dapat +100 koin.
          </p>
          {data.referred_by ? (
            <p className="mt-3 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-700">Kamu sudah memakai kode undangan.</p>
          ) : (
            <form onSubmit={redeem} className="mt-3 flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Kode undangan"
                className={inputCls}
                maxLength={24}
              />
              <Button type="submit" disabled={busy || !code.trim()}>
                {busy ? "…" : "Pakai"}
              </Button>
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-bold">Cara mengundang</h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[13px] text-neutral-600">
            <li>Bagikan kodemu ke teman yang belum punya akun.</li>
            <li>Mereka daftar, lalu buka Profil → Undang teman dan memasukkan kodemu.</li>
            <li>Koin masuk otomatis untuk kalian berdua.</li>
          </ol>
        </section>
      </div>
    </div>
  );
}
