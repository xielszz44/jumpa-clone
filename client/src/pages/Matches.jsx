import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";

function fmtTime(ts) {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "baru saja";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} menit lalu`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3600_000)} jam lalu`;
  return new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

export default function Matches() {
  const [state, setState] = useState(null);
  const [friends, setFriends] = useState([]);

  useEffect(() => {
    Promise.all([api("/anon/state"), api("/friends")])
      .then(([s, f]) => {
        setState(s);
        setFriends(f.friends);
      })
      .catch(() => {});
  }, []);

  if (!state) return <div className="p-8 text-center text-neutral-500">Memuat…</div>;

  const hasActive = state.state === "matched";

  return (
    <div className="p-5">
      <h1 className="text-xl font-black">Obrolan</h1>

      {hasActive ? (
        <Link to="/match" className="mt-4 flex items-center gap-3 rounded-2xl border border-brand/30 bg-brand/5 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-brand text-white">💬</span>
          <div className="flex-1">
            <p className="font-semibold">{state.pair.partner.label}</p>
            <p className="text-xs text-neutral-500">Chat anonim sedang berjalan</p>
          </div>
          <span className="text-brand">→</span>
        </Link>
      ) : (
        <p className="mt-2 text-sm text-neutral-600">
          Chat anonim hanya berlangsung selama sesi. Kalau cocok, ajak berteman sebelum chat berakhir.
        </p>
      )}

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-neutral-500">Teman ({friends.length})</h2>
      {friends.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500">
          Belum ada teman. Mulai Anon Chat, lalu tekan <b>Tambah teman</b> setelah ngobrol lebih dari 1 menit.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-100">
          {friends.map((f) => (
            <li key={f.user_id}>
              <Link to={`/teman/${f.user_id}`} className="flex items-center gap-3 py-3 hover:bg-neutral-50">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-neutral-200 text-lg">👤</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    Teman {f.online ? <span className="text-xs font-normal text-green-600">● online</span> : null}
                  </p>
                  <p className="truncate text-sm text-neutral-500">
                    {f.last_message ? `${f.last_message.mine ? "Kamu: " : ""}${f.last_message.body}` : "Belum ada pesan"}
                  </p>
                </div>
                {f.unread_count > 0 && (
                  <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-white">{f.unread_count}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Link to="/match" className="mt-8 block rounded-2xl bg-brand py-4 text-center font-semibold text-white">
        Mulai Anon Chat
      </Link>
    </div>
  );
}
