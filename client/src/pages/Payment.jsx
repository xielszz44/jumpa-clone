import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { fileToDataUrl } from "../lib/image.js";
import { Icon } from "../components/Icons.jsx";
import QrCode from "../components/QrCode.jsx";
import { Banner, Button, PageLoading } from "../components/ui.jsx";

const rupiah = (n) => `Rp${Number(n || 0).toLocaleString("id-ID")}`;

function ProofForm({ payment, paymentRef, onUploaded }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  async function pick(e) {
    setError("");
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const dataUrl = await fileToDataUrl(f, { maxDim: 1280, quality: 0.8 });
      setFile(dataUrl);
      setPreview(dataUrl);
    } catch (err) {
      setError(err.message);
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (!file) return setError("Pilih foto bukti transfer dulu.");
    setBusy(true);
    setError("");
    try {
      const d = await api(`/payments/${encodeURIComponent(paymentRef)}/proof`, { method: "POST", body: { image: file, note } });
      setFile(null);
      setPreview("");
      setNote("");
      onUploaded(d);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 w-full max-w-xs text-left">
      <p className="mb-2 text-[13px] font-bold">Kirim bukti transfer</p>
      {payment?.reject_reason && (
        <Banner tone="danger" icon={<Icon.X size={16} />} className="mb-2">
          Bukti sebelumnya ditolak: {payment.reject_reason}. Unggah bukti yang benar.
        </Banner>
      )}
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={pick} />
      {preview ? (
        <div className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-white">
          <img src={preview} alt="Pratinjau bukti" className="max-h-56 w-full object-contain" />
          <button
            type="button"
            onClick={() => { setFile(null); setPreview(""); if (inputRef.current) inputRef.current.value = ""; }}
            className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white"
            aria-label="Hapus"
          >
            <Icon.X size={16} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-neutral-300 bg-neutral-50 px-4 py-6 text-neutral-500 transition hover:border-brand hover:text-brand"
        >
          <Icon.Image size={26} />
          <span className="text-[13px] font-semibold">Pilih / foto bukti transfer</span>
          <span className="text-[11px] text-neutral-400">JPG, PNG, atau screenshot DANA</span>
        </button>
      )}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={200}
        placeholder="Catatan (opsional), mis. nama pengirim"
        className="mt-2.5 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-[13px] outline-none focus:border-brand"
      />
      {error && <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-2">{error}</Banner>}
      <Button type="submit" size="lg" disabled={busy} className="mt-3 w-full">
        {busy ? "Mengunggah…" : "Kirim bukti"}
      </Button>
    </form>
  );
}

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
  const [justUploaded, setJustUploaded] = useState(false);
  const timerRef = useRef(null);

  const apply = (p) => {
    setPayment((cur) => ({ ...(cur || {}), ...p }));
    if (p.status === "paid") setPaid(true);
    if (p.status === "expired" || p.status === "failed") setError("Pembayaran kedaluwarsa. Buat pembayaran baru.");
  };

  useEffect(() => {
    let cancelled = false;
    api(`/payments/${encodeURIComponent(ref)}`)
      .then((d) => {
        if (cancelled) return;
        apply(d.payment);
        if (d.user) setUser(d.user);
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
          apply(d.payment);
          if (d.user && d.payment.status === "paid") setUser(d.user);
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
  const isManual = payment?.method === "manual" || payment?.manual;
  const isQr = payment?.method === "qris" && payment?.qr_string;
  const isVa = payment?.method === "va" && payment?.va_number;
  const amount = payment?.customer_pays || payment?.amount;
  const hasProof = !!payment?.proof_url;
  const proofPending = isManual && hasProof && payment?.status === "pending";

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
        <span className="ml-auto rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand">
          {isManual ? "QRIS DANA" : "BorderPay"}
        </span>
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
                {pack.coins} koin · paket {pack.label || pack.id}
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

            {isManual ? (
              <>
                {payment?.manual_qris_image && (
                  <div className="mt-5 w-full max-w-xs overflow-hidden rounded-3xl border border-neutral-200 bg-white p-3 shadow-sm">
                    <img src={payment.manual_qris_image} alt="QRIS DANA" className="w-full rounded-2xl object-contain" />
                  </div>
                )}
                {(payment?.manual_dana || payment?.manual_merchant) && (
                  <div className="mt-4 w-full max-w-xs rounded-2xl border border-neutral-200 bg-white p-4 text-left">
                    <p className="text-xs text-neutral-500">Tujuan pembayaran</p>
                    {payment?.manual_merchant && <p className="mt-1 text-sm font-bold">{payment.manual_merchant}</p>}
                    {payment?.manual_dana && (
                      <p className="mt-0.5 select-all text-lg font-black tracking-wide text-brand">{payment.manual_dana}</p>
                    )}
                    <p className="mt-1 text-[11px] text-neutral-400">DANA / QRIS</p>
                  </div>
                )}
                {payment?.manual_note && (
                  <p className="mt-3 max-w-xs whitespace-pre-line text-left text-[13px] text-neutral-600">{payment.manual_note}</p>
                )}

                {proofPending ? (
                  <div className="mt-5 w-full max-w-xs text-left">
                    <Banner tone="info" icon={<Icon.Clock size={16} />}>
                      Bukti transfer terkirim {justUploaded ? "— menunggu verifikasi admin." : "sebelumnya. Menunggu verifikasi admin."}
                    </Banner>
                    <div className="mt-3 flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-2.5">
                      <img src={payment.proof_url} alt="Bukti transfer" className="h-16 w-16 rounded-xl object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold">Bukti terkirim</p>
                        {payment.proof_note && <p className="truncate text-xs text-neutral-500">{payment.proof_note}</p>}
                        <p className="text-[11px] text-neutral-400">Koin masuk setelah admin memverifikasi.</p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-center gap-2 text-xs text-neutral-400">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-brand" />
                      Menunggu verifikasi…
                    </div>
                  </div>
                ) : (
                  <ProofForm
                    payment={payment}
                    paymentRef={ref}
                    onUploaded={(d) => {
                      setPayment((cur) => ({ ...(cur || {}), proof_url: d.proof_url, proof_note: d.proof_note, proof_uploaded_at: Date.now(), reject_reason: "" }));
                      setJustUploaded(true);
                    }}
                  />
                )}
              </>
            ) : isQr ? (
              <>
                <div className="mt-5 rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm">
                  <QrCode text={payment.qr_string} size={230} />
                </div>
                <ol className="mt-5 w-full max-w-xs space-y-2 text-left text-[13px] text-neutral-600">
                  <li className="flex gap-2"><b className="text-brand">1.</b> Buka aplikasi m-banking atau e-wallet favoritmu.</li>
                  <li className="flex gap-2"><b className="text-brand">2.</b> Pilih Scan QRIS, lalu arahkan ke kode di atas.</li>
                  <li className="flex gap-2"><b className="text-brand">3.</b> Koin masuk otomatis setelah pembayaran terverifikasi.</li>
                </ol>
                {payment?.pay_url && (
                  <a href={payment.pay_url} target="_blank" rel="noreferrer" className="mt-3 text-xs font-semibold text-brand hover:underline">
                    atau buka halaman pembayaran BorderPay
                  </a>
                )}
                <div className="mt-6 flex items-center justify-center gap-2 text-xs text-neutral-400">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-brand" />
                  Menunggu pembayaran…
                </div>
                <Button
                  variant="ghost"
                  size="md"
                  className="mt-3 w-full max-w-xs"
                  onClick={() => api(`/payments/${encodeURIComponent(ref)}`).then((d) => { apply(d.payment); if (d.user && d.payment.status === "paid") setUser(d.user); }).catch(() => {})}
                >
                  Cek status pembayaran
                </Button>
              </>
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
          </div>
        )}
      </div>
    </div>
  );
}
