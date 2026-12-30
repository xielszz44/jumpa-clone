import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { connectSocket } from "../lib/socket.js";
import { Icon } from "../components/Icons.jsx";
import { fileToDataUrl } from "../lib/image.js";
import { Avatar, Banner, Button, ChatTop, ConfirmSheet, Sheet } from "../components/ui.jsx";
import { useFriendCall } from "../lib/callContext.jsx";

function timeLabel(ts) {
  return new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

function Bubble({ m }) {
  return (
    <div className={`flex ${m.mine ? "justify-end" : "justify-start"} animate-fade-up`}>
      <div
        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed shadow-sm ${
          m.mine ? "rounded-br-md bg-brand text-white" : "rounded-bl-md border border-neutral-100 bg-white text-ink"
        }`}
      >
        {m.image && (
          <img src={m.image} alt="Gambar" className="mb-1.5 max-h-64 w-full rounded-xl object-cover" />
        )}
        {m.body && <p className="break-words whitespace-pre-wrap">{m.body}</p>}
        {!m.body && m.image && <p className="text-[12px] opacity-70">Gambar</p>}
        <p className={`mt-1 text-[10px] ${m.mine ? "text-white/70" : "text-neutral-400"}`}>{timeLabel(m.created_at)}</p>
      </div>
    </div>
  );
}

export default function FriendChat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState("");
  const [profile, setProfile] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [menu, setMenu] = useState(false);
  const [muted, setMuted] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const bottomRef = useRef(null);
  const call = useFriendCall();

  useEffect(() => {
    let cancelled = false;
    api(`/friends/${id}/messages`)
      .then((d) => !cancelled && setMessages(d.messages))
      .catch(() => navigate("/teman"));
    api(`/friends/${id}`)
      .then((d) => !cancelled && setProfile(d.friend))
      .catch(() => {});
    api("/friends")
      .then((d) => {
        const f = d.friends.find((x) => String(x.user_id) === String(id));
        if (!cancelled && f) setMuted(!!f.muted);
      })
      .catch(() => {});
    const s = connectSocket();
    const onMsg = (d) => {
      if (String(d.friend_id) !== String(id)) return;
      setMessages((prev) => (prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]));
    };
    const onRemoved = (d) => {
      if (String(d.friend_id) === String(id)) navigate("/teman", { replace: true });
    };
    const onReconnect = () => {
      api(`/friends/${id}`).catch(() => navigate("/teman", { replace: true }));
    };
    const onCleared = (d) => {
      if (String(d.friend_id) === String(id)) setMessages([]);
    };
    s.on("friend:message", onMsg);
    s.on("friend:removed", onRemoved);
    s.on("friend:cleared", onCleared);
    s.on("connect", onReconnect);
    s.emit("friend:read", { friend_id: Number(id) });
    return () => {
      cancelled = true;
      s.off("friend:message", onMsg);
      s.off("friend:removed", onRemoved);
      s.off("friend:cleared", onCleared);
      s.off("connect", onReconnect);
    };
  }, [id, navigate]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef(null);
  async function sendImage(file) {
    if (!file) return;
    setSending(true);
    try {
      const image = await fileToDataUrl(file, { maxDim: 1280, quality: 0.82 });
      const s = connectSocket();
      s.emit("friend:send", { friend_id: Number(id), image, body: text.trim() });
      setText("");
    } catch (err) {
      setError(err.message || "Gagal mengirim gambar.");
    } finally {
      setSending(false);
    }
  }

  function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    const s = connectSocket();
    s.emit("friend:send", { friend_id: Number(id), body });
    setText("");
  }

  async function unfriend() {
    await api(`/friends/${id}`, { method: "DELETE" });
    navigate("/teman");
  }

  async function toggleMute() {
    try {
      const d = await api(`/friends/${id}/mute`, { method: "POST", body: { muted: !muted } });
      setMuted(!!d.muted);
    } catch (e) {
      setError(e.message);
    }
  }

  async function clearHistory() {
    setClearConfirm(false);
    try {
      await api(`/friends/${id}/messages`, { method: "DELETE" });
      setMessages([]);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="flex h-full flex-col bg-cream">
      <ChatTop
        backTo="/teman"
        avatar={
          <Avatar
            label={(profile?.display_name || profile?.username || "T")[0].toUpperCase()}
            src={profile?.photo}
            size={40}
            tone={profile?.gender === "F" ? "brand" : "neutral"}
            online={profile?.online}
          />
        }
        title={profile?.display_name || profile?.username || "Teman"}
        subtitle={profile?.online ? "online" : "offline"}
        actions={
          confirming ? (
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
                Batal
              </Button>
              <Button size="sm" variant="danger" onClick={unfriend}>
                Hapus
              </Button>
            </div>
          ) : (
            <>
              <button
                onClick={() => call?.start(id, profile)}
                className="grid h-10 w-10 place-items-center rounded-xl text-neutral-400 transition hover:bg-green-50 hover:text-green-600"
                aria-label="Panggil suara"
                title="Panggilan suara"
              >
                <Icon.Phone size={18} />
              </button>
              <Link
                to={`/teman/${id}/profil`}
                className="grid h-10 w-10 place-items-center rounded-xl text-neutral-400 transition hover:bg-neutral-100 hover:text-brand"
                aria-label="Lihat detail profil"
                title="Detail profil"
              >
                <Icon.User size={18} />
              </Link>
              <button
                onClick={() => setMenu(true)}
                className="grid h-10 w-10 place-items-center rounded-xl text-neutral-400 transition hover:bg-neutral-100 hover:text-ink"
                aria-label="Menu lain"
                title="Menu lain"
              >
                <Icon.Settings size={18} />
              </button>
            </>
          )
        }
      />

      {error && (
        <Banner tone="danger" icon={<Icon.X size={14} />} className="mx-4 mt-3">
          {error}
        </Banner>
      )}
      <div className="chat-scroll flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {messages === null && (
          <div className="space-y-3 pt-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`flex ${i % 2 ? "justify-end" : "justify-start"}`}>
                <div className={`h-10 rounded-2xl bg-neutral-100 animate-pulse ${i % 2 ? "w-[55%]" : "w-[45%]"}`} />
              </div>
            ))}
          </div>
        )}
        {messages?.length === 0 && (
          <div className="flex flex-col items-center pt-10 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand">
              <Icon.Chat size={26} />
            </span>
            <p className="mt-3 text-sm font-semibold text-neutral-600">Belum ada pesan</p>
            <p className="mt-1 max-w-[240px] text-xs text-neutral-400">Sapa temanmu di sini 👋</p>
          </div>
        )}
        {(messages || []).map((m) => (
          <Bubble key={m.id} m={m} />
        ))}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={send} className="safe-bottom flex items-center gap-2 border-t border-neutral-100 bg-white px-3 pt-2.5">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          placeholder="Tulis pesan…"
          className="h-11 flex-1 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 text-sm outline-none transition focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100"
        />
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { sendImage(e.target.files?.[0]); e.target.value = ""; }} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={sending}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-neutral-200 bg-white text-neutral-500 transition hover:bg-neutral-50 disabled:opacity-50"
          aria-label="Kirim gambar"
        >
          <Icon.Image size={19} />
        </button>
        <Button type="submit" size="icon" disabled={!text.trim() || sending} className="h-11 w-11 rounded-2xl" aria-label="Kirim">
          <Icon.Send size={18} />
        </Button>
      </form>

      {menu && (
        <Sheet title="Opsi chat" subtitle={profile?.display_name || profile?.username || "Teman"} onClose={() => setMenu(false)}>
          <div className="space-y-2">
            <Button variant="secondary" size="lg" className="w-full" onClick={async () => { await toggleMute(); setMenu(false); }}>
              <Icon.Bell size={17} /> {muted ? (<>Matikan bisu notifikasi</>) : (<>Bisukan notifikasi teman ini</>)}
            </Button>
            <Button variant="secondary" size="lg" className="w-full" onClick={() => { setMenu(false); setClearConfirm(true); }}>
              <Icon.Trash size={17} /> Hapus riwayat chat
            </Button>
            <Button variant="danger" size="lg" className="w-full" onClick={() => { setMenu(false); setConfirming(true); }}>
              <Icon.User size={17} /> Hapus teman
            </Button>
          </div>
        </Sheet>
      )}
      <ConfirmSheet
        open={clearConfirm}
        title="Hapus riwayat chat?"
        subtitle="Riwayat pesan dengan teman ini akan hilang."
        message="Riwayat obrolan akan dihapus untuk kalian berdua dan tidak bisa dikembalikan."
        confirmLabel="Ya, hapus riwayat"
        onClose={() => setClearConfirm(false)}
        onConfirm={clearHistory}
      />
    </div>
  );
}
