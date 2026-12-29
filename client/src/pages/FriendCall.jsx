import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { connectSocket } from "../lib/socket.js";
import { CallEngine } from "../lib/call.js";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Banner, Spinner } from "../components/ui.jsx";

function fmtDur(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const FriendCall = forwardRef(function FriendCall({ friendId, profile }, ref) {
  const [phase, setPhase] = useState("idle"); // idle | incoming | ringing | calling | connected
  const [caller, setCaller] = useState(null);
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
  phaseRef.current = phase;

  const name = profile?.display_name || profile?.username || "Teman";

  function endCall() {
    const cid = callIdRef.current;
    if (cid) socketRef.current?.emit("friend:call-end", { call_id: cid });
    engineRef.current?.close();
    callIdRef.current = null;
    setSeconds(0);
    setMuted(false);
    setAudioBlocked(false);
    setPhase("idle");
  }

  function start() {
    if (phaseRef.current !== "idle") return;
    setNotice("");
    setError("");
    setMuted(false);
    setPhase("ringing");
    const s = connectSocket();
    socketRef.current = s;
    s.emit("friend:call", { friend_id: Number(friendId) });
  }

  useImperativeHandle(ref, () => ({ start }), [friendId]);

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
      if (Number(d.from) !== Number(friendId)) return;
      if (phaseRef.current !== "idle") {
        s.emit("friend:call-end", { call_id: d.call_id });
        return;
      }
      callIdRef.current = d.call_id;
      setCaller({ name: d.name, photo: d.photo });
      setError("");
      setNotice("");
      setMuted(false);
      setPhase("incoming");
    };
    const onCalling = (d) => {
      if (Number(d.friend_id) !== Number(friendId)) return;
      callIdRef.current = d.call_id;
      setPhase("ringing");
    };
    const onCallError = (d) => {
      setError(d.message || "Tidak bisa memulai panggilan.");
      if (phaseRef.current === "ringing" || phaseRef.current === "calling") setPhase("idle");
    };
    const onStarted = (d) => {
      if (d.call_id !== callIdRef.current) return;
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
      engineRef.current?.close();
      callIdRef.current = null;
      setSeconds(0);
      setMuted(false);
      setAudioBlocked(false);
      setCaller(null);
      setPhase("idle");
      if (d.reason === "declined") setNotice("Panggilan ditolak.");
      else if (d.reason === "missed") setNotice("Panggilan tidak dijawab.");
      else if (d.reason === "removed") setNotice("Pertemanan telah dihapus.");
      else if (d.reason === "disconnected") setNotice("Panggilan terputus.");
    };

    s.on("friend:call-incoming", onIncoming);
    s.on("friend:calling", onCalling);
    s.on("friend:call-error", onCallError);
    s.on("friend:call-started", onStarted);
    s.on("friend:call-signal", onSignal);
    s.on("friend:call-ended", onEnded);
    return () => {
      s.off("friend:call-incoming", onIncoming);
      s.off("friend:calling", onCalling);
      s.off("friend:call-error", onCallError);
      s.off("friend:call-started", onStarted);
      s.off("friend:call-signal", onSignal);
      s.off("friend:call-ended", onEnded);
      if (callIdRef.current) s.emit("friend:call-end", { call_id: callIdRef.current });
      engineRef.current?.close();
    };
  }, [friendId]);

  useEffect(() => {
    if (phase !== "connected") return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  function answer(accept) {
    const cid = callIdRef.current;
    if (!cid) return;
    socketRef.current?.emit("friend:call-answer", { call_id: cid, accept });
    if (!accept) {
      engineRef.current?.close();
      callIdRef.current = null;
      setCaller(null);
      setPhase("idle");
      setNotice("");
    } else {
      setCaller(null);
      setError("");
      setPhase("calling");
    }
  }

  function toggleMute() {
    setMuted(engineRef.current?.setMuted(!muted) ?? !muted);
  }

  function enableAudio() {
    engineRef.current?.resumeAudio();
  }

  const isIncoming = phase === "incoming";
  const displayName = isIncoming ? caller?.name || "Teman" : name;
  const displayPhoto = isIncoming ? caller?.photo : profile?.photo;

  return (
    <>
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      {notice && phase === "idle" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-30 flex justify-center px-4">
          <Banner tone="neutral" icon={<Icon.Info size={15} />} className="pointer-events-auto shadow-soft">
            {notice}
          </Banner>
        </div>
      )}

      {phase !== "idle" && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-ink/95 px-6 text-center text-white backdrop-blur-md animate-fade-up">
          <div className="relative">
            <Avatar
              label={displayName[0].toUpperCase()}
              src={displayPhoto}
              size={112}
              tone={profile?.gender === "F" ? "brand" : "neutral"}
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

          {audioBlocked && phase === "connected" && (
            <button
              onClick={enableAudio}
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
                onClick={endCall}
                className="grid h-20 w-20 place-items-center rounded-full bg-red-500 text-white shadow-float transition hover:bg-red-600 active:scale-95"
                aria-label="Akhiri panggilan"
              >
                <Icon.X size={30} />
              </button>
            </div>
          )}
          <p className="mt-3 text-xs text-white/50">
            {isIncoming ? "Suara terenkripsi · hanya kalian berdua" : muted ? "Mikrofon dibisukan" : "Mikrofon aktif"}
          </p>
        </div>
      )}
    </>
  );
});

export default FriendCall;
