import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { connectSocket } from "../lib/socket.js";

function fmtDur(sec) {
  if (sec < 60) return `${sec} dtk`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m} mnt`;
  return `${Math.floor(m / 60)} j ${m % 60} mnt`;
}

function timeLabel(ts) {
  return new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

function Countdown({ until, onDone }) {
  const [left, setLeft] = useState(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
  useEffect(() => {
    const t = setInterval(() => {
      const v = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(v);
      if (v === 0) onDone?.();
    }, 500);
    return () => clearInterval(t);
  }, [until, onDone]);
  return <>{left}</>;
}

export default function Match() {
  const { user } = useAuth();
  const [state, setState] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(null); // 'filter' | 'report' | 'block'
  const [filter, setFilter] = useState(null);
  const [reportReason, setReportReason] = useState("");
  const [now, setNow] = useState(Date.now());
  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const typingTimer = useRef(null);
  const lastType = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const s = connectSocket();
    socketRef.current = s;

    const load = () => api("/anon/state").then((d) => { setState(d); setMessages(d.messages || []); }).catch(() => {});
    load();

    const onState = (d) => { setState(d); if (d.messages) setMessages(d.messages); };
    const onSearching = (d) => setState((st) => ({ ...(st || {}), state: "searching", queued_since: d.queued_since }));
    const onMatched = (d) => {
      setState({ state: "matched", pair: { pair_id: d.pair_id, partner: d.partner, started_at: d.started_at, end_allowed_at: d.end_allowed_at, friend_request: "none", friend_request_available_at: d.started_at + 60000 }, messages: [] });
      setMessages([]);
    };
    const onMsg = (d) => {
      setMessages((prev) => (prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]));
    };
    const onTyping = (d) => {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 3000);
    };
    const onEnded = () => { api("/anon/state").then((d) => { setState(d); setMessages(d.messages || []); }).catch(() => {}); };
    const onRejected = (d) => setError(d.message || "Pesan ditolak.");
    const onFriendReq = () => api("/anon/state").then((d) => setState(d)).catch(() => {});
    const onAnswer = () => api("/anon/state").then((d) => setState(d)).catch(() => {});
    const onError = (e) => setError(e?.message || "Terjadi kesalahan");

    s.on("anon:state", onState);
    s.on("anon:searching", onSearching);
    s.on("anon:matched", onMatched);
    s.on("anon:message", onMsg);
    s.on("anon:typing", onTyping);
    s.on("anon:ended", onEnded);
    s.on("anon:message-rejected", onRejected);
    s.on("anon:friend-request", onFriendReq);
    s.on("anon:friend-request-answer", onAnswer);
    s.on("connect_error", onError);
    return () => {
      s.off("anon:state", onState);
      s.off("anon:searching", onSearching);
      s.off("anon:matched", onMatched);
      s.off("anon:message", onMsg);
      s.off("anon:typing", onTyping);
      s.off("anon:ended", onEnded);
      s.off("anon:message-rejected", onRejected);
      s.off("anon:friend-request", onFriendReq);
      s.off("anon:friend-request-answer", onAnswer);
      s.off("connect_error", onError);
      clearTimeout(typingTimer.current);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function startSearch() {
    setError("");
    socketRef.current.emit("anon:queue");
  }
  function cancelSearch() {
    socketRef.current.emit("anon:cancel");
  }
  function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body || !state?.pair) return;
    socketRef.current.emit("anon:send", { pair_id: state.pair.pair_id, body, client_msg_id: crypto.randomUUID() });
    setText("");
  }
  function onType() {
    if (Date.now() - lastType.current < 2000) return;
    lastType.current = Date.now();
    socketRef.current.emit("anon:typing");
  }
  async function doAction(path, method = "POST", body) {
    setBusy(true);
    setError("");
    try {
      await api(path, { method, body });
      const d = await api("/anon/state");
      setState(d);
      setMessages(d.messages || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function openFilter() {
    const me = await api("/me");
    setFilter(me.user.preferences);
    setMenu("filter");
  }
  async function saveFilter() {
    await api("/anon/preferences", { method: "PUT", body: filter });
    setMenu(null);
    startSearch();
  }

  if (!state) return <div className="p-8 text-center text-neutral-500">Memuat…</div>;

  const pair = state.pair;
  const isChat = state.state === "matched";
  const canEnd = pair && now >= (pair.end_allowed_at || 0);
  const canFriendReq = pair && now >= (pair.friend_request_available_at || 0);
  const leftFriend = pair ? Math.max(0, Math.ceil(((pair.friend_request_available_at || 0) - now) / 1000)) : 0;

  return (
    <div className="flex h-full flex-col">
      {isChat ? (
        <>
          <header className="flex items-center gap-3 border-b border-neutral-100 px-4 py-3">
            <Link to="/obrolan" className="rounded-lg px-2 py-2 text-neutral-500 hover:bg-neutral-100" aria-label="Kembali">
              ←
            </Link>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{pair.partner.label}</p>
              <p className="text-xs text-neutral-500">Anon</p>
            </div>
            {pair.friend_request === "none" && (
              <button
                onClick={() => doAction(`/pairs/${pair.pair_id}/friend-request`)}
                disabled={busy || !canFriendReq}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-brand hover:bg-brand/10 disabled:text-neutral-400"
                title={canFriendReq ? "Tambah teman" : `Bisa setelah ngobrol 1 menit (${leftFriend}s)`}
              >
                {canFriendReq ? "Tambah teman" : `+ teman (${leftFriend}s)`}
              </button>
            )}
            {pair.friend_request === "sent" && (
              <span className="rounded-lg px-3 py-2 text-xs text-neutral-500" title="Menunggu jawaban">
                Menunggu jawaban…
              </span>
            )}
            {pair.friend_request === "received" && (
              <div className="flex gap-1">
                <button onClick={() => doAction(`/pairs/${pair.pair_id}/friend-request/accept`)} disabled={busy} className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white">
                  Terima
                </button>
                <button onClick={() => doAction(`/pairs/${pair.pair_id}/friend-request/decline`)} disabled={busy} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold">
                  Tolak
                </button>
              </div>
            )}
            {pair.friend_request === "friends" && <span className="text-xs text-green-600">Berteman ✓</span>}
            <button onClick={() => setMenu("report")} className="rounded-lg px-2 py-2 text-neutral-500 hover:bg-neutral-100" aria-label="Lapor">
              ⚑
            </button>
            <button
              onClick={() => doAction("/anon/end")}
              disabled={busy || !canEnd}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:text-neutral-400"
            >
              {canEnd ? "Akhiri" : <Countdown until={pair.end_allowed_at} onDone={() => setNow(Date.now())} />}
            </button>
          </header>

          {pair.friend_request === "sent" && (
            <p className="mx-4 mt-3 rounded-xl bg-neutral-100 px-4 py-2 text-xs text-neutral-600">
              Menunggu jawaban. Kalau dia belum membalas sampai chat berakhir, permintaan batal otomatis.
            </p>
          )}
          {pair.friend_request === "received" && (
            <p className="mx-4 mt-3 rounded-xl bg-brand/10 px-4 py-2 text-xs text-brand">
              {pair.partner.label} mengajak berteman. Terima atau tolak dari tombol di atas.
            </p>
          )}
          {error && <p className="mx-4 mt-3 rounded-xl bg-red-50 px-4 py-2 text-xs text-red-600">{error}</p>}

          <div className="chat-scroll flex-1 space-y-2 overflow-y-auto p-4">
            {messages.length === 0 && (
              <p className="mt-10 text-center text-sm text-neutral-500">Belum ada pesan. Mulai dengan sapaan hangat 👋</p>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${m.mine ? "bg-brand text-white" : "bg-neutral-100 text-ink"}`}>
                  <p className="break-words">{m.body}</p>
                  <p className={`mt-1 text-[10px] ${m.mine ? "text-white/70" : "text-neutral-500"}`}>{timeLabel(m.created_at)}</p>
                </div>
              </div>
            ))}
            {typing && <p className="text-xs italic text-neutral-400">{pair.partner.label} sedang mengetik…</p>}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={send} className="flex gap-2 border-t border-neutral-100 p-3">
            <input
              value={text}
              onChange={(e) => { setText(e.target.value); onType(); }}
              maxLength={1000}
              placeholder="Tulis pesan…"
              className="flex-1 rounded-full border border-neutral-300 px-4 py-3 text-sm outline-none focus:border-brand"
            />
            <button type="submit" disabled={!text.trim()} className="rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
              Kirim
            </button>
          </form>
        </>
      ) : (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          {state.state === "idle" && (
            <>
              <div className="grid h-32 w-32 place-items-center rounded-full bg-brand/10 text-6xl">👋</div>
              <h1 className="mt-6 text-2xl font-black">Siapa yang akan kamu temui hari ini?</h1>
              <p className="mt-2 text-neutral-600">Kamu dipasangkan acak dengan orang yang sedang online. Mereka hanya melihat gender dan umurmu.</p>
              <button onClick={startSearch} disabled={busy} className="mt-8 w-full rounded-2xl bg-brand py-4 font-semibold text-white">
                Mulai chat
              </button>
              <button onClick={openFilter} disabled={busy} className="mt-3 w-full rounded-2xl border border-neutral-300 py-4 font-semibold">
                ⚙ Filter pasangan
              </button>
            </>
          )}

          {state.state === "searching" && (
            <>
              <div className="flex items-center gap-2">
                <span className="dot h-3 w-3 rounded-full bg-brand" />
                <span className="dot h-3 w-3 rounded-full bg-brand" />
                <span className="dot h-3 w-3 rounded-full bg-brand" />
              </div>
              <h1 className="mt-6 text-2xl font-black">Mencari teman ngobrol…</h1>
              <p className="mt-2 text-neutral-600">Tunggu sebentar, kami sedang mencari pasangan untukmu.</p>
              <button onClick={cancelSearch} disabled={busy} className="mt-8 w-full rounded-2xl border border-neutral-300 py-4 font-semibold">
                Batalkan
              </button>
            </>
          )}

          {state.state === "ended" && pair && (
            <>
              <span className="grid h-20 w-20 place-items-center rounded-full bg-green-100 text-3xl">✓</span>
              <h1 className="mt-4 text-2xl font-black">Chat selesai</h1>
              <p className="mt-2 text-neutral-600">
                {{
                  user_ended: "Kamu mengakhiri chat ini.",
                  partner_left: "Lawan bicaramu mengakhiri chat.",
                  inactive: "Chat ditutup karena tidak aktif 24 jam.",
                  befriended: "Kalian sekarang berteman.",
                  reported: "Laporanmu sudah kami terima.",
                  blocked: "Kamu memblokir partner ini.",
                }[pair.end_reason] || "Chat ini sudah berakhir."}
              </p>
              <div className="mt-4 flex gap-6 text-sm text-neutral-600">
                <div>
                  <b className="block text-lg text-ink">{fmtDur(pair.stats?.duration_seconds || 0)}</b>durasi
                </div>
                <div>
                  <b className="block text-lg text-ink">{pair.stats?.messages || 0}</b>pesan
                </div>
              </div>
              {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
              <div className="mt-8 flex w-full gap-2">
                <button onClick={startSearch} disabled={busy} className="flex-1 rounded-2xl bg-brand py-4 font-semibold text-white">
                  Cari lagi
                </button>
                <button onClick={() => doAction("/anon/dismiss")} disabled={busy} className="flex-1 rounded-2xl border border-neutral-300 py-4 font-semibold">
                  Selesai
                </button>
              </div>
              <button onClick={() => setMenu("report")} disabled={busy} className="mt-3 text-sm text-neutral-500">
                ⚑ Lapor
              </button>
              <button onClick={() => doAction(`/pairs/${pair.pair_id}/block`)} disabled={busy} className="text-sm text-red-600">
                ⛔ Blokir
              </button>
            </>
          )}
        </div>
      )}

      {/* Filter sheet */}
      {menu === "filter" && filter && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={() => setMenu(null)}>
          <div className="w-full max-w-md rounded-t-3xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">Filter pasangan</h2>
            <p className="mt-1 text-xs text-neutral-500">Cari yang</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[["any", "Semua"], ["F", "Perempuan"], ["M", "Laki-laki"]].map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => setFilter({ ...filter, gender_filter: v })}
                  className={`rounded-xl border py-2 text-sm ${filter.gender_filter === v ? "border-brand bg-brand text-white" : "border-neutral-300"}`}
                >
                  {l}
                </button>
              ))}
            </div>
            <p className="mt-4 text-sm font-semibold">Umur {filter.min_age} sampai {filter.max_age} tahun</p>
            <div className="mt-3 space-y-3">
              <label className="block text-xs text-neutral-500">
                Umur paling muda
                <input
                  type="range" min={18} max={99} value={filter.min_age}
                  onChange={(e) => setFilter({ ...filter, min_age: Number(e.target.value), max_age: Math.max(Number(e.target.value), filter.max_age) })}
                  className="mt-1 w-full"
                />
              </label>
              <label className="block text-xs text-neutral-500">
                Umur paling tua
                <input
                  type="range" min={18} max={99} value={filter.max_age}
                  onChange={(e) => setFilter({ ...filter, max_age: Math.max(filter.min_age, Number(e.target.value)) })}
                  className="mt-1 w-full"
                />
              </label>
            </div>
            <div className="mt-6 flex gap-2">
              <button onClick={() => setMenu(null)} className="flex-1 rounded-2xl border border-neutral-300 py-3 font-semibold">Batal</button>
              <button onClick={saveFilter} className="flex-1 rounded-2xl bg-brand py-3 font-semibold text-white">Simpan</button>
            </div>
          </div>
        </div>
      )}

      {/* Report sheet */}
      {menu === "report" && pair && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={() => setMenu(null)}>
          <div className="w-full max-w-md rounded-t-3xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">Lapor partner</h2>
            <p className="mt-1 text-xs text-neutral-500">Tim moderasi hanya membaca bagian chat yang kamu laporkan.</p>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              rows={3}
              placeholder="Alasan (opsional)…"
              className="mt-3 w-full rounded-xl border border-neutral-300 px-4 py-3 text-sm outline-none focus:border-brand"
            />
            <div className="mt-4 flex gap-2">
              <button onClick={() => setMenu(null)} className="flex-1 rounded-2xl border border-neutral-300 py-3 font-semibold">Batal</button>
              <button
                onClick={async () => { await doAction(`/pairs/${pair.pair_id}/report`, "POST", { reason: reportReason }); setMenu(null); setReportReason(""); }}
                className="flex-1 rounded-2xl bg-red-600 py-3 font-semibold text-white"
              >
                Laporkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
