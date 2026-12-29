import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import QrCode from "../components/QrCode.jsx";
import { Banner, Button, PageLoading } from "../components/ui.jsx";

const rupiah = (n) => `Rp${Number(n || 0).toLocaleString("id-ID")}`;

export default function Payment() {
  const { ref } = useParams();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const initial = location.state?.payment || null;
  const pack = location.state?.pack || null;
  const [payment, setPayment] = useState(initial);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState("");
  const [paid, setPaid] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    api(`/payments/${encodeURIComponent(ref)}`)
      .then((d) => {
        if (cancelled) return;
        setPayment((p) => ({ ...(p || {}), ...d.payment }));
        if (d.payment.status === "paid") {
          setUser(d.user);
          setPaid(true);
        }
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [ref, setUser]);

  // Poll status tiap 3 detik sampai lunas
  useEffect(() => {
    if (paid) return;
    const id = setInterval(() => {
      api(`/payments/${encodeURIComponent(ref)}`)
        .then((d) => {
          setPayment((p) => ({ ...(p || {}), ...d.payment }));
          if (d.payment.status === "paid") {
            setUser(d.user);
            setPaid(true);
          }
          if (d.payment.status === "expired" || d.payment.status === "failed") {
            setError("Pembayaran kedaluwarsa. Buat pembayaran baru.");
          }
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(id);
  }, [ref, paid, setUser]);

  // hitung mundur masa berlaku
  useEffect(() => {
    const exp = payment?.expires_at ? new Date(payment.expires_at).getTime() : null;
    if (!exp) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.round((exp - Date.now()) / 1000)));
    tick();
    timerRef.current = setInterval(tick, 1000);
    return () => clearInterval(timerRef.current);
  }, [payment?.expires_at]);

  if (loading) return <PageLoading />;

  const mm = secondsLeft != null ? Math.floor(secondsLeft / 60) : null;
  const ss = secondsLeft != null ? String(secondsLeft % 60).padStart(2, "0") : null;
  const isQr = payment?.method === "qris" && payment?.qr_string;
  const isVa = payment?.method === "va" && payment?.va_number;
  const amount = payment?.customer_pays || payment?.amount;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 border-b border-neutral-100 px-3 py-3">
        <button
          onClick={() => navigate("/vip")}
          className="grid h-10 w-10 place-items-center rounded-xl text-neutral-500 transition hover:bg-neutral-100"
          aria-label="Kembali"
        >
          <Icon.ArrowLeft size={20} />
        </button>
        <h1 className="text-[17px] font-bold tracking-tight">Pembayaran</h1>
        <span className="ml-auto rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand">BorderPay</span>
      </header>

      <div className="chat-scroll flex-1 overflow-y-auto px-5 py-6">
        {paid ? (
          <div className="flex flex-col items-center text-center animate-fade-up">
            <span className="grid h-24 w-24 place-items-center rounded-full bg-green-50 text-green-600">
              <Icon.Check size={44} />
            </span>
            <h2 className="mt-5 text-[22px] font-black tracking-tight">Pembayaran berhasil</h2>
            <p className="mt-1.5 max-w-[280px] text-sm leading-relaxed text-neutral-600">
              <b className="text-brand">+{payment?.coins} koin</b> sudah masuk ke dompetmu.
            </p>
            <div className="mt-7 grid w-full max-w-xs gap-2">
              <Link to="/vip">
                <Button size="lg" className="w-full">
                  <Icon.Crown size={18} /> Tukar koin jadi VIP
                </Button>
              </Link>
              <Link to="/match">
                <Button size="lg" variant="secondary" className="w-full">
                  Kembali ke Anon Chat
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center animate-fade-up">
            <p className="text-xs font-semibold uppercase tracking-widest text-neutral-400">Total bayar</p>
            <p className="mt-1 text-[30px] font-black tracking-tight">{rupiah(amount)}</p>
            {pack && (
              <p className="mt-0.5 text-sm text-neutral-500">
                {pack.coins} koin · paket {pack.id}
              </p>
            )}
            {secondsLeft != null && (
              <p className="mt-1 text-xs text-neutral-400">
                {secondsLeft > 0 ? `Berlaku ${mm} menit ${ss} detik` : "Kedaluwarsa"}
              </p>
            )}

            {error && (
              <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-4 w-full max-w-xs text-left">
                {error}
              </Banner>
            )}

            {isQr ? (
              <div className="mt-5 rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                <QrCode text={payment.qr_string} size={230} />
              </div>
            ) : isVa ? (
              <div className="mt-5 w-full max-w-xs rounded-2xl border border-neutral-200 bg-white p-4 text-left">
                <p className="text-xs text-neutral-500">Nomor Virtual Account</p>
                <p className="mt-1 select-all break-all text-xl font-black tracking-wider">{payment.va_number}</p>
                <p className="mt-1 text-xs text-neutral-500">Bank {payment.va_bank}</p>
              </div>
            ) : payment?.pay_url ? (
              <a
                href={payment.pay_url}
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-brand px-5 text-sm font-semibold text-white shadow-float hover:bg-brand-600"
              >
                Buka halaman pembayaran
              </a>
            ) : (
              <Banner tone="neutral" icon={<Icon.Info size={16} />} className="mt-5 w-full max-w-xs text-left">
                Instruksi pembayaran belum tersedia.
              </Banner>
            )}

            <ol className="mt-5 w-full max-w-xs space-y-2 text-left text-[13px] text-neutral-600">
              <li className="flex gap-2"><b className="text-brand">1.</b> Buka aplikasi m-banking atau e-wallet favoritmu.</li>
              <li className="flex gap-2"><b className="text-brand">2.</b> {isQr ? "Pilih Scan QRIS, lalu arahkan ke kode di atas." : "Bayar ke nomor Virtual Account di atas."}</li>
              <li className="flex gap-2"><b className="text-brand">3.</b> Koin masuk otomatis setelah pembayaran terverifikasi.</li>
            </ol>

            {payment?.pay_url && isQr && (
              <a href={payment.pay_url} target="_blank" rel="noreferrer" className="mt-3 text-xs font-semibold text-brand hover:underline">
                atau buka halaman pembayaran BorderPay
              </a>
            )}

            <div className="mt-6 flex w-full max-w-xs items-center justify-center gap-2 text-xs text-neutral-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-brand" />
              Menunggu pembayaran…
            </div>

            <Button
              variant="ghost"
              size="md"
              className="mt-3 w-full max-w-xs"
              onClick={() => api(`/payments/${encodeURIComponent(ref)}`).then((d) => { setPayment((p) => ({ ...p, ...d.payment })); if (d.payment.status === "paid") { setUser(d.user); setPaid(true); } }).catch(() => {})}
            >
              Cek status pembayaran
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
