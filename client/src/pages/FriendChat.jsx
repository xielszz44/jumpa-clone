import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { connectSocket } from "../lib/socket.js";

function timeLabel(ts) {
  return new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export default function FriendChat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [online, setOnline] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    api(`/friends/${id}/messages`)
      .then((d) => !cancelled && setMessages(d.messages))
      .catch(() => navigate("/teman"));
    api("/friends").then((d) => {
      const f = d.friends.find((x) => String(x.user_id) === String(id));
      if (f) setOnline(f.online);
    }).catch(() => {});
    const s = connectSocket();
    const onMsg = (d) => {
      if (String(d.friend_id) !== String(id)) return;
      setMessages((prev) => (prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]));
    };
    s.on("friend:message", onMsg);
    s.emit("friend:read", { friend_id: Number(id) });
    return () => {
      cancelled = true;
      s.off("friend:message", onMsg);
    };
  }, [id, navigate]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    const s = connectSocket();
    s.emit("friend:send", { friend_id: Number(id), body });
    setText("");
  }

  async function unfriend() {
    if (!confirm("Hapus teman ini?")) return;
    await api(`/friends/${id}`, { method: "DELETE" });
    navigate("/teman");
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-neutral-100 px-4 py-3">
        <Link to="/teman" className="rounded-lg px-2 py-2 text-neutral-500 hover:bg-neutral-100">←</Link>
        <span className="grid h-10 w-10 place-items-center rounded-full bg-neutral-200 text-lg">👤</span>
        <div className="flex-1">
          <p className="font-semibold">Teman</p>
          <p className="text-xs text-neutral-500">{online ? "● online" : "offline"}</p>
        </div>
        <button onClick={unfriend} className="text-xs text-red-600">Hapus</button>
      </header>

      <div className="chat-scroll flex-1 space-y-2 overflow-y-auto p-4">
        {messages.length === 0 && <p className="mt-10 text-center text-sm text-neutral-500">Belum ada pesan.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${m.mine ? "bg-brand text-white" : "bg-neutral-100 text-ink"}`}>
              <p className="break-words">{m.body}</p>
              <p className={`mt-1 text-[10px] ${m.mine ? "text-white/70" : "text-neutral-500"}`}>{timeLabel(m.created_at)}</p>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={send} className="flex gap-2 border-t border-neutral-100 p-3">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          placeholder="Tulis pesan…"
          className="flex-1 rounded-full border border-neutral-300 px-4 py-3 text-sm outline-none focus:border-brand"
        />
        <button type="submit" disabled={!text.trim()} className="rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
          Kirim
        </button>
      </form>
    </div>
  );
}
