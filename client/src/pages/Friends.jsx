import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { connectSocket } from "../lib/socket.js";

export default function Friends() {
  const [friends, setFriends] = useState(null);

  useEffect(() => {
    const load = () => api("/friends").then((d) => setFriends(d.friends)).catch(() => {});
    load();
    const s = connectSocket();
    const onMsg = () => load();
    const onRemoved = () => load();
    s.on("friend:message", onMsg);
    s.on("friend:removed", onRemoved);
    return () => {
      s.off("friend:message", onMsg);
      s.off("friend:removed", onRemoved);
    };
  }, []);

  if (friends === null) return <div className="p-8 text-center text-neutral-500">Memuat…</div>;

  return (
    <div className="p-5">
      <h1 className="text-xl font-black">Teman</h1>

      {friends.length === 0 ? (
        <>
          <div className="mt-10 text-center">
            <span className="text-5xl">🤝</span>
            <p className="mt-3 font-semibold">Belum ada teman</p>
            <p className="mt-1 text-sm text-neutral-600">
              Mulai Anon Chat. Kalau ngobrolnya cocok, tekan <b>Tambah teman</b> selama chat masih berjalan.
            </p>
          </div>
          <Link to="/match" className="mt-8 block rounded-2xl bg-brand py-4 text-center font-semibold text-white">
            Mulai Anon Chat
          </Link>
        </>
      ) : (
        <ul className="mt-4 divide-y divide-neutral-100">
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
    </div>
  );
}
