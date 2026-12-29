import { useEffect } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth.jsx";
import { connectSocket, disconnectSocket } from "../lib/socket.js";

const linkCls = ({ isActive }) =>
  `flex-1 py-2 rounded-xl text-sm font-medium transition ${
    isActive ? "bg-brand text-white" : "text-neutral-600 hover:bg-neutral-100"
  }`;

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isChat = location.pathname.startsWith("/chat/") || location.pathname.startsWith("/teman/");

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
    <div className="mx-auto flex h-[100dvh] w-full max-w-md flex-col bg-white shadow-xl sm:h-[92vh] sm:my-[4vh] sm:rounded-3xl">
      {!isChat && (
        <header className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-brand text-sm font-bold text-white">
              {(user?.email || user?.username || "A")[0].toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user?.username ? `@${user.username}` : user?.email}</p>
              <p className="text-xs text-neutral-500">{user?.age ? `${user.age} tahun` : ""}</p>
            </div>
          </div>
          <button onClick={doLogout} className="text-xs text-neutral-500 hover:text-red-600">
            Keluar
          </button>
        </header>
      )}

      <main className={`chat-scroll flex-1 min-h-0 ${isChat ? "overflow-hidden" : "overflow-y-auto"}`}>
        <Outlet />
      </main>

      {!isChat && (
        <nav className="flex gap-1 border-t border-neutral-100 p-2">
          <NavLink to="/match" className={linkCls}>
            Anon Chat
          </NavLink>
          <NavLink to="/teman" className={linkCls}>
            Teman
          </NavLink>
          <NavLink to="/profil" className={linkCls}>
            Profil
          </NavLink>
        </nav>
      )}
    </div>
  );
}
