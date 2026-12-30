import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Button, EmptyState, PageHeader, Skeleton } from "../components/ui.jsx";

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

  if (!state)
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

  const hasActive = state.state === "matched";

  return (
    <div className="pb-6">
      <PageHeader
        title="Obrolan"
        subtitle="Riwayat sesi & teman kamu"
        right={
          <Link to="/match">
            <Button size="sm" variant="soft">
              <Icon.Spark size={15} /> Anon
            </Button>
          </Link>
        }
      />

      <div className="px-5">
        {hasActive ? (
          <Link
            to="/match"
            className="mt-2 flex items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-3.5 transition hover:bg-brand-100 animate-fade-up"
          >
            <span className="grid h-11 w-11 place-items-center rounded-full bg-brand text-white">
              <Icon.Chat size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{state.pair.partner.label}</p>
              <p className="text-xs text-brand-700">Chat anonim sedang berjalan</p>
            </div>
            <Icon.ChevronRight size={18} className="text-brand" />
          </Link>
        ) : (
          <div className="mt-2 flex items-center gap-2.5 rounded-2xl bg-neutral-50 p-3.5 text-[13px] text-neutral-500">
            <Icon.Info size={17} className="shrink-0 text-neutral-400" />
            Chat anonim hanya berlangsung selama sesi. Kalau cocok, ajak berteman sebelum chat berakhir.
          </div>
        )}

        <div className="mt-7 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-400">
            Teman · {friends.length}
          </h2>
        </div>

        {friends.length === 0 ? (
          <EmptyState
            icon={<Icon.Users size={26} />}
            title="Belum ada teman"
            desc="Mulai Anon Chat, lalu tekan Tambah teman setelah ngobrol lebih dari 1 menit."
            action={
              <Link to="/match" className="block">
                <Button className="w-full">Mulai Anon Chat</Button>
              </Link>
            }
          />
        ) : (
          <ul className="mt-2 space-y-1.5">
            {friends.map((f, i) => {
              const p = f.profile || {};
              const name = p.name || "Teman";
              return (
              <li key={f.user_id} className="animate-fade-up" style={{ animationDelay: `${i * 30}ms` }}>
                <Link
                  to={`/teman/${f.user_id}`}
                  className="flex items-center gap-3 rounded-2xl p-2.5 transition hover:bg-neutral-50 active:bg-neutral-100"
                >
                  <Avatar
                    label={p.name || "T"}
                    src={p.photo}
                    size={44}
                    tone={p.gender === "F" ? "brand" : "neutral"}
                    online={f.online}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-bold">
                      <span className="truncate">{p.name || "Teman"}</span>
                      {p.vip && <Icon.Star size={13} className="shrink-0 text-amber-500" />}
                      {f.online && <span className="shrink-0 text-[10px] font-semibold text-green-600">online</span>}
                    </p>
                    <p className="truncate text-[12px] text-neutral-400">
                      {[p.gender_label, p.age ? `${p.age} th` : "", p.username ? `@${p.username}` : ""].filter(Boolean).join(" · ") || ""}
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
                    <span className="shrink-0 self-start pt-1 text-[11px] text-neutral-400">{fmtTime(f.last_message.created_at)}</span>
                  )}
                </Link>
                <Link
                  to={`/teman/${f.user_id}/profil`}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-neutral-400 transition hover:bg-neutral-100 hover:text-brand"
                  aria-label={`Lihat profil ${p.name || "Teman"}`}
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
