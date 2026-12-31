import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, getToken, setToken } from "../lib/api.js";
import { fileToDataUrl } from "../lib/image.js";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button, ConfirmSheet, Field, PageLoading, Sheet, Skeleton, inputCls } from "../components/ui.jsx";

const ADMIN_KEY = "ngobrolyuk_admin_token";
const getAdminToken = () => localStorage.getItem(ADMIN_KEY);
const setAdminToken = (t) => (t ? localStorage.setItem(ADMIN_KEY, t) : localStorage.removeItem(ADMIN_KEY));

async function adminApi(path, opts = {}) {
  const res = await fetch(`/api${path}`, {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAdminToken() || ""}` },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const fmtTime = (ts) => (ts ? new Date(ts).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-");

function Login({ onDone, configured }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const d = await adminApi("/admin/login", { method: "POST", body: { email, password } });
      setAdminToken(d.token);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-neutral-50 px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl border border-neutral-200 bg-white p-6 shadow-soft">
        <div className="flex items-center gap-2.5">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-white">
            <Icon.Shield size={22} />
          </span>
          <div>
            <h1 className="text-lg font-black tracking-tight">Panel Admin</h1>
            <p className="text-xs text-neutral-500">NgobrolYuk</p>
          </div>
        </div>

        {!configured ? (
          <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-5">
            Panel admin belum dikonfigurasi. Tambahkan variabel <b>ADMIN_EMAIL</b> dan <b>ADMIN_PASSWORD</b> di environment server (Railway).
          </Banner>
        ) : (
          <>
            <div className="mt-5 space-y-3">
              <Field label="Email admin">
                <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" className={inputCls} placeholder="admin@contoh.com" autoComplete="username" />
              </Field>
              <Field label="Password">
                <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" className={inputCls} placeholder="••••••••" autoComplete="current-password" />
              </Field>
            </div>
            {error && <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-3">{error}</Banner>}
            <Button type="submit" size="lg" disabled={busy} className="mt-4 w-full">
              {busy ? "Masuk…" : "Masuk"}
            </Button>
          </>
        )}
        <Link to="/" className="mt-4 block text-center text-xs font-semibold text-neutral-400 hover:text-ink">
          ← Kembali ke NgobrolYuk
        </Link>
      </form>
    </div>
  );
}

const BAN_DURATIONS = [1, 3, 7, 30, 90];
const BAN_REASONS = ["Pelecehan", "Konten seksual", "Penipuan", "Spam", "Di bawah umur"];
const PERMANENT_DAYS = 36500;

const banUntilLabel = (ts) =>
  ts - Date.now() > 3650 * 24 * 3600 * 1000
    ? "permanen"
    : `s/d ${new Date(ts).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;

function BanSheet({ target, onClose, onSubmit }) {
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState("");
  const valid = Number.isInteger(days) && days >= 1 && days <= PERMANENT_DAYS && reason.trim();
  const chip = (active) =>
    `rounded-full border px-3 py-1.5 text-xs font-semibold ${active ? "border-brand bg-brand-50 text-brand" : "border-neutral-200 text-neutral-600"}`;

  return (
    <Sheet title={`Ban ${target.name}`} subtitle="Alasan ini akan terlihat oleh pengguna." onClose={onClose}>
      <p className="mb-2 text-xs font-bold text-neutral-500">Lama ban</p>
      <div className="flex flex-wrap gap-1.5">
        {BAN_DURATIONS.map((d) => (
          <button type="button" key={d} className={chip(days === d)} onClick={() => setDays(d)}>{d} hari</button>
        ))}
        <button type="button" className={chip(days === PERMANENT_DAYS)} onClick={() => setDays(PERMANENT_DAYS)}>Permanen</button>
      </div>
      <input
        type="number" min="1" max={PERMANENT_DAYS} className={`${inputCls} mt-2`} aria-label="Jumlah hari"
        placeholder="Jumlah hari lain" value={days === PERMANENT_DAYS ? "" : days || ""}
        onChange={(e) => setDays(Number(e.target.value))}
      />
      <p className="mb-2 mt-4 text-xs font-bold text-neutral-500">Alasan</p>
      <div className="flex flex-wrap gap-1.5">
        {BAN_REASONS.map((r) => (
          <button type="button" key={r} className={chip(reason === r)} onClick={() => setReason(r)}>{r}</button>
        ))}
      </div>
      <textarea
        rows={3} maxLength={200} className={`${inputCls} mt-2 !h-auto py-2`} aria-label="Alasan ban"
        placeholder="Tulis alasan…" value={reason} onChange={(e) => setReason(e.target.value)}
      />
      <Button variant="danger" className="mt-3 w-full" disabled={!valid} onClick={() => onSubmit(days, reason.trim())}>
        Ban pengguna
      </Button>
    </Sheet>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{label}</p>
      <p className="mt-1 text-2xl font-black tracking-tight">{value}</p>
      {sub && <p className="text-[11px] text-neutral-400">{sub}</p>}
    </div>
  );
}

function Dashboard() {
  const [d, setD] = useState(null);
  useEffect(() => {
    adminApi("/admin/dashboard").then(setD).catch(() => {});
  }, []);
  if (!d) return <PageLoading />;
  return (
    <div className="space-y-4">
      <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Ringkasan</h2>
      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="Pengguna" value={d.users.total} sub={`+${d.users.today} hari ini`} />
        <Stat label="Online" value={d.users.online} sub={`${d.chats.waiting} di antrean`} />
        <Stat label="VIP aktif" value={d.users.vip} sub={`${d.users.banned} dibanned`} />
        <Stat label="Chat aktif" value={d.chats.active_pairs} sub={`${d.chats.today_pairs} sesi hari ini`} />
        <Stat label="Pesan hari ini" value={d.chats.messages_today} sub={`${d.chats.friend_messages_today} pesan teman`} />
        <Stat label="Koin beredar" value={d.economy.coins_in_circulation} sub={`+${d.economy.topup_today} top-up hari ini`} />
        <Stat label="Pembelian VIP" value={d.economy.vip_purchases_today} sub="hari ini (koin)" />
        <Stat label="Laporan" value={d.reports.total} sub={`+${d.reports.today} hari ini`} />
      </div>
    </div>
  );
}

function Users() {
  const [users, setUsers] = useState(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [banTarget, setBanTarget] = useState(null);

  const load = useCallback(() => {
    adminApi(`/admin/users?q=${encodeURIComponent(q)}`)
      .then((d) => setUsers(d.users))
      .catch((e) => setErr(e.message));
  }, [q]);
  useEffect(() => { load(); }, [load]);

  async function act(id, body, label) {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await adminApi(`/admin/users/${id}`, { method: "PATCH", body });
      setMsg(`${label} berhasil.`);
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    setConfirmId(null);
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await adminApi(`/admin/users/${id}`, { method: "DELETE" });
      setMsg("Pengguna dihapus.");
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Pengguna</h2>
      <form onSubmit={(e) => { e.preventDefault(); load(); }} className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} className={inputCls} placeholder="Cari email, username, ID…" />
        <Button type="submit" variant="secondary">Cari</Button>
      </form>
      {msg && <Banner tone="success" icon={<Icon.Check size={16} />}>{msg}</Banner>}
      {err && <Banner tone="danger" icon={<Icon.X size={16} />}>{err}</Banner>}
      {!users ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-neutral-200 bg-white p-3.5">
              <div className="flex items-start gap-3">
                <Skeleton h="40px" w="40px" className="!rounded-full shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton h="13px" w="50%" />
                  <Skeleton h="11px" w="75%" />
                  <Skeleton h="11px" w="60%" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : users.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-400">Tidak ada pengguna.</p>
      ) : (
        <ul className="space-y-2">
          {users.map((u) => (
            <li key={u.id} className="rounded-2xl border border-neutral-200 bg-white p-3.5">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand">
                  {(u.display_name || u.username || u.email || "?")[0].toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {u.display_name || u.username || `#${u.id}`}
                    {u.vip && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">VIP</span>}
                    {u.banned_until && <span className="ml-1.5 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-600">Banned</span>}
                  </p>
                  <p className="truncate text-xs text-neutral-500">{u.email || "-"} · ID #{u.id}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {u.gender === "F" ? "Perempuan" : u.gender === "M" ? "Laki-laki" : "-"}
                    {u.age ? `, ${u.age} th` : ""} · <b className="text-ink">{u.coins} koin</b>
                    {u.vip_until ? ` · VIP s/d ${fmtTime(u.vip_until)}` : ""}
                  </p>
                  {u.banned_until && <p className="mt-0.5 break-words text-xs text-red-500">Ban {banUntilLabel(u.banned_until)} · Alasan: {u.ban_reason || "-"}</p>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(u.id, { coins_delta: 100 }, "Tambah 100 koin")}>
                  +100 koin
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(u.id, { vip_days: 7 }, "Tambah VIP 7 hari")}>
                  +7 VIP
                </Button>
                {u.vip && (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(u.id, { vip_clear: true }, "VIP dicabut")}>
                    Cabut VIP
                  </Button>
                )}
                {u.banned_until && (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(u.id, { ban_clear: true }, "Ban dicabut")}>
                    Buka ban
                  </Button>
                )}
                <Button size="sm" variant="danger" disabled={busy} onClick={() => setBanTarget({ id: u.id, name: u.display_name || u.username || `#${u.id}` })}>
                  {u.banned_until ? "Ubah ban" : "Ban"}
                </Button>
                <Button size="sm" variant="ghost" className="text-red-500 hover:bg-red-50" disabled={busy} onClick={() => setConfirmId(u.id)}>
                  <Icon.Trash size={14} /> Hapus
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {banTarget && (
        <BanSheet
          target={banTarget}
          onClose={() => setBanTarget(null)}
          onSubmit={(days, reason) => {
            setBanTarget(null);
            act(banTarget.id, { ban_days: days, ban_reason: reason }, "Ban");
          }}
        />
      )}
      <ConfirmSheet
        open={confirmId !== null}
        title="Hapus pengguna?"
        subtitle="Data chat, teman, dan relasi ikut terhapus permanen."
        onClose={() => setConfirmId(null)}
        onConfirm={() => confirmId !== null && remove(confirmId)}
      />
    </div>
  );
}

function Reports() {
  const [reports, setReports] = useState(null);
  const [msg, setMsg] = useState("");
  const [selectedReportId, setSelectedReportId] = useState(null);
  const load = () => adminApi("/admin/reports").then((d) => setReports(d.reports)).catch(() => {});
  useEffect(() => { load(); }, []);

  async function dismiss(id) {
    await adminApi(`/admin/reports/${id}`, { method: "DELETE" });
    setMsg("Laporan ditandai selesai.");
    if (selectedReportId === id) setSelectedReportId(null);
    load();
  }

  const [banTarget, setBanTarget] = useState(null);

  async function banReported(id, days, reason) {
    setBanTarget(null);
    try {
      await adminApi(`/admin/users/${id}`, { method: "PATCH", body: { ban_days: days, ban_reason: reason } });
      setMsg(`Pengguna #${id} diban.`);
      load();
    } catch (e) {
      setMsg(`Gagal: ${e.message}`);
    }
  }

  async function deleteReported(report) {
    const id = report?.reported?.id;
    if (!id) return;
    await adminApi(`/admin/users/${id}`, { method: "DELETE" });
    setMsg(`Akun #${id} dihapus.`);
    load();
  }

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Laporan</h2>
      {msg && <Banner tone="success" icon={<Icon.Check size={16} />}>{msg}</Banner>}
      {!reports ? (
        <PageLoading />
      ) : reports.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-400">Belum ada laporan.</p>
      ) : (
        <ul className="space-y-2">
          {reports.map((r) => (
            <li key={r.id} className="rounded-2xl border border-neutral-200 bg-white p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">Laporan #{r.id}</p>
                <span className="text-[11px] text-neutral-400">{fmtTime(r.created_at)}</span>
              </div>
              <p className="mt-1.5 text-xs text-neutral-500">
                Pelapor: <b className="text-ink">{r.reporter.username || r.reporter.email || `#${r.reporter.id}`}</b>
                {" → "}
                Dilaporkan: <b className="text-ink">{r.reported.username || r.reported.email || `#${r.reported.id}`}</b>
              </p>
              <p className="mt-1.5 rounded-xl bg-neutral-50 px-3 py-2 text-[13px] text-neutral-700">
                {r.reason || <span className="text-neutral-400">Tanpa alasan tertulis</span>}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => dismiss(r.id)}>
                  Tandai selesai
                </Button>
                <Button size="sm" variant="danger" onClick={() => r.reported.id && setBanTarget({ id: r.reported.id, name: r.reported.username || r.reported.email || `#${r.reported.id}` })}>
                  Ban Pengguna
                </Button>
                <Button size="sm" variant="danger" onClick={() => deleteReported(r)}>
                  Hapus Akun Pelanggar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {banTarget && (
        <BanSheet target={banTarget} onClose={() => setBanTarget(null)} onSubmit={(days, reason) => banReported(banTarget.id, days, reason)} />
      )}
    </div>
  );
}

function Config() {
  const [cfg, setCfg] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    adminApi("/admin/config").then(setCfg).catch((e) => setErr(e.message));
  }, []);

  if (!cfg) return <PageLoading />;

  const upd = (patch) => setCfg((c) => ({ ...c, ...patch }));
  const updPlan = (id, patch) => upd({ vip_plans: { ...cfg.vip_plans, [id]: { ...cfg.vip_plans[id], ...patch } } });
  const updPack = (i, patch) => upd({ coin_packs: cfg.coin_packs.map((p, idx) => (idx === i ? { ...p, ...patch } : p)) });
  const updFeat = (k, v) => upd({ features: { ...cfg.features, [k]: v } });
  const addPlan = () => {
    let id = "paket";
    let n = 1;
    while (cfg.vip_plans[id]) id = `paket${++n}`;
    upd({ vip_plans: { ...cfg.vip_plans, [id]: { id, label: "Paket Baru", days: 14, price: 1000, price_idr: 15000 } } });
  };
  const removePlan = (id) => {
    if (Object.keys(cfg.vip_plans).length <= 1) { setErr("Minimal harus ada satu paket VIP."); return; }
    const next = { ...cfg.vip_plans };
    delete next[id];
    setErr("");
    upd({ vip_plans: next });
  };
  const addPack = () => {
    upd({
      coin_packs: [
        ...cfg.coin_packs,
        { id: `pack-${Date.now().toString(36)}`, label: "Paket Baru", coins: 300, price_idr: 25000 },
      ],
    });
  };
  const removePack = (i) => {
    if (cfg.coin_packs.length <= 1) { setErr("Minimal harus ada satu paket koin."); return; }
    setErr("");
    upd({ coin_packs: cfg.coin_packs.filter((_, idx) => idx !== i) });
  };

  async function save() {
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      await adminApi("/admin/config", { method: "PUT", body: cfg });
      setMsg("Konfigurasi tersimpan. Perubahan langsung berlaku.");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Konfigurasi</h2>
        <Button size="sm" onClick={save} disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</Button>
      </div>
      {msg && <Banner tone="success" icon={<Icon.Check size={16} />}>{msg}</Banner>}
      {err && <Banner tone="danger" icon={<Icon.X size={16} />}>{err}</Banner>}

      <Banner tone="info" icon={<Icon.Info size={16} />}>
        Pengaturan gateway, mode otomatis/manual, API key, dan QRIS DANA ada di tab <b>Pembayaran</b>.
      </Banner>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Reward check-in harian</h3>
        <input
          type="number"
          min={0}
          value={cfg.checkin_reward}
          onChange={(e) => upd({ checkin_reward: Number(e.target.value) })}
          className={`${inputCls} mt-2`}
        />
        <p className="mt-1 text-xs text-neutral-400">Jumlah koin yang didapat pengguna tiap hari.</p>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Paket VIP (harga dalam koin)</h3>
        <div className="mt-3 space-y-2.5">
          {Object.values(cfg.vip_plans).map((p) => (
            <div key={p.id} className="grid grid-cols-[1fr_56px_72px_84px_34px] items-center gap-2">
              <input value={p.label} onChange={(e) => updPlan(p.id, { label: e.target.value })} className={inputCls} placeholder="Nama paket" />
              <input type="number" min={1} value={p.days} onChange={(e) => updPlan(p.id, { days: Number(e.target.value) })} className={inputCls} title="hari" />
              <input type="number" min={0} value={p.price} onChange={(e) => updPlan(p.id, { price: Number(e.target.value) })} className={inputCls} title="harga koin" placeholder="koin" />
              <input type="number" min={1000} step={1000} value={p.price_idr || ""} onChange={(e) => updPlan(p.id, { price_idr: Number(e.target.value) })} className={inputCls} title="Harga rupiah (referensi)" placeholder="Rp" />
              <button
                type="button"
                onClick={() => removePlan(p.id)}
                className="grid h-9 w-9 place-items-center rounded-xl text-red-500 transition hover:bg-red-50"
                title="Hapus paket"
                aria-label="Hapus paket"
              >
                <Icon.Trash size={15} />
              </button>
            </div>
          ))}
        </div>
        <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={addPlan}>
          <Icon.UserPlus size={14} /> Tambah paket VIP
        </Button>
        <p className="mt-1.5 text-xs text-neutral-400">Kolom: nama · hari · harga koin · harga rupiah (referensi).</p>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Paket top-up koin</h3>
        <div className="mt-3 space-y-2.5">
          {cfg.coin_packs.map((p, i) => (
            <div key={p.id + i} className="grid grid-cols-[1fr_72px_78px_34px] items-center gap-2">
              <input value={p.label || ""} onChange={(e) => updPack(i, { label: e.target.value })} className={inputCls} placeholder="Nama paket" />
              <input type="number" min={1} value={p.coins} onChange={(e) => updPack(i, { coins: Number(e.target.value) })} className={inputCls} title="koin" />
              <input type="number" min={1000} step={500} value={p.price_idr || ""} onChange={(e) => updPack(i, { price_idr: Number(e.target.value) })} className={inputCls} title="Harga rupiah" placeholder="Rp" />
              <button
                type="button"
                onClick={() => removePack(i)}
                className="grid h-9 w-9 place-items-center rounded-xl text-red-500 transition hover:bg-red-50"
                title="Hapus paket"
                aria-label="Hapus paket"
              >
                <Icon.Trash size={15} />
              </button>
            </div>
          ))}
        </div>
        <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={addPack}>
          <Icon.UserPlus size={14} /> Tambah paket koin
        </Button>
        <p className="mt-1.5 text-xs text-neutral-400">Kolom: nama · jumlah koin · harga rupiah (Rp). Tekan simpan agar berlaku.</p>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Fitur</h3>
        <div className="mt-3 space-y-2">
          {[
            ["match_call", "Match Call (khusus VIP)"],
            ["filter", "Filter pasangan (khusus VIP)"],
            ["photo", "Upload foto profil"],
            ["image_chat", "Kirim gambar di chat teman"],
            ["demo_login", "Login demo (hanya jika ALLOW_DEMO_LOGIN=true)"],
          ].map(([k, label]) => (
            <label key={k} className="flex items-center justify-between gap-3 rounded-xl bg-neutral-50 px-3 py-2.5 text-sm">
              <span>{label}</span>
              <input type="checkbox" checked={!!cfg.features[k]} onChange={(e) => updFeat(k, e.target.checked)} className="h-4 w-4 accent-brand" />
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Nama & tagline aplikasi</h3>
        <input value={cfg.app.name} onChange={(e) => upd({ app: { ...cfg.app, name: e.target.value } })} className={`${inputCls} mt-2`} />
        <input value={cfg.app.tagline} onChange={(e) => upd({ app: { ...cfg.app, tagline: e.target.value } })} className={`${inputCls} mt-2`} />
      </section>

      <Button size="lg" onClick={save} disabled={busy} className="w-full">{busy ? "Menyimpan…" : "Simpan konfigurasi"}</Button>
    </div>
  );
}


function PaymentConfig() {
  const [p, setP] = useState(null);
  const [form, setForm] = useState({});
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [testMsg, setTestMsg] = useState("");
  const fileRef = useRef(null);

  const load = useCallback(() => {
    adminApi("/admin/config")
      .then((d) => {
        setP(d.payment);
        setForm({ ...d.payment, api_key: "", webhook_token: "", manual_qris_image: "" });
      })
      .catch((e) => setErr(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!p) return <PageLoading />;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  async function pickQris(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const dataUrl = await fileToDataUrl(f, { maxDim: 900, quality: 0.85 });
      set({ manual_qris_image: dataUrl });
      setErr("");
    } catch (er) {
      setErr(er.message);
    }
  }

  async function save() {
    setBusy(true);
    setMsg("");
    setErr("");
    setTestMsg("");
    try {
      const body = {
        gateway: form.gateway,
        mode: form.mode,
        manual_enabled: !!form.manual_enabled,
        methods: form.methods,
                manual_note: form.manual_note || "",
        manual_dana: form.manual_dana || "",
        manual_merchant: form.manual_merchant || "",
      };
      if (form.api_key) body.api_key = form.api_key;
      if (form.webhook_token) body.webhook_token = form.webhook_token;
      if (form.manual_qris_image) body.manual_qris_image = form.manual_qris_image;
      const d = await adminApi("/admin/payment", { method: "PUT", body });
      setP(d.payment);
      setForm({ ...d.payment, api_key: "", webhook_token: "", manual_qris_image: "" });
      setMsg("Pengaturan pembayaran tersimpan dan langsung berlaku.");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function clearKey(field) {
    if (!confirm("Hapus data ini dari server?")) return;
    setBusy(true);
    try {
      const d = await adminApi("/admin/payment", { method: "PUT", body: { [field]: "" , [`${field}_clear`]: true } });
      setP(d.payment);
      setMsg("Dihapus.");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function testKey() {
    setBusy(true);
    setTestMsg("");
    setErr("");
    try {
      const d = await adminApi("/admin/payment/test", { method: "POST", body: { api_key: form.api_key || "" } });
      setTestMsg(d.message);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const isManual = form.gateway === "manual" || form.mode === "manual";

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Pembayaran</h2>
        <Button size="sm" onClick={save} disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</Button>
      </div>
      {msg && <Banner tone="success" icon={<Icon.Check size={16} />}>{msg}</Banner>}
      {err && <Banner tone="danger" icon={<Icon.X size={16} />}>{err}</Banner>}

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Mode pembayaran</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => set({ gateway: "borderpay", mode: "auto" })}
            className={`rounded-2xl border-2 p-3 text-left transition ${form.gateway === "borderpay" && form.mode === "auto" ? "border-brand bg-brand-50" : "border-neutral-200 hover:border-neutral-300"}`}
          >
            <p className="text-sm font-bold">Otomatis (BorderPay)</p>
            <p className="mt-0.5 text-xs text-neutral-500">QRIS / VA otomatis, koin masuk setelah lunas via webhook.</p>
          </button>
          <button
            type="button"
            onClick={() => set({ gateway: "manual", mode: "manual" })}
            className={`rounded-2xl border-2 p-3 text-left transition ${form.gateway === "manual" ? "border-brand bg-brand-50" : "border-neutral-200 hover:border-neutral-300"}`}
          >
            <p className="text-sm font-bold">Manual (QRIS DANA)</p>
            <p className="mt-0.5 text-xs text-neutral-500">Pengguna scan QRIS DANA lalu kirim bukti transfer; admin verifikasi.</p>
          </button>
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-neutral-50 px-3 py-2.5 text-sm">
          <span>Izinkan konfirmasi manual saat gateway otomatis (fallback)</span>
          <input type="checkbox" checked={!!form.manual_enabled} onChange={(e) => set({ manual_enabled: e.target.checked })} className="h-4 w-4 accent-brand" />
        </label>
      </section>

      {isManual && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-4">
          <h3 className="text-sm font-bold">Info pembayaran manual</h3>
          <div className="mt-3 space-y-3">
            <Field label="Nomor / akun DANA">
              <input value={form.manual_dana || ""} onChange={(e) => set({ manual_dana: e.target.value })} className={inputCls} placeholder="0812xxxxxxxx" />
            </Field>
            <Field label="Nama merchant / penerima">
              <input value={form.manual_merchant || ""} onChange={(e) => set({ manual_merchant: e.target.value })} className={inputCls} placeholder="NgobrolYuk Store" />
            </Field>
            <Field label="Gambar QRIS DANA" hint="Upload screenshot QRIS dari aplikasi DANA Merchant. Ditampilkan ke pengguna saat membayar.">
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickQris} />
              {form.manual_qris_image ? (
                <div className="flex items-start gap-3">
                  <img src={form.manual_qris_image} alt="QRIS DANA" className="h-32 w-32 rounded-2xl border border-neutral-200 object-contain" />
                  <Button type="button" size="sm" variant="ghost" onClick={() => set({ manual_qris_image: "" })}>Batal</Button>
                </div>
              ) : p.manual_qris_image ? (
                <div className="flex items-start gap-3">
                  <img src={p.manual_qris_image} alt="QRIS DANA tersimpan" className="h-32 w-32 rounded-2xl border border-neutral-200 object-contain" />
                  <div className="grid gap-1.5">
                    <Button type="button" size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>Ganti gambar</Button>
                    <Button type="button" size="sm" variant="ghost" className="text-red-500" onClick={() => clearKey("manual_qris_image")}>Hapus</Button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => fileRef.current?.click()} className="flex w-full flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-neutral-300 bg-neutral-50 px-4 py-5 text-neutral-500 hover:border-brand hover:text-brand">
                  <Icon.Image size={22} />
                  <span className="text-xs font-semibold">Pilih gambar QRIS</span>
                </button>
              )}
            </Field>
            <Field label="Catatan / instruksi untuk pengguna">
              <textarea value={form.manual_note || ""} onChange={(e) => set({ manual_note: e.target.value })} rows={3} className={inputCls} placeholder="Scan QRIS DANA di atas, lalu unggah bukti transfer. Koin masuk setelah diverifikasi admin." />
            </Field>
          </div>
        </section>
      )}

      {!isManual && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-4">
          <h3 className="text-sm font-bold">BorderPay (otomatis)</h3>
          <div className="mt-3 space-y-3">
            <Field label="API key" hint={p.borderpay_key_set ? `Tersimpan: ${p.borderpay_key_hint} (${p.borderpay_key_is_test ? "test/sandbox" : "live"}). Isi hanya jika ingin mengganti.` : "Belum ada. Format: bp_live_… atau bp_test_…"}>
              <input value={form.api_key || ""} onChange={(e) => set({ api_key: e.target.value })} className={inputCls} placeholder="bp_live_..." autoComplete="off" />
            </Field>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" variant="secondary" onClick={testKey} disabled={busy}>Uji API key</Button>
              {p.borderpay_key_set && <Button type="button" size="sm" variant="ghost" className="text-red-500" onClick={() => clearKey("api_key")} disabled={busy}>Hapus API key</Button>}
            </div>
            {testMsg && <Banner tone="success" icon={<Icon.Check size={16} />}>{testMsg}</Banner>}
            <Field label="Token webhook" hint={p.webhook_token_set ? "Tersimpan. Isi hanya jika ingin mengganti." : "Belum ada. Format: bpt_…"}>
              <input value={form.webhook_token || ""} onChange={(e) => set({ webhook_token: e.target.value })} className={inputCls} placeholder="bpt_..." autoComplete="off" />
            </Field>
            {p.webhook_token_set && <Button type="button" size="sm" variant="ghost" className="text-red-500" onClick={() => clearKey("webhook_token")} disabled={busy}>Hapus token webhook</Button>}
            <Field label="URL webhook (tempel di dashboard BorderPay)">
              <input readOnly value={p.webhook_url} onFocus={(e) => e.target.select()} className={inputCls} />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex items-center justify-between gap-3 rounded-xl bg-neutral-50 px-3 py-2.5 text-sm">
                <span>QRIS</span>
                <input type="checkbox" checked={!!form.methods?.qris} onChange={(e) => set({ methods: { ...form.methods, qris: e.target.checked } })} className="h-4 w-4 accent-brand" />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl bg-neutral-50 px-3 py-2.5 text-sm">
                <span>Virtual Account (min Rp10.000)</span>
                <input type="checkbox" checked={!!form.methods?.va} onChange={(e) => set({ methods: { ...form.methods, va: e.target.checked } })} className="h-4 w-4 accent-brand" />
              </label>
            </div>
            <p className="text-xs text-neutral-400">Harga paket koin dan VIP sudah dalam Rupiah — atur di tab Konfigurasi.</p>
          </div>
        </section>
      )}

      <Button size="lg" onClick={save} disabled={busy} className="w-full">{busy ? "Menyimpan…" : "Simpan pengaturan pembayaran"}</Button>
    </div>
  );
}

function Payments() {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);

  const load = useCallback(() => {
    adminApi("/admin/payments").then((d) => setRows(d.payments)).catch((e) => setErr(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(id, action, label) {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await adminApi(`/admin/payments/${id}/${action}`, { method: "POST", body: action === "reject" ? { reason: "Bukti transfer tidak valid / nominal tidak sesuai." } : {} });
      setMsg(`${label} berhasil.`);
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!rows) return <PageLoading />;

  const pendingProof = rows.filter((r) => r.status === "pending" && r.proof_url);
  const badge = (st) =>
    st === "paid" ? "bg-green-100 text-green-700" : st === "pending" ? "bg-amber-100 text-amber-700" : "bg-neutral-200 text-neutral-600";

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Transaksi</h2>
      {pendingProof.length > 0 && (
        <Banner tone="info" icon={<Icon.Clock size={16} />}>
          <b>{pendingProof.length} bukti transfer</b> menunggu verifikasi.
        </Banner>
      )}
      {msg && <Banner tone="success" icon={<Icon.Check size={16} />}>{msg}</Banner>}
      {err && <Banner tone="danger" icon={<Icon.X size={16} />}>{err}</Banner>}
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-400">Belum ada transaksi.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className={`rounded-2xl border bg-white p-3.5 ${r.status === "pending" && r.proof_url ? "border-brand" : "border-neutral-200"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{r.user.username || r.user.email || `#${r.user.id}`}</p>
                  <p className="truncate text-[11px] text-neutral-400">{r.reference_id}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${badge(r.status)}`}>{r.status}</span>
              </div>
              <p className="mt-1.5 text-xs text-neutral-600">
                <b className="text-ink">Rp{Number(r.amount).toLocaleString("id-ID")}</b> · {r.coins} koin · {r.method === "manual" ? "Manual" : "BorderPay"} · {fmtTime(r.created_at)}
              </p>
              {r.proof_url && (
                <div className="mt-2.5 flex items-center gap-3 rounded-xl bg-neutral-50 p-2">
                  <button type="button" onClick={() => setPreview(r.proof_url)} className="shrink-0">
                    <img src={r.proof_url} alt="Bukti transfer" className="h-16 w-16 rounded-lg border border-neutral-200 object-cover" />
                  </button>
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-semibold">Bukti transfer</p>
                    {r.proof_note && <p className="truncate text-neutral-500">{r.proof_note}</p>}
                    <p className="text-[11px] text-neutral-400">Dikirim {fmtTime(r.proof_uploaded_at)} · ketuk untuk perbesar</p>
                  </div>
                </div>
              )}
              {r.reject_reason && r.status !== "paid" && (
                <p className="mt-1.5 text-xs text-red-500">Ditolak: {r.reject_reason}</p>
              )}
              {r.status !== "paid" && r.status !== "expired" && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {r.proof_url && (
                    <Button size="sm" disabled={busy} onClick={() => act(r.id, "confirm", "Konfirmasi & kreditkan koin")}>
                      <Icon.Check size={14} /> Konfirmasi & kirim koin
                    </Button>
                  )}
                  {r.proof_url && (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(r.id, "reject", "Tolak bukti")}>
                      Tolak bukti
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-red-500" disabled={busy} onClick={() => act(r.id, "cancel", "Batalkan")}>
                    Batalkan
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {preview && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => setPreview(null)}>
          <img src={preview} alt="Bukti transfer" className="max-h-[88vh] max-w-full rounded-2xl bg-white object-contain" />
        </div>
      )}
    </div>
  );
}

function Security() {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [rep, setRep] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState(null);

  const loadLogs = useCallback(() => {
    adminApi("/admin/logs").then(setLogs).catch(() => {});
  }, []);
  useEffect(() => { loadLogs(); }, [loadLogs]);

  async function submit(e) {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (next !== rep) return setErr("Konfirmasi password baru tidak sama.");
    setBusy(true);
    try {
      const d = await adminApi("/admin/password", { method: "POST", body: { current_password: cur, new_password: next } });
      setMsg(d.message);
      setCur("");
      setNext("");
      setRep("");
      loadLogs();
    } catch (er) {
      setErr(er.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Keamanan</h2>
      <form onSubmit={submit} className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Ganti password admin</h3>
        <p className="mt-1 text-xs text-neutral-400">Minimal 10 karakter, mengandung huruf dan angka. Semua sesi admin lain otomatis keluar.</p>
        <div className="mt-3 space-y-3">
          <Field label="Password saat ini">
            <input type="password" value={cur} onChange={(e) => setCur(e.target.value)} className={inputCls} autoComplete="current-password" />
          </Field>
          <Field label="Password baru">
            <input type="password" value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} autoComplete="new-password" />
          </Field>
          <Field label="Ulangi password baru">
            <input type="password" value={rep} onChange={(e) => setRep(e.target.value)} className={inputCls} autoComplete="new-password" />
          </Field>
        </div>
        {msg && <Banner tone="success" icon={<Icon.Check size={16} />} className="mt-3">{msg}</Banner>}
        {err && <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-3">{err}</Banner>}
        <Button type="submit" className="mt-4 w-full" disabled={busy}>{busy ? "Menyimpan…" : "Ganti password"}</Button>
      </form>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Log aktivitas admin</h3>
        {!logs ? (
          <PageLoading />
        ) : (
          <>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Login terbaru</p>
            <ul className="mt-1.5 space-y-1.5">
              {logs.logins.slice(0, 15).map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-xs">
                  <span className="min-w-0 truncate">
                    <b className={l.action === "login_ok" ? "text-green-600" : "text-red-500"}>{l.action === "login_ok" ? "Berhasil" : "Gagal"}</b>{" "}
                    · {l.email || "-"} · {l.ip || "-"} {l.detail ? `· ${l.detail}` : ""}
                  </span>
                  <span className="shrink-0 text-[11px] text-neutral-400">{fmtTime(l.created_at)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Aksi admin terbaru</p>
            <ul className="mt-1.5 space-y-1.5">
              {logs.audit.slice(0, 20).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-xs">
                  <span className="min-w-0 truncate"><b>{a.action}</b>{a.detail ? ` · ${a.detail}` : ""}</span>
                  <span className="shrink-0 text-[11px] text-neutral-400">{fmtTime(a.created_at)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function AdminPushToggle() {
  const [state, setState] = useState({ loaded: false, enabled: false, subscribed: false, publicKey: "", busy: false, msg: "", err: "" });

  useEffect(() => {
    adminApi("/admin/push/status")
      .then(async (d) => {
        let subscribed = d.subscribed;
        if (d.enabled && "serviceWorker" in navigator && "PushManager" in window) {
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.getSubscription();
          subscribed = !!sub;
        }
        setState((s) => ({ ...s, loaded: true, enabled: d.enabled, subscribed, publicKey: d.public_key || "" }));
      })
      .catch(() => setState((s) => ({ ...s, loaded: true })));
  }, []);

  async function toggle() {
    const { subscribed, publicKey } = state;
    setState((s) => ({ ...s, busy: true, msg: "", err: "" }));
    try {
      if (!("serviceWorker" in navigator) || typeof Notification === "undefined") {
        throw new Error("Browser ini tidak mendukung notifikasi push.");
      }
      if (!publicKey) throw new Error("Web Push belum aktif di server.");
      let registered = false;
      if (subscribed) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await adminApi("/admin/push/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => {});
          await sub.unsubscribe();
        }
      } else {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") throw new Error("Izin notifikasi ditolak. Aktifkan dari pengaturan browser.");
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
          });
        }
        await adminApi("/admin/push/subscribe", { method: "POST", body: { subscription: sub.toJSON() } });
        registered = true;
      }
      setState((s) => ({ ...s, subscribed: !subscribed, msg: registered ? "Notifikasi owner aktif di perangkat ini." : "Notifikasi owner dimatikan." }));
    } catch (e) {
      setState((s) => ({ ...s, err: e.message }));
    } finally {
      setState((s) => ({ ...s, busy: false }));
    }
  }

  if (!state.loaded || !state.enabled) return null;
  return (
    <div className="mx-auto max-w-3xl px-4 pb-2">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[12px]">
        <span className="flex-1 font-semibold text-neutral-600">
          Notifikasi transaksi ke perangkat ini: {state.subscribed ? "aktif" : "mati"}
        </span>
        <Button size="sm" variant={state.subscribed ? "secondary" : "primary"} onClick={toggle} disabled={state.busy}>
          {state.busy ? "Memproses…" : state.subscribed ? "Matikan" : "Aktifkan notifikasi"}
        </Button>
        {state.msg && <span className="w-full text-emerald-600">{state.msg}</span>}
        {state.err && <span className="w-full text-red-600">{state.err}</span>}
      </div>
    </div>
  );
}

function Coupons() {
  const [rows, setRows] = useState(null);
  const [form, setForm] = useState({ code: "", kind: "percent", value: 10, max_uses: 0, min_amount: 0 });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => adminApi("/admin/coupons").then((d) => setRows(d.coupons)).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function create(e) {
    e.preventDefault();
    setBusy(true); setMsg(""); setErr("");
    try {
      await adminApi("/admin/coupons", { method: "POST", body: form });
      setMsg(`Kupon ${form.code.toUpperCase()} dibuat.`);
      setForm({ code: "", kind: "percent", value: 10, max_uses: 0, min_amount: 0 });
      load();
    } catch (er) { setErr(er.message); } finally { setBusy(false); }
  }
  async function toggle(c) {
    await adminApi(`/admin/coupons/${c.id}`, { method: "PATCH", body: { active: !c.active } }).catch((e) => setErr(e.message));
    load();
  }
  async function remove(c) {
    await adminApi(`/admin/coupons/${c.id}`, { method: "DELETE" }).catch((e) => setErr(e.message));
    load();
  }

  return (
    <div className="space-y-4">
      <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Kupon diskon</h2>
      {msg && <Banner tone="success" icon={<Icon.Check size={16} />}>{msg}</Banner>}
      {err && <Banner tone="danger" icon={<Icon.X size={16} />}>{err}</Banner>}
      <form onSubmit={create} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Buat kupon</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className={inputCls} placeholder="KODE (mis. HEMAT20)" />
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className={inputCls}>
            <option value="percent">Diskon %</option>
            <option value="fixed">Potongan Rp</option>
          </select>
          <input type="number" min={1} value={form.value} onChange={(e) => setForm({ ...form, value: Number(e.target.value) })} className={inputCls} placeholder={form.kind === "percent" ? "Persen (1-90)" : "Nominal Rp"} />
          <input type="number" min={0} value={form.max_uses} onChange={(e) => setForm({ ...form, max_uses: Number(e.target.value) })} className={inputCls} placeholder="Maks pemakaian (0 = tak terbatas)" />
        </div>
        <Button type="submit" size="sm" disabled={busy || !form.code.trim()}>{busy ? "Menyimpan…" : "Buat kupon"}</Button>
      </form>
      {!rows ? <PageLoading /> : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-neutral-400">Belum ada kupon.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm font-bold">{c.code}</p>
                <p className="text-xs text-neutral-500">
                  {c.kind === "percent" ? `${c.value}%` : `Rp${Number(c.value).toLocaleString("id-ID")}`} · dipakai {c.used_count}{c.max_uses ? `/${c.max_uses}` : ""} · {c.active ? "aktif" : "nonaktif"}
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => toggle(c)}>{c.active ? "Nonaktifkan" : "Aktifkan"}</Button>
              <Button size="sm" variant="danger" onClick={() => remove(c)}>Hapus</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function System() {
  const [backups, setBackups] = useState(null);
  const [errors, setErrors] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    adminApi("/admin/backups").then((d) => setBackups(d.backups)).catch((e) => setErr(e.message));
    adminApi("/admin/client-errors").then((d) => setErrors(d.errors)).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  async function backup() {
    setBusy(true); setMsg(""); setErr("");
    try {
      const d = await adminApi("/admin/backup", { method: "POST" });
      setMsg(`Backup dibuat: ${d.backup.filename}`);
      load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function download(b) {
    try {
      const res = await fetch(`/api/admin/backups/${b.id}/download`, { headers: { Authorization: `Bearer ${getAdminToken()}` } });
      if (!res.ok) throw new Error("Gagal mengunduh backup.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = b.filename; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { setErr(e.message); }
  }
  async function clearErrors() {
    await adminApi("/admin/client-errors", { method: "DELETE" }).catch(() => {});
    load();
  }

  return (
    <div className="space-y-4">
      <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Sistem</h2>
      {msg && <Banner tone="success" icon={<Icon.Check size={16} />}>{msg}</Banner>}
      {err && <Banner tone="danger" icon={<Icon.X size={16} />}>{err}</Banner>}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Backup database</h3>
          <Button size="sm" onClick={backup} disabled={busy}>{busy ? "Membuat…" : "Backup sekarang"}</Button>
        </div>
        <p className="mt-1 text-xs text-neutral-500">Backup otomatis harian; 14 backup terakhir disimpan.</p>
        {!backups ? <PageLoading /> : (
          <ul className="mt-3 divide-y divide-neutral-100">
            {backups.map((b) => (
              <li key={b.id} className="flex items-center gap-2 py-2 text-xs">
                <span className="flex-1 truncate font-mono">{b.filename}</span>
                <span className="text-neutral-400">{Math.round(b.size / 1024)} KB</span>
                <Button size="sm" variant="secondary" onClick={() => download(b)}>Unduh</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Error klien</h3>
          <Button size="sm" variant="secondary" onClick={clearErrors}>Bersihkan</Button>
        </div>
        {!errors ? <PageLoading /> : errors.length === 0 ? (
          <p className="py-4 text-center text-xs text-neutral-400">Tidak ada error.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {errors.slice(0, 20).map((e) => (
              <li key={e.id} className="rounded-xl bg-neutral-50 p-2 text-xs">
                <p className="font-semibold text-red-600">{e.message}</p>
                <p className="text-neutral-400">{e.page} · {fmtTime(e.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function Admin() {
  const [configured, setConfigured] = useState(null);
  const [authed, setAuthed] = useState(!!getAdminToken());
  const [tab, setTab] = useState("dash");

  useEffect(() => {
    api("/admin/status").then((d) => setConfigured(d.configured)).catch(() => setConfigured(false));
  }, []);

  useEffect(() => {
    if (!authed) return;
    adminApi("/admin/dashboard").catch((e) => {
      if (e.status === 401) { setAdminToken(null); setAuthed(false); }
    });
  }, [authed]);

  if (configured === null) return <div className="grid min-h-full place-items-center"><PageLoading /></div>;
  if (!authed) return <Login configured={configured} onDone={() => setAuthed(true)} />;

  const TABS = [
    ["dash", "Ringkasan", <Icon.Spark size={17} />],
    ["users", "Pengguna", <Icon.Users size={17} />],
    ["reports", "Laporan", <Icon.Flag size={17} />],
    ["payments", "Transaksi", <Icon.Gem size={17} />],
    ["config", "Paket & Fitur", <Icon.Sliders size={17} />],
    ["payment", "Pembayaran", <Icon.Gift size={17} />],
    ["coupons", "Kupon", <Icon.Ticket size={17} />],
    ["system", "Sistem", <Icon.Settings size={17} />],
    ["security", "Keamanan", <Icon.Lock size={17} />],
  ];

  return (
    <div className="min-h-full bg-neutral-50">
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-2.5 px-4 py-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-white">
            <Icon.Shield size={18} />
          </span>
          <div className="flex-1">
            <p className="text-sm font-black leading-tight">Panel Admin</p>
            <p className="text-[11px] text-neutral-500">NgobrolYuk</p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => { setAdminToken(null); setAuthed(false); }}
          >
            <Icon.Logout size={15} /> Keluar
          </Button>
        </div>
        <nav className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-4 pb-2">
          {TABS.map(([k, label, icon]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-semibold transition ${
                tab === k ? "bg-ink text-white" : "text-neutral-500 hover:bg-neutral-100"
              }`}
            >
              {icon} {label}
            </button>
          ))}
        </nav>
      </header>
      <div className="pt-3"><AdminPushToggle /></div>
      <main className="mx-auto max-w-3xl px-4 py-5 pb-16">
        {tab === "dash" && <Dashboard />}
        {tab === "users" && <Users />}
        {tab === "reports" && <Reports />}
        {tab === "payments" && <Payments />}
        {tab === "config" && <Config />}
        {tab === "payment" && <PaymentConfig />}
        {tab === "coupons" && <Coupons />}
        {tab === "system" && <System />}
        {tab === "security" && <Security />}
      </main>
    </div>
  );
}
