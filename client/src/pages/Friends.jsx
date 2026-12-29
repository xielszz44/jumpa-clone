import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { connectSocket } from "../lib/socket.js";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Button, EmptyState, PageHeader, PageLoading } from "../components/ui.jsx";

function fmtTime(ts) {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "baru saja";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} menit lalu`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3600_000)} jam lalu`;
  return new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

export default function Friends() {
  const [friends, setFriends] = useState(null);

  useEffect(() => {
    const load = () => api("/friends").then((d) => setFriends(d.friends)).catch(() => {});
    load();
    const s = connectSocket();
    const onMsg = () => load();
    const onRemoved = () => load();
    const onCreated = () => load();
    s.on("friend:message", onMsg);
    s.on("friend:removed", onRemoved);
    s.on("friend:created", onCreated);
    return () => {
      s.off("friend:message", onMsg);
      s.off("friend:removed", onRemoved);
      s.off("friend:created", onCreated);
    };
  }, []);

  if (friends === null) return <PageLoading />;

  return (
    <div className="pb-6">
      <PageHeader
        title="Teman"
        subtitle={friends.length > 0 ? `${friends.length} orang di daftarmu` : "Orang yang kamu kenal dari Anon Chat"}
      />

      <div className="px-5">
        {friends.length === 0 ? (
          <EmptyState
            icon={<Icon.Users size={26} />}
            title="Belum ada teman"
            desc="Mulai Anon Chat. Kalau ngobrolnya cocok, tekan Tambah teman selama chat masih berjalan."
            action={
              <Link to="/match" className="block">
                <Button className="w-full">
                  <Icon.Spark size={17} /> Mulai Anon Chat
                </Button>
              </Link>
            }
          />
        ) : (
          <ul className="mt-2 space-y-1.5">
            {friends.map((f, i) => (
              <li key={f.user_id} className="animate-fade-up" style={{ animationDelay: `${i * 30}ms` }}>
                <Link
                  to={`/teman/${f.user_id}`}
                  className="flex items-center gap-3 rounded-2xl p-2.5 transition hover:bg-neutral-50 active:bg-neutral-100"
                >
                  <Avatar label="T" size={44} tone="neutral" online={f.online} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-bold">
                      Teman
                      {f.online && <span className="text-[11px] font-semibold text-green-600">online</span>}
                    </p>
                    <p className="truncate text-[13px] text-neutral-500">
                      {f.last_message
                        ? `${f.last_message.mine ? "Kamu: " : ""}${f.last_message.body}`
                        : "Belum ada pesan"}
                    </p>
                  </div>
                  {f.unread_count > 0 && (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white">
                      {f.unread_count}
                    </span>
                  )}
                  {f.last_message && (
                    <span className="shrink-0 text-[11px] text-neutral-400">{fmtTime(f.last_message.created_at)}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
