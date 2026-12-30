import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button, EmptyState, PageHeader, Skeleton } from "../components/ui.jsx";

const fmtRupiah = (n) => `Rp${Number(n || 0).toLocaleString("id-ID")}`;
const fmtTime = (ts) =>
  ts ? new Date(ts).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";

const STATUS = {
  pending: { label: "Menunggu", cls: "bg-amber-50 text-amber-700" },
  paid: { label: "Lunas", cls: "bg-green-50 text-green-700" },
  expired: { label: "Dibatalkan", cls: "bg-neutral-100 text-neutral-500" },
  failed: { label: "Gagal", cls: "bg-red-50 text-red-600" },
};

const KIND = {
  topup: "Top-up koin",
  checkin: "Check-in",
  checkin_bonus: "Bonus streak",
  vip: "Tukar VIP",
  referral: "Bonus undangan",
};

export default function Transactions() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("payments");

  const load = () =>
    api("/me/transactions")
      .then(setData)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
  }, []);

  if (!data)
    return (
      <div className="px-5 pt-6">
        <Skeleton h="26px" w="140px" className="mb-5" />
        <Skeleton h="44px" className="mb-3" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} h="68px" className="mb-2" />
        ))}
      </div>
    );

  return (
    <div className="pb-8">
      <PageHeader title="Riwayat" subtitle="Transaksi koin dan VIP" right={
        <Link to="/profil" className="grid h-10 w-10 place-items-center rounded-xl text-neutral-400 hover:bg-neutral-100">
          <Icon.ArrowLeft size={20} />
        </Link>
      } />

      <div className="flex gap-1 px-5 pb-3">
        {[
          ["payments", "Pembayaran"],
          ["coins", "Koin"],
        ].map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`flex-1 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${
              tab === k ? "bg-ink text-white" : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-5">
          <Banner tone="danger" icon={<Icon.X size={16} />}>{error}</Banner>
        </div>
      )}

      {tab === "payments" ? (
        <div className="space-y-2 px-5">
          {data.payments.length === 0 ? (
            <EmptyState
              icon={<Icon.Ticket size={26} />}
              title="Belum ada pembayaran"
              desc="Top-up koin untuk membeli VIP. Transaksi akan tampil di sini."
              action={
                <Link to="/vip" className="block">
                  <Button className="w-full"><Icon.Spark size={17} /> Top-up koin</Button>
                </Link>
              }
            />
          ) : (
            data.payments.map((p) => {
              const st = STATUS[p.status] || STATUS.expired;
              return (
                <button
                  key={p.id}
                  onClick={() => navigate(`/bayar/${encodeURIComponent(p.reference_id)}`)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3 text-left transition hover:bg-neutral-50"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
                    <Icon.Spark size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">{p.coins} koin{p.coins ? "" : ""}</p>
                    <p className="text-[12px] text-neutral-500">
                      {fmtRupiah(p.amount)} · {p.method === "manual" ? "Manual QRIS DANA" : p.method?.toUpperCase()}
                    </p>
                    <p className="text-[11px] text-neutral-400">
                      {p.paid_at ? `Dibayar ${fmtTime(p.paid_at)}` : `Dibuat ${fmtTime(p.created_at)}`}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
                    <Icon.ChevronRight size={16} className="text-neutral-300" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      ) : (
        <ul className="space-y-1.5 px-5">
          {data.coins.length === 0 ? (
            <EmptyState icon={<Icon.Ticket size={26} />} title="Belum ada mutasi koin" desc="Aktivitas koin akan tercatat di sini." />
          ) : (
            data.coins.map((t) => {
              const plus = t.amount > 0;
              return (
                <li key={t.id} className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${plus ? "bg-green-50 text-green-600" : "bg-neutral-100 text-neutral-500"}`}>
                    <Icon.Spark size={17} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{KIND[t.kind] || t.kind}</p>
                    <p className="truncate text-[12px] text-neutral-500">{t.note || "-"}</p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-black ${plus ? "text-green-600" : "text-neutral-500"}`}>
                      {plus ? "+" : ""}{t.amount}
                    </p>
                    <p className="text-[11px] text-neutral-400">{fmtTime(t.created_at)}</p>
                  </div>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
