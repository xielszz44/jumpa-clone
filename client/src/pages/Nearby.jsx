import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { connectSocket } from "../lib/socket.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Banner, Button, EmptyState, PageHeader, Skeleton } from "../components/ui.jsx";
import { useFriendCall } from "../lib/callContext.jsx";
import { fmtDistance, shareLocation, removeLocation } from "../lib/location.js";

function fmtDur(sec) {
  if (sec < 60) return `${sec} dtk`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m} mnt`;
  return `${Math.floor(m / 60)} j ${m % 60} mnt`;
}

export default function Nearby() {
  const { user, setUser } = useAuth();
  const [friends, setFriends] = useState(null);
  const [locBusy, setLocBusy] = useState(false);
  const [locMsg, setLocMsg] = useState("");
  const [noLocation, setNoLocation] = useState(false);
  const call = useFriendCall();

  async function aktipkanLokasi() {
    setLocBusy(true);
    setLocMsg("");
    try {
      const u = await shareLocation();
      setUser(u);
      setNoLocation(false);
      const d = await api("/friends/nearby");
      setFriends(d.friends);
      setLocMsg("Lokasi tersimpan. Daftar diperbarui.");
    } catch (err) {
      setLocMsg(err.message);
    } finally {
      setLocBusy(false);
    }
  }

  async function matikanLokasi() {
    setLocBusy(true);
    try {
      const u = await removeLocation();
      setUser(u);
      setNoLocation(true);
      setFriends([]);
      setLocMsg("Lokasi dimatikan.");
    } catch (err) {
      setLocMsg(err.message);
    } finally {
      setLocBusy(false);
    }
  }

  useEffect(() => {
    const load = () =>
      api("/friends/nearby")
        .then((d) => { setFriends(d.friends); setNoLocation(false); })
        .catch((e) => { setFriends([]); if (e.status === 400) setNoLocation(true); });
    load();
    const s = connectSocket();
    const onRemoved = () => load();
    const onCreated = () => load();
    const onVisible = () => { if (!document.hidden) load(); };
    s.on("friend:removed", onRemoved);
    s.on("friend:created", onCreated);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      s.off("friend:removed", onRemoved);
      s.off("friend:created", onCreated);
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
              <Skeleton h="13px" w="50%" />
              <Skeleton h="11px" w="70%" />
            </div>
          </div>
        ))}
      </div>
    );

  const online = friends.filter((f) => f.online);
  const offline = friends.filter((f) => !f.online);

  return (
    <div className="pb-6">
      <PageHeader title="Dekat" subtitle={`${friends.length} pengguna terdekat`} />

      <div className="flex items-center justify-between px-5 pb-2">
        <span className="text-[12px] text-neutral-500">
          {noLocation ? "Lokasi belum aktif" : `Urut: jarak terdekat${user?.location?.city ? ` · ${user.location.city}` : ""}`}
        </span>
        {user?.location ? (
          <Button size="sm" variant="ghost" onClick={matikanLokasi} disabled={locBusy}>
            <Icon.MapPin size={15} /> Matikan lokasi
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={aktipkanLokasi} disabled={locBusy}>
            <Icon.MapPin size={15} /> {locBusy ? "Mencari…" : "Aktifkan lokasi"}
          </Button>
        )}
      </div>
      {locMsg && (
        <div className="px-5 pb-2">
          <Banner tone="neutral" icon={<Icon.Info size={15} />}>{locMsg}</Banner>
        </div>
      )}
      <div className="px-5 pb-3">
        <p className="rounded-xl bg-neutral-50 px-3 py-2 text-[11px] leading-relaxed text-neutral-500">
          Lokasi disimpan perkiraan (~100 m) dan hanya dipakai untuk menghitung jarak ke temanmu. Tidak pernah ditampilkan ke pengguna lain.
        </p>
      </div>

      {friends.length === 0 ? (
        noLocation ? (
          <EmptyState
            icon={<Icon.MapPin size={26} />}
            title="Aktifkan lokasi"
            desc="Izinkan browser mengakses lokasi agar bisa melihat teman yang jaraknya dekat denganmu."
            action={
              <Button className="w-full" onClick={aktipkanLokasi} disabled={locBusy}>
                <Icon.MapPin size={17} /> {locBusy ? "Mencari lokasi…" : "Aktifkan lokasi"}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Icon.MapPin size={26} />}
            title="Belum ada teman dengan lokasi"
            desc="Ajak teman dari Anon Chat agar muncul di sini. Hanya teman yang mengaktifkan lokasi yang bisa diurutkan."
            action={
              <Link to="/match" className="block">
                <Button className="w-full">
                  <Icon.Spark size={17} /> Cari teman di Anon Chat
                </Button>
              </Link>
            }
          />
        )
      ) : (
        <ul className="mt-2 space-y-1.5">
          {friends.map((f, i) => {
            const p = f.profile || {};
            const name = p.name || "Teman";
            const dist = f.distance_label || "-";
            const distClass = dist && !dist.includes("<") ? "text-brand" : "text-neutral-400";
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
                    <p className="truncate text-[12px] text-neutral-500">
                      {[p.gender_label, p.age ? `${p.age} th` : "", p.username ? `@${p.username}` : ""].filter(Boolean).join(" · ") || "Profil belum lengkap"}
                    </p>
                    <p className="truncate text-[13px] text-neutral-500">{lastText(f.last_message)}</p>
                  </div>
                  {f.unread_count > 0 && (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white">
                      {f.unread_count}
                    </span>
                  )}
                  <span className="shrink-0 self-start pt-1 text-[11px] text-neutral-400">{fmtDistance(f.distance_km)}</span>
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
  );
}

function lastText(m) {
  if (!m) return "Belum ada pesan";
  if (m.image && !m.body) return `${m.mine ? "Kamu: " : ""}📷 Gambar`;
  return `${m.mine ? "Kamu: " : ""}${m.body || ""}`;
}
