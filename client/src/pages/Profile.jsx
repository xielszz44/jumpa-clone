import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import InstallPrompt from "../components/InstallPrompt.jsx";
import PhotoPicker from "../components/PhotoPicker.jsx";
import { PageLoading } from "../components/ui.jsx";

const fmtDate = (ts) =>
  ts ? new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "";

function ListItem({ to, icon, title, sub, badge }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3.5 px-4 py-3.5 transition hover:bg-neutral-50 active:bg-neutral-100"
    >
      <span className="text-brand">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{title}</span>
        {sub && <span className="mt-0.5 block text-xs text-neutral-500">{sub}</span>}
      </span>
      {badge}
      <Icon.ChevronRight size={18} className="text-neutral-300" />
    </Link>
  );
}

export default function Profile() {
  const { user } = useAuth();
  const [vip, setVip] = useState(null);

  useEffect(() => {
    api("/vip").then(setVip).catch(() => {});
  }, []);

  if (!user) return <PageLoading />;

  const displayName = user.display_name || user.username || "Pengguna";
  const handle = user.username ? `@${user.username}` : user.email;

  return (
    <div className="pb-8">
      <div className="px-5 pt-2"><InstallPrompt /></div>
      <header className="flex items-center justify-between px-4 pb-1 pt-4">
        <h1 className="text-[17px] font-bold tracking-tight">Profil</h1>
        <Link
          to="/pengaturan"
          className="grid h-10 w-10 place-items-center rounded-full text-neutral-500 transition hover:bg-neutral-100"
          aria-label="Pengaturan"
        >
          <Icon.Settings size={20} />
        </Link>
      </header>

      <div className="flex flex-col items-center px-6 pb-2 pt-4 text-center animate-fade-up">
        <PhotoPicker size={96} />
        <h2 className="mt-4 text-[22px] font-black tracking-tight">{displayName}</h2>
        <p className="mt-0.5 text-sm text-neutral-500">
          {handle}
          {user.age ? `, ${user.age} tahun` : ""}
        </p>
        {user.bio && <p className="mt-3 max-w-[300px] text-sm leading-relaxed text-neutral-600">{user.bio}</p>}
        <Link
          to="/profil/edit"
          className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-[13px] font-semibold text-ink transition hover:bg-neutral-50"
        >
          <Icon.Camera size={15} />
          Edit profil
        </Link>
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm mx-4 divide-y divide-neutral-100">
        <ListItem
          to="/vip"
          icon={<Icon.Crown size={20} />}
          title="VIP"
          sub={user.vip && user.vip_until ? `Aktif sampai ${fmtDate(user.vip_until)}` : "Antrean cepat, Match Call, filter"}
        />
        <ListItem
          to="/vip"
          icon={<Icon.Gem size={20} />}
          title="Dompet Koin"
          sub={`${vip ? vip.coins : user.coins || 0} koin`}
        />
        <ListItem
          to="/checkin"
          icon={<Icon.Gift size={20} />}
          title="Check-in harian"
          sub={vip && !vip.checked_in_today ? `+${vip.checkin_reward} koin belum diklaim` : `Streak ${user.checkin_streak || 0} hari`}
        />
        <ListItem
          to="/riwayat"
          icon={<Icon.Ticket size={20} />}
          title="Riwayat transaksi"
          sub="Top-up, status, dan mutasi koin"
        />
        <ListItem
          to="/undang"
          icon={<Icon.UserPlus size={20} />}
          title="Undang teman"
          sub="Dapat koin dari teman baru"
        />
      </div>

      <div className="mt-3 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm mx-4 divide-y divide-neutral-100">
        <ListItem to="/pengaturan" icon={<Icon.Settings size={20} />} title="Pengaturan" />
      </div>
    </div>
  );
}
