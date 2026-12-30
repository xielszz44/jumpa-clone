import { Link } from "react-router-dom";
import { Icon } from "./Icons.jsx";

/* ---------- tombol ---------- */
const BTN_BASE =
  "inline-flex items-center justify-center gap-2 font-semibold transition-all duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-2";

const BTN_SIZE = {
  sm: "h-9 px-3.5 text-[13px] rounded-xl",
  md: "h-11 px-4 text-sm rounded-2xl",
  lg: "h-13 px-5 text-[15px] rounded-2xl py-3.5",
  icon: "h-10 w-10 rounded-xl",
};

const BTN_VARIANT = {
  primary: "bg-brand text-white shadow-float hover:bg-brand-600",
  secondary: "bg-white text-ink border border-neutral-200 hover:bg-neutral-50 hover:border-neutral-300",
  ghost: "bg-transparent text-neutral-600 hover:bg-neutral-100 hover:text-ink",
  danger: "bg-red-50 text-red-600 border border-red-100 hover:bg-red-100",
  soft: "bg-brand-50 text-brand hover:bg-brand-100",
  dark: "bg-ink text-white hover:bg-neutral-800",
};

export function Button({ variant = "primary", size = "md", className = "", children, ...props }) {
  return (
    <button
      className={`${BTN_BASE} ${BTN_SIZE[size]} ${BTN_VARIANT[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

/* ---------- input ---------- */
export const inputCls =
  "w-full rounded-2xl border border-neutral-200 bg-white px-4 py-3 text-sm text-ink placeholder:text-neutral-400 outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-100 disabled:bg-neutral-50 disabled:text-neutral-500";

export function Field({ label, hint, children }) {
  return (
    <div>
      <label className="mb-1.5 block text-[13px] font-semibold text-neutral-700">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-xs text-neutral-400">{hint}</p>}
    </div>
  );
}

/* ---------- banner ---------- */
const BANNER = {
  info: "bg-brand-50 text-brand-700 border-brand-100",
  neutral: "bg-neutral-100 text-neutral-600 border-neutral-200",
  danger: "bg-red-50 text-red-600 border-red-100",
  success: "bg-green-50 text-green-700 border-green-100",
};

export function Banner({ tone = "info", icon, className = "", children }) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-[13px] leading-snug animate-fade-up ${BANNER[tone]} ${className}`}
    >
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/* ---------- avatar ---------- */
export function Avatar({ label = "?", size = 40, online, tone = "brand", src, className = "" }) {
  const tones = {
    brand: "bg-gradient-to-br from-brand-400 to-brand-600 text-white",
    neutral: "bg-neutral-100 text-neutral-500",
  };
  return (
    <span className={`relative inline-grid shrink-0 place-items-center rounded-full font-bold ${tones[tone]} ${className}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      <span className="grid h-full w-full place-items-center overflow-hidden rounded-full">
        {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : label}
      </span>
      {online && (
        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-green-500" />
      )}
    </span>
  );
}

/* ---------- header halaman ---------- */
export function PageHeader({ title, subtitle, right }) {
  return (
    <div className="flex items-end justify-between px-5 pb-2 pt-5">
      <div>
        <h1 className="text-[22px] font-black tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-neutral-500">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

/* ---------- empty state ---------- */
export function EmptyState({ icon, title, desc, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center animate-fade-up">
      {icon && (
        <span className="grid h-16 w-16 place-items-center rounded-2xl bg-brand-50 text-brand">{icon}</span>
      )}
      <p className="mt-4 font-bold">{title}</p>
      {desc && <p className="mt-1 max-w-[260px] text-sm leading-relaxed text-neutral-500">{desc}</p>}
      {action && <div className="mt-6 w-full">{action}</div>}
    </div>
  );
}

/* ---------- spinner ---------- */
export function Spinner({ className = "" }) {
  return (
    <span
      className={`inline-block h-5 w-5 animate-spin rounded-full border-2 border-neutral-200 border-t-brand ${className}`}
      aria-label="Memuat"
    />
  );
}

export function PageLoading() {
  return (
    <div className="flex h-full items-center justify-center">
      <Spinner />
    </div>
  );
}

/* ---------- skeleton ---------- */
export function Skeleton({ className = "", h = "14", w = "full" }) {
  return (
    <div
      className={`rounded-xl bg-neutral-100 animate-pulse ${className}`}
      style={{ width: w === "full" ? "100%" : w, height: h }}
    />
  );
}

/* ---------- bottom sheet ---------- */
export function Sheet({ title, subtitle, onClose, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-t-[28px] bg-white p-5 pb-6 shadow-2xl animate-sheet-up safe-bottom"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-neutral-200" />
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black tracking-tight">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-neutral-500">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-neutral-400 hover:bg-neutral-100 hover:text-ink"
            aria-label="Tutup"
          >
            <Icon.X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmSheet({ open, title, subtitle, onConfirm, onClose, message = "Aksi ini tidak dapat diurungkan. Data obrolan, teman, dan relasi pengguna akan dihapus permanen.", confirmLabel = "Ya, hapus" }) {
  if (!open) return null;
  return (
    <Sheet title={title} subtitle={subtitle} onClose={onClose}>
      <div className="space-y-3">
        <div className="bg-red-50 border border-red-100 rounded-xl p-3">
          <p className="text-sm text-red-700">{message}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Batal
          </Button>
          <Button size="sm" variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- header chat (dipakai Anon & Teman) ---------- */
export function ChatTop({ backTo, avatar, title, subtitle, actions }) {
  return (
    <header className="safe-top flex items-center gap-2.5 border-b border-neutral-100 bg-white/90 px-3 py-2.5 backdrop-blur">
      <Link
        to={backTo}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-neutral-500 transition hover:bg-neutral-100 hover:text-ink"
        aria-label="Kembali"
      >
        <Icon.ArrowLeft size={20} />
      </Link>
      {avatar}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold leading-tight">{title}</p>
        <p className="truncate text-xs text-neutral-500">{subtitle}</p>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </header>
  );
}
