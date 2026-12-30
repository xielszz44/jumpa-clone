import { useEffect } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth.jsx";
import { connectSocket, disconnectSocket } from "../lib/socket.js";
import { Icon } from "./Icons.jsx";
import { Avatar } from "./ui.jsx";

function NavItem({ to, icon, label }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `group relative flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-semibold transition ${
          isActive ? "text-brand" : "text-neutral-400 hover:text-neutral-600"
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={`grid h-9 w-14 place-items-center rounded-xl transition ${
              isActive ? "bg-brand-50" : "group-hover:bg-neutral-100"
            }`}
          >
            {icon}
          </span>
          {label}
        </>
      )}
    </NavLink>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isChat =
    location.pathname.startsWith("/chat/") || location.pathname.startsWith("/teman/") || location.pathname === "/call" ||
    location.pathname.startsWith("/bayar/") ||
    location.pathname === "/profil/edit" ||
    location.pathname === "/checkin";

  useEffect(() => {
    connectSocket();
    return () => disconnectSocket();
  }, []);

  function doLogout() {
    disconnectSocket();
    logout();
    navigate("/");
  }

  return (
    <div className="app-backdrop flex min-h-full justify-center">
      <div className="mx-auto flex h-[100dvh] w-full max-w-md flex-col overflow-hidden bg-white shadow-soft sm:my-[3vh] sm:h-[94vh] sm:rounded-[32px]">
        {!isChat && (
          <header className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar
                label={(user?.gender_label || user?.email || "A")[0].toUpperCase()}
                src={user?.photo}
                size={38}
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight">
                  {user?.username ? `@${user.username}` : user?.email}
                </p>
                <p className="text-xs text-neutral-500">
                  {user?.gender_label && user?.age ? `${user.gender_label}, ${user.age}` : "Belum lengkap"}
                </p>
              </div>
            </div>
            <button
              onClick={doLogout}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-neutral-500 transition hover:bg-red-50 hover:text-red-600"
            >
              <Icon.Logout size={15} />
              Keluar
            </button>
          </header>
        )}

        <main className={`chat-scroll flex-1 min-h-0 ${isChat ? "overflow-hidden" : "overflow-y-auto"}`}>
          <Outlet />
        </main>

        {!isChat && (
          <nav className="safe-bottom flex gap-0.5 border-t border-neutral-100 bg-white px-1.5 pt-1.5">
            <NavItem to="/match" label="Anon" icon={<Icon.Spark size={20} />} />
            <NavItem to="/dekat" label="Dekat" icon={<Icon.MapPin size={20} />} />
            <NavItem to="/vip" label="VIP" icon={<Icon.Star size={20} />} />
            <NavItem to="/teman" label="Teman" icon={<Icon.Users size={20} />} />
            <NavItem to="/profil" label="Profil" icon={<Icon.User size={20} />} />
          </nav>
        )}
      </div>
    </div>
  );
}
