import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button, PageHeader, Skeleton, inputCls } from "../components/ui.jsx";

function fmtDate(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

const fmtRupiah = (n) => `Rp${Number(n || 0).toLocaleString("id-ID")}`;

const PERKS = [
  { icon: <Icon.Search size={20} />, title: "Prioritas antrean", desc: "Kamu dipasangkan lebih cepat sebelum pengguna biasa." },
  { icon: <Icon.Chat size={20} />, title: "Match Call", desc: "Panggilan suara acak dengan sesama pengguna VIP." },
  { icon: <Icon.Sliders size={20} />, title: "Filter pasangan", desc: "Atur gender dan rentang umur lawan bicara." },
];

export default function Vip() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [coupon, setCoupon] = useState("");
  const [couponInfo, setCouponInfo] = useState(null);
  const [couponErr, setCouponErr] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [selectedPack, setSelectedPack] = useState(null);

  function load() {
    return api("/vip")
      .then(setData)
      .catch(() => {});
  }

  useEffect(() => {
    load();
  }, []);

  async function checkin() {
    setBusy("checkin");
    setError("");
    setOk("");
    try {
      const d = await api("/vip/checkin", { method: "POST" });
      setUser(d.user);
      setOk(`+${d.reward} koin dari check-in harian.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function checkCoupon() {
    if (!selectedPack) return setCouponErr("Pilih paket koin dulu.");
    setCouponBusy(true);
    setCouponErr("");
    setCouponInfo(null);
    try {
      const d = await api("/coupons/validate", { method: "POST", body: { code: coupon, pack: selectedPack.id } });
      setCouponInfo(d);
    } catch (err) {
      setCouponErr(err.message);
    } finally {
      setCouponBusy(false);
    }
  }

  async function topup(pack) {
    setBusy("topup");
    setError("");
    setOk("");
    try {
      const body = { pack: pack.id };
      if (coupon.trim() && selectedPack?.id === pack.id && couponInfo) body.coupon_code = coupon.trim();
      const d = await api("/vip/coins/buy", { method: "POST", body });
      navigate(`/bayar/${encodeURIComponent(d.payment.reference_id)}`, { state: { payment: d.payment, pack } });
    } catch (err) {
      setError(err.message);
      setBusy("");
    }
  }

  async function purchase(plan) {
    setBusy("vip");
    setError("");
    setOk("");
    try {
      const d = await api("/vip/purchase", { method: "POST", body: { plan } });
      setUser(d.user);
      setOk("VIP aktif! Selamat menikmati fitur VIP.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  if (!data)
    return (
      <div className="px-5 pt-6">
        <Skeleton h="26px" w="150px" className="mb-5" />
        <Skeleton h="128px" className="!rounded-3xl mb-4" />
        <Skeleton h="96px" className="!rounded-2xl mb-4" />
        <Skeleton h="72px" className="!rounded-2xl mb-2" />
        <Skeleton h="72px" className="!rounded-2xl mb-4" />
        <Skeleton h="96px" className="!rounded-2xl" />
      </div>
    );

  return (
    <div className="pb-8">
      <PageHeader title="VIP & Koin" subtitle="Koin untuk tukar VIP, antrean lebih cepat" />

      <div className="space-y-4 px-5">
        {/* kartu saldo */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-400 to-amber-600 p-5 text-white shadow-float">
          <div className="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-white/15" />
          <div className="absolute -bottom-10 -left-4 h-32 w-32 rounded-full bg-white/10" />
          <div className="relative">
            <p className="text-xs font-semibold uppercase tracking-widest text-white/80">Saldo koin</p>
            <div className="mt-1 flex items-end gap-2">
              <span className="text-4xl font-black tracking-tight">{data.coins}</span>
              <span className="mb-1 text-sm font-semibold text-white/90">koin</span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              {data.vip ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/25 px-2.5 py-1 text-xs font-bold">
                  <Icon.Check size={13} /> VIP aktif
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/15 px-2.5 py-1 text-xs font-bold">
                  Pengguna biasa
                </span>
              )}
              {data.vip && <span className="text-xs text-white/85">sampai {fmtDate(data.vip_until)}</span>}
            </div>
          </div>
        </div>

        {error && (
          <Banner tone="danger" icon={<Icon.X size={16} />}>
            {error}
          </Banner>
        )}
        {ok && (
          <Banner tone="success" icon={<Icon.Check size={16} />}>
            {ok}
          </Banner>
        )}

        {/* check-in harian */}
        <section className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand">
              <Icon.Clock size={20} />
            </span>
            <div className="flex-1">
              <h2 className="text-sm font-bold">Check-in harian</h2>
              <p className="text-xs text-neutral-500">
                Dapat <b className="text-brand">+{data.checkin_reward} koin</b> setiap hari
                {data.checkin_streak > 0 ? ` · streak ${data.checkin_streak} hari` : ""}.
              </p>
            </div>
          </div>
          {data.checkin_streak > 0 && (
            <div className="mt-3 flex gap-1">
              {Array.from({ length: 7 }).map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 flex-1 rounded-full ${i < (data.checkin_streak % 7 || (data.checkin_streak > 0 && data.checkin_streak % 7 === 0 ? 7 : 0)) ? "bg-brand" : "bg-neutral-200"}`}
                />
              ))}
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-neutral-400">
            Bonus streak: hari ke-3 +{data.streak_bonus_3} koin, hari ke-7 +{data.streak_bonus_7} koin.
          </p>
          <Button
            className="mt-3 w-full"
            size="md"
            disabled={data.checked_in_today || busy === "checkin"}
            onClick={checkin}
          >
            {data.checked_in_today ? "Sudah check-in hari ini ✓" : busy === "checkin" ? "Mengambil…" : `Ambil +${data.checkin_reward} koin`}
          </Button>
        </section>

        {/* keuntungan VIP */}
        <section>
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-widest text-neutral-400">Keuntungan VIP</h2>
          <div className="grid gap-2">
            {PERKS.map((p) => (
              <div key={p.title} className="flex items-start gap-3 rounded-2xl border border-neutral-200/80 bg-white p-3.5 shadow-sm">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">{p.icon}</span>
                <div>
                  <p className="text-sm font-bold">{p.title}</p>
                  <p className="mt-0.5 text-xs leading-snug text-neutral-500">{p.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* tukar VIP dengan koin */}
        <section>
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-widest text-neutral-400">Tukar koin jadi VIP</h2>
          <div className="grid gap-2">
            {data.plans.map((plan) => {
              const enough = data.coins >= plan.price;
              return (
                <div
                  key={plan.id}
                  className={`flex items-center gap-3 rounded-2xl border p-3.5 ${
                    plan.id === "week" ? "border-amber-300 bg-amber-50/60" : "border-neutral-200 bg-white"
                  }`}
                >
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-white">
                    <Icon.Spark size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">VIP {plan.label}</p>
                    <p className="text-xs text-neutral-500">
                      {plan.price} koin
                      {plan.price_idr ? (
                        <>
                          <span className="text-neutral-300"> · </span>≈ {fmtRupiah(plan.price_idr)}
                        </>
                      ) : null}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={enough ? "primary" : "secondary"}
                    disabled={!enough || busy === "vip"}
                    onClick={() => purchase(plan.id)}
                  >
                    {enough ? "Tukar" : `Kurang ${plan.price - data.coins}`}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>

        {/* top-up koin */}
        <section>
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-widest text-neutral-400">Top-up koin</h2>
          <div className="mb-2 flex gap-2">
            <input
              value={coupon}
              onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setCouponInfo(null); setCouponErr(""); }}
              placeholder="Kode kupon (opsional)"
              className={inputCls}
            />
            <Button type="button" variant="secondary" onClick={checkCoupon} disabled={couponBusy || !coupon.trim()}>
              {couponBusy ? "Cek…" : "Pakai"}
            </Button>
          </div>
          {couponErr && <Banner tone="danger" icon={<Icon.X size={15} />} className="mb-2">{couponErr}</Banner>}
          {couponInfo && (
            <Banner tone="success" icon={<Icon.Ticket size={15} />} className="mb-2">
              Kupon {couponInfo.code}: hemat {fmtRupiah(couponInfo.discount)}. Bayar {fmtRupiah(couponInfo.final)} untuk paket ini.
            </Banner>
          )}
          {selectedPack && (
            <p className="mb-2 text-[11px] text-neutral-500">
              Paket dipilih: <b>{selectedPack.coins} koin</b> — {fmtRupiah(couponInfo ? couponInfo.final : selectedPack.price_idr)}
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            {data.coin_packs.map((pack) => (
              <button
                key={pack.id}
                disabled={busy === "topup"}
                onClick={() => { setSelectedPack(pack); setCouponInfo(null); setCouponErr(""); }}
                className={`flex flex-col items-center gap-1 rounded-2xl border bg-white p-3.5 text-center transition active:scale-[0.98] disabled:opacity-60 ${
                  selectedPack?.id === pack.id ? "border-brand ring-2 ring-brand-100" : "border-neutral-200 hover:border-brand-300 hover:bg-brand-50"
                }`}
              >
                <span className="grid h-9 w-9 place-items-center rounded-full bg-amber-100 text-amber-600">
                  <Icon.Spark size={18} />
                </span>
                <span className="text-base font-black text-ink">{pack.coins}</span>
                <span className="text-[11px] text-neutral-500">koin</span>
                <span className="mt-0.5 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand">
                  {fmtRupiah(pack.price_idr)}
                </span>
              </button>
            ))}
          </div>
          <Button
            size="lg"
            className="mt-3 w-full"
            disabled={!selectedPack || busy === "topup"}
            onClick={() => topup(selectedPack)}
          >
            <Icon.Spark size={17} /> {busy === "topup" ? "Menyiapkan…" : selectedPack ? `Beli ${selectedPack.coins} koin · ${fmtRupiah(couponInfo ? couponInfo.final : selectedPack.price_idr)}` : "Pilih paket dulu"}
          </Button>
          <p className="mt-2 text-center text-[11px] text-neutral-400">
            Pembayaran aman via <b>BorderPay</b> (QRIS / Virtual Account). Koin masuk otomatis setelah pembayaran terverifikasi.
          </p>
        </section>

        <Link
          to="/riwayat"
          className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5 transition hover:bg-neutral-50"
        >
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-neutral-100 text-neutral-600">
            <Icon.Ticket size={19} />
          </span>
          <div className="flex-1">
            <p className="text-sm font-bold">Riwayat transaksi</p>
            <p className="text-xs text-neutral-500">Daftar top-up, status, dan mutasi koin</p>
          </div>
          <Icon.ChevronRight size={18} className="text-neutral-300" />
        </Link>

        <Link
          to="/match"
          className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5 transition hover:bg-neutral-50"
        >
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand">
            <Icon.Spark size={19} />
          </span>
          <div className="flex-1">
            <p className="text-sm font-bold">Kembali ke Anon Chat</p>
            <p className="text-xs text-neutral-500">Mulai ngobrol dengan prioritas VIP</p>
          </div>
          <Icon.ChevronRight size={18} className="text-neutral-300" />
        </Link>
      </div>
    </div>
  );
}
