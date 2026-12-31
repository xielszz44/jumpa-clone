import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { connectSocket } from "../lib/socket.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import {
  Avatar,
  Banner,
  Button,
  ChatTop,
  EmptyState,
  PageLoading,
  Sheet,
  inputCls,
} from "../components/ui.jsx";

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

function Bubble({ m }) {
  return (
    <div className={`flex ${m.mine ? "justify-end" : "justify-start"} animate-fade-up`}>
      <div
        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed shadow-sm ${
          m.mine ? "rounded-br-md bg-brand text-white" : "rounded-bl-md bg-white text-ink border border-neutral-100"
        }`}
      >
        <p className="break-words whitespace-pre-wrap">{m.body}</p>
        <p className={`mt-1 text-[10px] ${m.mine ? "text-white/70" : "text-neutral-400"}`}>{timeLabel(m.created_at)}</p>
      </div>
    </div>
  );
}

export default function Match() {
  const { user } = useAuth();
  const [state, setState] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(null); // 'filter' | 'report'
  const [filter, setFilter] = useState(null);
  const [reportReason, setReportReason] = useState("");
  const [now, setNow] = useState(Date.now());
  const [iceDismissed, setIceDismissed] = useState(() => localStorage.getItem("ny_ice_dismissed") || null);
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
      setState({
        state: "matched",
        pair: {
          pair_id: d.pair_id,
          partner: d.partner,
          started_at: d.started_at,
          end_allowed_at: d.end_allowed_at,
          friend_request: "none",
          friend_request_available_at: d.started_at + 60000,
        },
        messages: [],
        icebreaker: d.icebreaker || "",
      });
      setMessages([]);
    };
    const onMsg = (d) => {
      setMessages((prev) => (prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]));
    };
    const onTyping = () => {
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
    setState({ state: "searching", pair: null, messages: [], queued_since: Date.now() });
    setMessages([]);
    const s = socketRef.current || connectSocket();
    socketRef.current = s;
    s.emit("anon:queue");
  }
  function cancelSearch() {
    socketRef.current?.emit("anon:cancel");
    setState({ state: "idle", pair: null, messages: [] });
    setMessages([]);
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
  function dismissIce(pairId) {
    localStorage.setItem("ny_ice_dismissed", String(pairId));
    setIceDismissed(String(pairId));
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
    if (!me.user.vip) return setMenu("filter-locked");
    setMenu("filter");
  }
  async function saveFilter() {
    setError("");
    try {
      await api("/anon/preferences", { method: "PUT", body: filter });
    } catch (err) {
      setMenu(null);
      return setError(err.message);
    }
    setMenu(null);
    startSearch();
  }

  if (!state) return <PageLoading />;

  const pair = state.pair;
  const isChat = state.state === "matched";
  const canEnd = pair && now >= (pair.end_allowed_at || 0);
  const canFriendReq = pair && now >= (pair.friend_request_available_at || 0);
  const leftFriend = pair ? Math.max(0, Math.ceil(((pair.friend_request_available_at || 0) - now) / 1000)) : 0;

  if (isChat) {
    return (
      <div className="flex h-full flex-col bg-cream">
        <ChatTop
          backTo="/obrolan"
          avatar={<Avatar label={(pair.partner.gender_label || "?")[0]} size={40} />}
          title={pair.partner.label}
          subtitle={typing ? "sedang mengetik…" : "Anon · belum dikenal"}
          actions={
            <>
              {pair.friend_request === "none" && (
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => doAction(`/pairs/${pair.pair_id}/friend-request`)}
                  disabled={busy || !canFriendReq}
                  title={canFriendReq ? "Tambah teman" : `Bisa setelah ngobrol 1 menit`}
                >
                  <Icon.UserPlus size={15} />
                  {canFriendReq ? "Teman" : `${leftFriend}s`}
                </Button>
              )}
              {pair.friend_request === "sent" && (
                <span className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-neutral-100 px-3 text-xs font-semibold text-neutral-500">
                  <Icon.Clock size={14} /> Menunggu
                </span>
              )}
              {pair.friend_request === "received" && (
                <>
                  <Button size="sm" onClick={() => doAction(`/pairs/${pair.pair_id}/friend-request/accept`)} disabled={busy}>
                    Terima
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => doAction(`/pairs/${pair.pair_id}/friend-request/decline`)} disabled={busy}>
                    Tolak
                  </Button>
                </>
              )}
              {pair.friend_request === "friends" && (
                <span className="inline-flex h-9 items-center gap-1 rounded-xl bg-green-50 px-3 text-xs font-semibold text-green-700">
                  <Icon.Check size={14} /> Berteman
                </span>
              )}
              <button
                onClick={() => setMenu("report")}
                className="grid h-10 w-10 place-items-center rounded-xl text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-600"
                aria-label="Lapor"
              >
                <Icon.Flag size={18} />
              </button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => doAction("/anon/end")}
                disabled={busy || !canEnd}
              >
                {canEnd ? "Akhiri" : <Countdown until={pair.end_allowed_at} onDone={() => setNow(Date.now())} />}
              </Button>
            </>
          }
        />

        <div className="flex flex-col gap-2 px-4 pt-3">
          {pair.icebreaker && iceDismissed !== pair.pair_id && (
            <div className="rounded-2xl border border-brand-100 bg-brand-50/70 p-3 animate-fade-up">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand">Pembuka ngobrol</p>
              <p className="mt-1 text-[13px] leading-snug text-ink">{pair.icebreaker}</p>
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    const body = pair.icebreaker;
                    socketRef.current?.emit("anon:send", { pair_id: pair.pair_id, body, client_msg_id: crypto.randomUUID() });
                    dismissIce(pair.pair_id);
                  }}
                >
                  <Icon.Send size={14} /> Kirim
                </Button>
                <Button size="sm" variant="ghost" onClick={() => dismissIce(pair.pair_id)}>
                  Nanti
                </Button>
              </div>
            </div>
          )}
          {pair.friend_request === "sent" && (
            <Banner tone="neutral" icon={<Icon.Info size={16} />}>
              Menunggu jawaban. Kalau dia belum membalas sampai chat berakhir, permintaan batal otomatis.
            </Banner>
          )}
          {pair.friend_request === "received" && (
            <Banner tone="info" icon={<Icon.UserPlus size={16} />}>
              {pair.partner.label} mengajak berteman.
            </Banner>
          )}
          {error && (
            <Banner tone="danger" icon={<Icon.X size={16} />}>
              {error}
            </Banner>
          )}
        </div>

        <div className="chat-scroll flex-1 space-y-2 overflow-y-auto px-4 py-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center pt-10 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand">
                <Icon.Chat size={26} />
              </span>
              <p className="mt-3 text-sm font-semibold text-neutral-600">Belum ada pesan</p>
              <p className="mt-1 max-w-[240px] text-xs text-neutral-400">Mulai dengan sapaan hangat 👋</p>
            </div>
          )}
          {messages.map((m) => (
            <Bubble key={m.id} m={m} />
          ))}
          {typing && (
            <div className="flex items-center gap-2 pl-1 text-xs text-neutral-400">
              <span className="flex gap-1">
                <span className="dot h-1.5 w-1.5 rounded-full bg-brand" />
                <span className="dot h-1.5 w-1.5 rounded-full bg-brand" />
                <span className="dot h-1.5 w-1.5 rounded-full bg-brand" />
              </span>
              {pair.partner.label} sedang mengetik
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={send} className="safe-bottom flex items-center gap-2 border-t border-neutral-100 bg-white px-3 pt-2.5">
          <input
            value={text}
            onChange={(e) => { setText(e.target.value); onType(); }}
            maxLength={1000}
            placeholder="Tulis pesan…"
            className="h-11 flex-1 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 text-sm outline-none transition focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100"
          />
          <Button type="submit" size="icon" disabled={!text.trim()} className="h-11 w-11 rounded-2xl" aria-label="Kirim">
            <Icon.Send size={18} />
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-cream">
      <div className="chat-scroll flex-1 overflow-y-auto">
        {state.state === "idle" && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center animate-fade-up">
            <span className="relative grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-float">
              <Icon.Spark size={44} />
            </span>
            <h1 className="mt-6 text-[26px] font-black leading-tight tracking-tight">
              Siapa yang akan kamu
              <br />
              temui hari ini?
            </h1>
            <p className="mt-2 max-w-[280px] text-sm leading-relaxed text-neutral-600">
              Kamu dipasangkan acak dengan orang yang sedang online. Mereka hanya melihat gender dan umurmu.
            </p>

            <div className="mt-8 flex w-full max-w-xs gap-2">
              <Button size="lg" onClick={startSearch} disabled={busy} className="flex-1">
                <Icon.Spark size={18} /> Mulai chat
              </Button>
              <Button size="lg" variant="secondary" onClick={openFilter} disabled={busy} className="relative w-14 px-0" aria-label="Filter pasangan">
                <Icon.Sliders size={20} />
                {!user?.vip && <Icon.Lock size={11} className="absolute bottom-2 right-2" />}
              </Button>
            </div>

            <div className="mt-6 flex items-center gap-2 text-[11px] text-neutral-400">
              <span className="flex items-center gap-1"><Icon.Lock size={13} /> Tanpa nama</span>
              <span>·</span>
              <span className="flex items-center gap-1"><Icon.Shield size={13} /> 18+</span>
              <span>·</span>
              <span>acak, realtime</span>
            </div>
          </div>
        )}

        {state.state === "searching" && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center animate-fade-up">
            <span className="relative grid h-28 w-28 place-items-center rounded-full bg-brand-50 text-brand radar">
              <Icon.Search size={42} />
            </span>
            <h1 className="mt-8 text-[24px] font-black tracking-tight">Mencari teman ngobrol…</h1>
            <p className="mt-2 max-w-[260px] text-sm leading-relaxed text-neutral-600">
              Tunggu sebentar, kami sedang mencari pasangan untukmu.
            </p>
            <div className="mt-8 flex items-center gap-1.5">
              <span className="dot h-2.5 w-2.5 rounded-full bg-brand" />
              <span className="dot h-2.5 w-2.5 rounded-full bg-brand" />
              <span className="dot h-2.5 w-2.5 rounded-full bg-brand" />
            </div>
            <Button variant="secondary" size="lg" onClick={cancelSearch} disabled={busy} className="mt-8 w-full max-w-xs">
              Batalkan
            </Button>
          </div>
        )}

        {state.state === "ended" && pair && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center animate-fade-up">
            <span className="grid h-20 w-20 place-items-center rounded-full bg-green-50 text-green-600">
              <Icon.Check size={36} />
            </span>
            <h1 className="mt-4 text-[24px] font-black tracking-tight">Chat selesai</h1>
            <p className="mt-1.5 max-w-[280px] text-sm leading-relaxed text-neutral-600">
              {{
                user_ended: "Kamu mengakhiri chat ini.",
                partner_left: "Lawan bicaramu mengakhiri chat.",
                inactive: "Chat ditutup karena tidak aktif 24 jam.",
                befriended: "Kalian sekarang berteman.",
                reported: "Laporanmu sudah kami terima.",
                blocked: "Kamu memblokir partner ini.",
              }[pair.end_reason] || "Chat ini sudah berakhir."}
            </p>

            <div className="mt-5 grid w-full max-w-xs grid-cols-2 gap-2">
              <div className="rounded-2xl border border-neutral-200 bg-white p-3">
                <p className="text-lg font-black">{fmtDur(pair.stats?.duration_seconds || 0)}</p>
                <p className="text-[11px] text-neutral-500">durasi</p>
              </div>
              <div className="rounded-2xl border border-neutral-200 bg-white p-3">
                <p className="text-lg font-black">{pair.stats?.messages || 0}</p>
                <p className="text-[11px] text-neutral-500">pesan</p>
              </div>
            </div>

            {error && (
              <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-4 w-full max-w-xs text-left">
                {error}
              </Banner>
            )}

            <div className="mt-6 flex w-full max-w-xs gap-2">
              <Button size="lg" onClick={startSearch} disabled={busy} className="flex-1">
                <Icon.Spark size={17} /> Cari lagi
              </Button>
              <Button
                size="lg"
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api("/anon/dismiss", { method: "POST" });
                    setState({ state: "idle", pair: null, messages: [] });
                    setMessages([]);
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Selesai
              </Button>
            </div>

            <div className="mt-4 flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setMenu("report")} disabled={busy}>
                <Icon.Flag size={15} /> Lapor
              </Button>
              <Button size="sm" variant="ghost" className="text-red-500 hover:bg-red-50 hover:text-red-600" onClick={() => doAction(`/pairs/${pair.pair_id}/block`)} disabled={busy}>
                <Icon.Ban size={15} /> Blokir
              </Button>
            </div>
          </div>
        )}
      </div>

      {menu === "filter-locked" && (
        <Sheet title="Filter khusus VIP" subtitle="Fitur pengguna VIP" onClose={() => setMenu(null)}>
          <div className="flex flex-col items-center text-center">
            <span className="grid h-16 w-16 place-items-center rounded-2xl bg-amber-50 text-amber-500">
              <Icon.Lock size={28} />
            </span>
            <p className="mt-3 text-sm leading-relaxed text-neutral-600">
              Pengguna biasa dipasangkan dengan siapa saja secara acak. Upgrade ke VIP untuk memilih gender dan rentang umur lawan bicara, plus prioritas antrean dan Match Call.
            </p>
          </div>
          <Link to="/vip" onClick={() => setMenu(null)} className="mt-5 block">
            <Button size="lg" className="w-full">
              <Icon.Crown size={18} /> Lihat VIP
            </Button>
          </Link>
          <Button variant="ghost" size="lg" onClick={() => setMenu(null)} className="mt-2 w-full">
            Nanti saja
          </Button>
        </Sheet>
      )}

      {menu === "filter" && filter && (
        <Sheet title="Filter pasangan" subtitle="Cari yang" onClose={() => setMenu(null)}>
          <div className="grid grid-cols-3 gap-2">
            {[["any", "Semua"], ["F", "Perempuan"], ["M", "Laki-laki"]].map(([v, l]) => (
              <button
                key={v}
                onClick={() => setFilter({ ...filter, gender_filter: v })}
                className={`rounded-2xl border py-2.5 text-sm font-semibold transition ${
                  filter.gender_filter === v
                    ? "border-brand bg-brand text-white shadow-float"
                    : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                }`}
              >
                {l}
              </button>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <p className="text-sm font-bold">Umur</p>
            <p className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand">
              {filter.min_age} – {filter.max_age} tahun
            </p>
          </div>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="mb-2 flex justify-between text-xs text-neutral-500">
                <span>Paling muda</span>
                <span className="font-bold text-ink">{filter.min_age}</span>
              </span>
              <input
                type="range"
                min={18}
                max={99}
                value={filter.min_age}
                onChange={(e) => setFilter({ ...filter, min_age: Number(e.target.value), max_age: Math.max(Number(e.target.value), filter.max_age) })}
                className="w-full"
              />
            </label>
            <label className="block">
              <span className="mb-2 flex justify-between text-xs text-neutral-500">
                <span>Paling tua</span>
                <span className="font-bold text-ink">{filter.max_age}</span>
              </span>
              <input
                type="range"
                min={18}
                max={99}
                value={filter.max_age}
                onChange={(e) => setFilter({ ...filter, max_age: Math.max(filter.min_age, Number(e.target.value)) })}
                className="w-full"
              />
            </label>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">Jarak maksimal</p>
              <p className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand">
                {filter.max_distance_km ? `${filter.max_distance_km} km` : "Tanpa batas"}
              </p>
            </div>
            <input
              type="range"
              min={0}
              max={500}
              step={5}
              value={filter.max_distance_km || 0}
              onChange={(e) => setFilter({ ...filter, max_distance_km: Number(e.target.value) })}
              className="mt-3 w-full"
            />
            <p className="mt-1 text-[11px] text-neutral-400">
              Hanya berlaku bila kamu dan lawan bicara sama-sama mengaktifkan lokasi (0 = tanpa batas).
            </p>
          </div>

          <div className="mt-6 flex gap-2">
            <Button variant="secondary" size="lg" onClick={() => setMenu(null)} className="flex-1">
              Batal
            </Button>
            <Button size="lg" onClick={saveFilter} className="flex-1">
              Simpan
            </Button>
          </div>
        </Sheet>
      )}

      {menu === "report" && pair && (
        <Sheet
          title="Lapor partner"
          subtitle="Pengguna ini otomatis diblokir dan tidak akan dipertemukan lagi denganmu."
          onClose={() => setMenu(null)}
        >
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            rows={3}
            placeholder="Alasan (opsional)…"
            className={inputCls}
          />
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" size="lg" onClick={() => setMenu(null)} className="flex-1">
              Batal
            </Button>
            <Button
              size="lg"
              className="flex-1 bg-red-600 shadow-none hover:bg-red-700"
              onClick={async () => {
                await doAction(`/pairs/${pair.pair_id}/report`, "POST", { reason: reportReason });
                setMenu(null);
                setReportReason("");
              }}
            >
              Laporkan
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
