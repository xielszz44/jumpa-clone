import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, getToken, setToken } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button, Field, PageLoading, inputCls } from "../components/ui.jsx";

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
    if (!confirm("Hapus pengguna ini beserta data chatnya?")) return;
    setBusy(true);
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
        <PageLoading />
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
                  {u.ban_reason && <p className="mt-0.5 text-xs text-red-500">Alasan ban: {u.ban_reason}</p>}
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
                {u.banned_until ? (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(u.id, { ban_clear: true }, "Ban dicabut")}>
                    Buka ban
                  </Button>
                ) : (
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => act(u.id, { ban_days: 7, ban_reason: "Pelanggaran aturan" }, "Banned 7 hari")}>
                    Ban 7 hari
                  </Button>
                )}
                <Button size="sm" variant="ghost" className="text-red-500 hover:bg-red-50" disabled={busy} onClick={() => remove(u.id)}>
                  <Icon.Trash size={14} /> Hapus
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Reports() {
  const [reports, setReports] = useState(null);
  const [msg, setMsg] = useState("");
  const load = () => adminApi("/admin/reports").then((d) => setReports(d.reports)).catch(() => {});
  useEffect(() => { load(); }, []);

  async function dismiss(id) {
    await adminApi(`/admin/reports/${id}`, { method: "DELETE" });
    setMsg("Laporan ditandai selesai.");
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
              <Button size="sm" variant="secondary" className="mt-2.5" onClick={() => dismiss(r.id)}>
                Tandai selesai
              </Button>
            </li>
          ))}
        </ul>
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

      <Banner tone={cfg.payment?.borderpay_configured ? "success" : "danger"} icon={cfg.payment?.borderpay_configured ? <Icon.Check size={16} /> : <Icon.X size={16} />}>
        {cfg.payment?.borderpay_configured
          ? "BorderPay terpasang. Webhook: " + (cfg.payment.webhook_configured ? "siap." : "BORDERPAY_WEBHOOK_TOKEN belum di-set.")
          : "BorderPay belum dikonfigurasi: set BORDERPAY_API_KEY (dan BORDERPAY_WEBHOOK_TOKEN) di environment server."}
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
            <div key={p.id} className="grid grid-cols-[1fr_70px_90px] items-center gap-2">
              <input value={p.label} onChange={(e) => updPlan(p.id, { label: e.target.value })} className={inputCls} />
              <input type="number" min={1} value={p.days} onChange={(e) => updPlan(p.id, { days: Number(e.target.value) })} className={inputCls} title="hari" />
              <input type="number" min={0} value={p.price} onChange={(e) => updPlan(p.id, { price: Number(e.target.value) })} className={inputCls} title="koin" />
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-neutral-400">Kolom: nama · hari · harga koin.</p>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4">
        <h3 className="text-sm font-bold">Paket top-up koin</h3>
        <div className="mt-3 space-y-2.5">
          {cfg.coin_packs.map((p, i) => (
            <div key={p.id} className="grid grid-cols-[1fr_90px_90px] items-center gap-2">
              <span className="text-xs font-semibold text-neutral-500">{p.id}</span>
              <input type="number" min={1} value={p.coins} onChange={(e) => updPack(i, { coins: Number(e.target.value) })} className={inputCls} title="koin" />
              <input type="number" min={0} value={p.price_usd} onChange={(e) => updPack(i, { price_usd: Number(e.target.value) })} className={inputCls} title="USD" />
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-neutral-400">Kolom: id · jumlah koin · harga USD (dikonversi ke rupiah untuk BorderPay).</p>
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
    ["config", "Konfigurasi", <Icon.Settings size={17} />],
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
      <main className="mx-auto max-w-3xl px-4 py-5 pb-16">
        {tab === "dash" && <Dashboard />}
        {tab === "users" && <Users />}
        {tab === "reports" && <Reports />}
        {tab === "config" && <Config />}
      </main>
    </div>
  );
}
