import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { connectSocket } from "../lib/socket.js";
import { useFriendCall } from "../lib/callContext.jsx";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Button, EmptyState, PageHeader, Skeleton } from "../components/ui.jsx";

function fmtTime(ts) {
  if (!ts) return "";
  const diff = Date.now() - ts;
  if (diff < 60_000) return "baru saja";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} menit lalu`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3600_000)} jam lalu`;
  return new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

function lastText(m) {
  if (!m) return "Belum ada pesan";
  if (m.image && !m.body) return `${m.mine ? "Kamu: " : ""}📷 Gambar`;
  return `${m.mine ? "Kamu: " : ""}${m.body || ""}`;
}

export default function Friends() {
  const [friends, setFriends] = useState(null);
  const call = useFriendCall();

  useEffect(() => {
    const load = () => api("/friends").then((d) => setFriends(d.friends)).catch(() => {});
    load();
    const s = connectSocket();
    const onMsg = () => load();
    const onRemoved = () => load();
    const onCreated = () => load();
    const onVisible = () => { if (!document.hidden) load(); };
    s.on("friend:message", onMsg);
    s.on("friend:removed", onRemoved);
    s.on("friend:created", onCreated);
    s.on("connect", load);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      s.off("friend:message", onMsg);
      s.off("friend:removed", onRemoved);
      s.off("friend:created", onCreated);
      s.off("connect", load);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (friends === null)
    return (
      <div className="px-5 pt-6">
        <Skeleton h="26px" w="120px" className="mb-5" />
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="mb-2 flex items-center gap-3 rounded-2xl p-2.5">
            <Skeleton h="44px" w="44px" className="!rounded-full shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton h="13px" w="45%" />
              <Skeleton h="11px" w="70%" />
            </div>
          </div>
        ))}
      </div>
    );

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
            {friends.map((f, i) => {
              const p = f.profile || {};
              const name = p.name || "Teman";
              return (
                <li key={f.user_id} className="flex items-center gap-1 animate-fade-up" style={{ animationDelay: `${i * 30}ms` }}>
                  <Link
                    to={`/teman/${f.user_id}`}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2.5 transition hover:bg-neutral-50 active:bg-neutral-100"
                  >
                    <Avatar
                      label={name[0].toUpperCase()}
                      src={p.photo}
                      size={44}
                      tone={p.gender === "F" ? "brand" : "neutral"}
                      online={f.online}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-sm font-bold">
                        <span className="truncate">{name}</span>
                        {p.vip && <Icon.Star size={13} className="shrink-0 text-amber-500" />}
                        {f.online && <span className="shrink-0 text-[10px] font-semibold text-green-600">online</span>}
                      </p>
                      <p className="truncate text-[12px] text-neutral-400">
                        {[p.gender_label, p.age ? `${p.age} th` : "", p.username ? `@${p.username}` : ""].filter(Boolean).join(" · ") || "Profil belum lengkap"}
                      </p>
                      <p className="truncate text-[13px] text-neutral-500">{lastText(f.last_message)}</p>
                    </div>
                    {f.unread_count > 0 && (
                      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white">
                        {f.unread_count}
                      </span>
                    )}
                    {f.last_message && (
                      <span className="shrink-0 self-start pt-1 text-[11px] text-neutral-400">{fmtTime(f.last_message.created_at)}</span>
                    )}
                  </Link>
                  <button
                    onClick={() => call?.start(f.user_id, p)}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-neutral-400 transition hover:bg-green-50 hover:text-green-600"
                    aria-label={`Panggil ${name}`}
                    title="Panggilan suara (tanpa VIP)"
                  >
                    <Icon.Phone size={18} />
                  </button>
                  <Link
                    to={`/teman/${f.user_id}/profil`}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-neutral-400 transition hover:bg-neutral-100 hover:text-brand"
                    aria-label={`Lihat profil ${name}`}
                    title="Lihat detail profil"
                  >
                    <Icon.User size={18} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
