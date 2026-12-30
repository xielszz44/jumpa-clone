import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "./api.js";
import { connectSocket } from "./socket.js";
import { CallEngine } from "./call.js";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Banner, Spinner } from "../components/ui.jsx";

const CallCtx = createContext(null);

export function useFriendCall() {
  return useContext(CallCtx);
}

function fmtDur(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const DEFAULT_TITLE = document.title;

export function CallProvider({ children }) {
  const navigate = useNavigate();
  const [phase, setPhase] = useState("idle"); // idle | incoming | ringing | calling | connected
  const [peer, setPeer] = useState(null); // { id, name, photo, gender }
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const audioRef = useRef(null);
  const engineRef = useRef(null);
  const socketRef = useRef(null);
  const callIdRef = useRef(null);
  const phaseRef = useRef("idle");
  const ringCtxRef = useRef(null);
  const ringTimerRef = useRef(null);
  const vibrateTimerRef = useRef(null);
  const noticeTimerRef = useRef(null);
  phaseRef.current = phase;
  const answerRef = useRef(null);

  const showNotice = useCallback((text) => {
    setNotice(text);
    clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(""), 3500);
  }, []);

  const stopRing = useCallback(() => {
    clearInterval(ringTimerRef.current);
    clearInterval(vibrateTimerRef.current);
    ringTimerRef.current = null;
    vibrateTimerRef.current = null;
    if (ringCtxRef.current) {
      ringCtxRef.current.close().catch(() => {});
      ringCtxRef.current = null;
    }
    document.title = DEFAULT_TITLE;
    if (navigator.vibrate) navigator.vibrate(0);
  }, []);

  const startRing = useCallback((name) => {
    stopRing();
    document.title = `📞 Panggilan dari ${name} · NgobrolYuk`;
    if (navigator.vibrate) {
      navigator.vibrate([250, 180, 250]);
      vibrateTimerRef.current = setInterval(() => navigator.vibrate([250, 180, 250]), 1800);
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      ringCtxRef.current = ctx;
      ctx.resume().catch(() => {});
      const beep = () => {
        if (ringCtxRef.current !== ctx) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(660, t);
        osc.frequency.setValueAtTime(880, t + 0.16);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.42);
      };
      beep();
      ringTimerRef.current = setInterval(beep, 1600);
    } catch {
      /* audio tidak tersedia, overlay tetap tampil */
    }
    // Bila Web Push aktif, service worker yang menampilkan notifikasi (hindari dobel).
    Promise.resolve()
      .then(async () => {
        if (!("serviceWorker" in navigator) || typeof Notification === "undefined") return false;
        if (Notification.permission !== "granted") return false;
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager?.getSubscription();
        return !!sub;
      })
      .catch(() => false)
      .then((hasPush) => {
        if (hasPush) return;
        try {
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            const n = new Notification(`Panggilan dari ${name}`, {
              body: "Temanmu menghubungimu via suara di NgobrolYuk",
              tag: "ngobrolyuk-friend-call",
              requireInteraction: true,
            });
            n.onclick = () => {
              window.focus();
              n.close();
            };
          }
        } catch {
          /* notifikasi browser tidak didukung */
        }
      });
  }, [stopRing]);

  const endCall = useCallback((reason) => {
    const cid = callIdRef.current;
    if (cid) socketRef.current?.emit("friend:call-end", { call_id: cid });
    stopRing();
    engineRef.current?.close();
    callIdRef.current = null;
    setPeer(null);
    setSeconds(0);
    setMuted(false);
    setAudioBlocked(false);
    setError("");
    setPhase("idle");
    if (reason) {
      if (reason === "declined") showNotice("Panggilan ditolak.");
      else if (reason === "missed") showNotice("Panggilan tidak dijawab.");
      else if (reason === "removed") showNotice("Pertemanan telah dihapus.");
      else if (reason === "disconnected") showNotice("Panggilan terputus.");
      else if (reason !== "ended") showNotice("Panggilan selesai.");
    }
  }, [showNotice, stopRing]);

  const start = useCallback((friendId, info) => {
    if (phaseRef.current === "incoming" && Number(peer?.id) === Number(friendId)) {
      answerRef.current?.(true);
      return;
    }
    if (phaseRef.current !== "idle") return;
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
    const fid = Number(friendId);
    setPeer(info ? { ...info, id: fid } : { id: fid, name: "Teman" });
    setError("");
    setNotice("");
    setMuted(false);
    setPhase("ringing");
    const s = connectSocket();
    socketRef.current = s;
    s.emit("friend:call", { friend_id: fid });
    if (!info) {
      api(`/friends/${fid}`).then((d) => {
        if (phaseRef.current !== "idle") setPeer((p) => ({ ...p, ...d.friend, id: fid }));
      }).catch(() => {});
    }
  }, [peer]);

  const answer = useCallback((accept) => {
    const cid = callIdRef.current;
    if (!cid) return;
    stopRing();
    socketRef.current?.emit("friend:call-answer", { call_id: cid, accept });
    if (!accept) {
      engineRef.current?.close();
      callIdRef.current = null;
      setPeer(null);
      setPhase("idle");
      return;
    }
    setError("");
    setPhase("calling");
  }, [stopRing]);
  answerRef.current = answer;

  useEffect(() => {
    const s = connectSocket();
    socketRef.current = s;
    engineRef.current = new CallEngine({
      audioEl: () => audioRef.current,
      onSignal: (data) => s.emit("friend:call-signal", { call_id: callIdRef.current, data }),
      onStatus: ({ connected, audioBlocked: blocked, error: err }) => {
        if (connected) setPhase((p) => (p === "calling" ? "connected" : p));
        if (blocked !== undefined) setAudioBlocked(blocked);
        if (err !== undefined) setError(err);
      },
    });

    const onIncoming = (d) => {
      if (phaseRef.current !== "idle") {
        s.emit("friend:call-end", { call_id: d.call_id });
        return;
      }
      callIdRef.current = d.call_id;
      setPeer({ id: d.from, name: d.name || "Teman", photo: d.photo || null });
      setError("");
      setNotice("");
      setMuted(false);
      setPhase("incoming");
      startRing(d.name || "Teman");
    };
    const onCalling = (d) => {
      if (phaseRef.current === "idle") {
        callIdRef.current = d.call_id;
        setPeer((p) => ({ ...p, id: d.friend_id }));
        setPhase("ringing");
      }
    };
    const onCallError = (d) => {
      setError(d.message || "Tidak bisa memulai panggilan.");
      if (phaseRef.current === "ringing" || phaseRef.current === "calling") setPhase("idle");
    };
    const onStarted = (d) => {
      if (d.call_id !== callIdRef.current) return;
      stopRing();
      if (phaseRef.current === "connected") {
        engineRef.current?.resumeAudio();
        return;
      }
      setPhase("calling");
      setError("");
      if (d.initiator) engineRef.current?.createOffer().catch((e) => setError(e.message));
      else engineRef.current?.start().catch((e) => setError(e.message));
    };
    const onSignal = (d) => {
      if (d.call_id !== callIdRef.current) return;
      engineRef.current?.handleSignal(d.data).catch(() => setError("Gagal menyambungkan panggilan."));
    };
    const onEnded = (d) => {
      if (callIdRef.current && d.call_id !== callIdRef.current) return;
      endCall(d.reason || "ended");
    };
    const onVisibility = () => {
      if (document.hidden) return;
      connectSocket();
      if (phaseRef.current === "connected") engineRef.current?.resumeAudio();
    };

    s.on("friend:call-incoming", onIncoming);
    s.on("friend:calling", onCalling);
    s.on("friend:call-error", onCallError);
    s.on("friend:call-started", onStarted);
    s.on("friend:call-signal", onSignal);
    s.on("friend:call-ended", onEnded);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      s.off("friend:call-incoming", onIncoming);
      s.off("friend:calling", onCalling);
      s.off("friend:call-error", onCallError);
      s.off("friend:call-started", onStarted);
      s.off("friend:call-signal", onSignal);
      s.off("friend:call-ended", onEnded);
      document.removeEventListener("visibilitychange", onVisibility);
      if (callIdRef.current) s.emit("friend:call-end", { call_id: callIdRef.current });
      stopRing();
      engineRef.current?.close();
      clearTimeout(noticeTimerRef.current);
    };
  }, [endCall, startRing, stopRing]);

  useEffect(() => {
    if (phase !== "connected") return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  function toggleMute() {
    setMuted(engineRef.current?.setMuted(!muted) ?? !muted);
  }

  const isIncoming = phase === "incoming";
  const displayName = peer?.name || "Teman";

  return (
    <CallCtx.Provider value={{ start, endCall, phase, peer }}>
      {children}
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      {notice && phase === "idle" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex justify-center px-4">
          <Banner tone="neutral" icon={<Icon.Info size={15} />} className="pointer-events-auto shadow-soft">
            {notice}
          </Banner>
        </div>
      )}

      {phase !== "idle" && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-ink/95 px-6 text-center text-white backdrop-blur-md animate-fade-up">
          <div className="relative">
            <Avatar
              label={displayName[0].toUpperCase()}
              src={peer?.photo}
              size={112}
              tone={peer?.gender === "F" ? "brand" : "neutral"}
              className="ring-4 ring-white/15"
            />
            {(phase === "ringing" || phase === "calling") && (
              <span className="absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full border-2 border-white/20 bg-white/10">
                <Spinner className="h-4 w-4 text-white" />
              </span>
            )}
          </div>

          <h2 className="mt-6 text-[22px] font-black tracking-tight">{displayName}</h2>
          <p className="mt-1 text-sm text-white/70">
            {isIncoming
              ? "Panggilan suara masuk…"
              : phase === "ringing"
                ? "Memanggil…"
                : phase === "calling"
                  ? "Menghubungkan audio…"
                  : `Terhubung · ${fmtDur(seconds)}`}
          </p>
          {phase === "ringing" && (
            <p className="mt-1 text-xs text-white/45">Teman akan melihat notifikasi saat membuka aplikasi</p>
          )}

          {audioBlocked && phase === "connected" && (
            <button
              onClick={() => engineRef.current?.resumeAudio()}
              className="mt-5 rounded-2xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              Audio belum aktif · ketuk untuk mengaktifkan suara
            </button>
          )}
          {error && (
            <Banner tone="danger" icon={<Icon.X size={15} />} className="mt-4 w-full max-w-xs text-left">
              {error}
            </Banner>
          )}

          {isIncoming ? (
            <div className="mt-9 flex w-full max-w-xs items-center gap-4">
              <button
                onClick={() => answer(false)}
                className="grid h-16 w-16 place-items-center rounded-full bg-red-500 text-white shadow-float transition hover:bg-red-600 active:scale-95"
                aria-label="Tolak panggilan"
              >
                <Icon.X size={26} />
              </button>
              <button
                onClick={() => answer(true)}
                className="grid h-16 w-16 place-items-center rounded-full bg-green-500 text-white shadow-float transition hover:bg-green-600 active:scale-95"
                aria-label="Terima panggilan"
              >
                <Icon.Phone size={26} />
              </button>
            </div>
          ) : (
            <div className="mt-9 flex items-center gap-4">
              <button
                onClick={toggleMute}
                className={`grid h-16 w-16 place-items-center rounded-full border transition ${
                  muted ? "border-white/20 bg-white/15 text-white" : "border-white/20 bg-white/10 text-white hover:bg-white/20"
                }`}
                aria-label={muted ? "Nyalakan mikrofon" : "Bisukan mikrofon"}
              >
                {muted ? <Icon.MicOff size={22} /> : <Icon.Mic size={22} />}
              </button>
              <button
                onClick={() => endCall("ended")}
                className="grid h-20 w-20 place-items-center rounded-full bg-red-500 text-white shadow-float transition hover:bg-red-600 active:scale-95"
                aria-label="Akhiri panggilan"
              >
                <Icon.X size={30} />
              </button>
            </div>
          )}
          <button
            onClick={() => { if (peer?.id) navigate(`/teman/${peer.id}`); }}
            className="mt-6 text-xs font-semibold text-white/55 underline decoration-white/30 underline-offset-4 hover:text-white"
          >
            Buka chat teman
          </button>
          <p className="mt-3 text-xs text-white/50">
            {isIncoming ? "Suara terenkripsi · hanya kalian berdua" : muted ? "Mikrofon dibisukan" : "Mikrofon aktif"}
          </p>
        </div>
      )}
    </CallCtx.Provider>
  );
}
