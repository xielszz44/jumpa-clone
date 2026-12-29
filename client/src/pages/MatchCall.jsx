import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { connectSocket } from "../lib/socket.js";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Banner, Button, EmptyState, PageLoading, Spinner } from "../components/ui.jsx";

const ICE = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:stun.cloudflare.com:3478"] },
  ],
};

function fmtDur(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function MatchCall() {
  const { user, setUser } = useAuth();
  const [me, setMe] = useState(null);
  const [state, setState] = useState(null); // anon state
  const [pair, setPair] = useState(null);
  const [phase, setPhase] = useState("idle"); // idle | searching | calling | connected | ended
  const [partner, setPartner] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const localSetupPromise = useRef(null);
  const audioRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const pendingIce = useRef([]);
  const pairIdRef = useRef(null);
  const phaseRef = useRef("idle");

  phaseRef.current = phase;

  const applyState = (s) => {
    setState(s);
    if (s?.pair?.kind === "call") {
      setPair(s.pair);
      setPartner(s.pair.partner);
      pairIdRef.current = s.pair.pair_id;
    }
  };

  useEffect(() => {
    Promise.all([api("/me"), api("/anon/state")])
      .then(([m, s]) => {
        setMe(m.user);
        setUser(m.user);
        applyState(s);
        if (s.state === "matched" && s.pair?.kind === "call") {
          setPhase("calling");
          // Sambungkan ulang WebRTC bila pengguna reload saat panggilan aktif
          setupLocal().catch((e) => setError(e.message));
        } else if (s.state === "searching" && s.queue_kind === "call") {
          setPhase("searching");
        }
      })
      .catch(() => {});
  }, [setUser]);

  useEffect(() => {
    const s = connectSocket();
    socketRef.current = s;

    const refresh = () => api("/anon/state").then(applyState).catch(() => {});

    const onState = (d) => {
      applyState(d);
      if (d.state === "matched" && d.pair?.kind === "call" && (phaseRef.current === "searching" || phaseRef.current === "idle")) {
        setPhase("calling");
        setupLocal().catch(() => {});
      }
    };
    const onMatched = (d) => {
      if (d.kind !== "call") return;
      setPartner(d.partner);
      pairIdRef.current = d.pair_id;
      setPair({
        pair_id: d.pair_id,
        started_at: d.started_at,
        end_allowed_at: d.end_allowed_at,
        friend_request: "none",
        friend_request_available_at: d.started_at + 60000,
        partner: d.partner,
        kind: "call",
      });
      setPhase("calling");
      setError("");
      setAudioBlocked(false);
      if (d.initiator) startCall(true);
      else setupLocal().catch((e) => setError(e.message));
      refresh();
    };
    const onSignal = async (d) => {
      if (!pcRef.current && !d.data?.type) return;
      try {
        const data = d.data;
        if (data.type === "offer") {
          await setupLocal();
          await pcRef.current.setRemoteDescription(data.sdp);
          const answer = await pcRef.current.createAnswer();
          await pcRef.current.setLocalDescription(answer);
          s.emit("call:signal", { pair_id: pairIdRef.current, data: { type: "answer", sdp: answer } });
          flushIce();
        } else if (data.type === "answer") {
          await pcRef.current.setRemoteDescription(data.sdp);
          flushIce();
        } else if (data.type === "ice" && data.candidate) {
          if (pcRef.current.remoteDescription) await pcRef.current.addIceCandidate(data.candidate);
          else pendingIce.current.push(data.candidate);
        }
      } catch (e) {
        setError("Gagal menyambungkan panggilan.");
      }
    };
    const onEnded = (d) => {
      if (d.pair_id !== pairIdRef.current) return;
      closeCall();
      setPhase("ended");
      setSeconds(0);
      refresh();
    };
    const onError = (e) => setError(e?.message || "Terjadi kesalahan");

    s.on("anon:state", onState);
    s.on("anon:matched", onMatched);
    s.on("call:signal", onSignal);
    s.on("anon:ended", onEnded);
    s.on("anon:error", onError);
    s.on("anon:friend-request", refresh);
    s.on("anon:friend-request-answer", refresh);
    s.on("friend:created", refresh);
    s.on("connect_error", onError);
    return () => {
      s.off("anon:state", onState);
      s.off("anon:matched", onMatched);
      s.off("call:signal", onSignal);
      s.off("anon:ended", onEnded);
      s.off("anon:error", onError);
      s.off("anon:friend-request", refresh);
      s.off("anon:friend-request-answer", refresh);
      s.off("friend:created", refresh);
      s.off("connect_error", onError);
      closeCall();
    };
  }, []);

  useEffect(() => {
    if (phase !== "connected") return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== "calling" && phase !== "connected") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [phase]);

  function attachRemote(stream) {
    remoteStreamRef.current = stream;
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.play().then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
  }

  // Pastikan stream remote tetap terpasang ke elemen audio setelah render
  useEffect(() => {
    if (audioRef.current && remoteStreamRef.current && audioRef.current.srcObject !== remoteStreamRef.current) {
      attachRemote(remoteStreamRef.current);
    }
  });

  async function setupLocal() {
    if (localStreamRef.current) return;
    if (localSetupPromise.current) return localSetupPromise.current;
    localSetupPromise.current = (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Browser tidak mendukung panggilan suara.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      const pc = new RTCPeerConnection(ICE);
      pcRef.current = pc;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.ontrack = (ev) => {
        const remote = ev.streams?.[0] || new MediaStream([ev.track]);
        attachRemote(remote);
        setPhase("connected");
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate) socketRef.current?.emit("call:signal", { pair_id: pairIdRef.current, data: { type: "ice", candidate: ev.candidate } });
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") setPhase("connected");
        if (pc.connectionState === "failed") setError("Koneksi panggilan gagal. Coba panggilan lagi.");
        if (pc.connectionState === "disconnected") setError("Koneksi panggilan terputus.");
      };
    })();
    try {
      await localSetupPromise.current;
    } finally {
      localSetupPromise.current = null;
    }
  }

  function flushIce() {
    const list = pendingIce.current;
    pendingIce.current = [];
    list.forEach((c) => pcRef.current?.addIceCandidate(c).catch(() => {}));
  }

  async function startCall(initiator) {
    try {
      await setupLocal();
      if (initiator) {
        const offer = await pcRef.current.createOffer();
        await pcRef.current.setLocalDescription(offer);
        socketRef.current.emit("call:signal", { pair_id: pairIdRef.current, data: { type: "offer", sdp: offer } });
      }
    } catch (e) {
      setError(e.message || "Tidak bisa memulai panggilan.");
    }
  }

  function closeCall() {
    if (pcRef.current) {
      try { pcRef.current.close(); } catch {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (audioRef.current) audioRef.current.srcObject = null;
    remoteStreamRef.current = null;
    pendingIce.current = [];
    setAudioBlocked(false);
  }

  function startSearch() {
    setError("");
    setPair(null);
    setPartner(null);
    pairIdRef.current = null;
    setPhase("searching");
    const s = socketRef.current || connectSocket();
    socketRef.current = s;
    s.emit("anon:queue", { kind: "call" });
  }

  function cancelSearch() {
    socketRef.current?.emit("anon:cancel");
    setPair(null);
    setPhase("idle");
  }

  function toggleMute() {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    const next = !muted;
    tracks.forEach((t) => (t.enabled = !next));
    setMuted(next);
  }

  async function enableAudio() {
    try {
      await audioRef.current?.play();
      setAudioBlocked(false);
    } catch {
      setError("Browser memblokir audio. Ketuk sekali lagi atau matikan mode senyap perangkat.");
    }
  }

  async function pairAction(path) {
    if (!pair) return;
    setBusy(true);
    setError("");
    try {
      await api(path, { method: "POST" });
      const st = await api("/anon/state");
      applyState(st);
    } catch (e) {
      setError(e.message || "Gagal memproses permintaan.");
    } finally {
      setBusy(false);
    }
  }

  async function endCall() {
    setBusy(true);
    setError("");
    try {
      await api("/anon/end", { method: "POST" });
    } catch (e) {
      setError(e.message || "Belum bisa mengakhiri panggilan.");
      setBusy(false);
      return;
    }
    closeCall();
    setPhase("ended");
    setBusy(false);
    api("/anon/state").then(applyState).catch(() => {});
  }

  async function dismiss() {
    await api("/anon/dismiss", { method: "POST" }).catch(() => {});
    closeCall();
    setPartner(null);
    setPair(null);
    pairIdRef.current = null;
    setSeconds(0);
    setPhase("idle");
    api("/anon/state").then(applyState).catch(() => {});
  }

  if (!me) return <PageLoading />;

  if (!me.vip) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-cream px-6 text-center">
        <span className="grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-white shadow-float">
          <Icon.Lock size={40} />
        </span>
        <h1 className="mt-6 text-[24px] font-black tracking-tight">Match Call khusus VIP</h1>
        <p className="mt-2 max-w-[280px] text-sm leading-relaxed text-neutral-600">
          Fitur panggilan suara acak hanya tersedia untuk pengguna VIP. Upgrade VIP untuk membuka Match Call, prioritas antrean, dan filter pasangan.
        </p>
        <Link to="/vip" className="mt-7 w-full max-w-xs">
          <Button size="lg" className="w-full">
            <Icon.Spark size={18} /> Upgrade ke VIP
          </Button>
        </Link>
        <Link to="/match" className="mt-3 text-sm font-semibold text-neutral-500 hover:text-ink">
          ← Kembali ke Anon Chat
        </Link>
      </div>
    );
  }

  const canEnd = pair && now >= (pair.end_allowed_at || 0);
  const canFriendReq = pair && now >= (pair.friend_request_available_at || 0);
  const leftFriend = pair ? Math.max(0, Math.ceil(((pair.friend_request_available_at || 0) - now) / 1000)) : 0;
  const fr = pair?.friend_request || "none";

  return (
    <div className="flex h-full flex-col bg-cream">
      <audio ref={audioRef} autoPlay playsInline className="hidden" />
      <header className="safe-top flex items-center gap-2.5 border-b border-neutral-100 bg-white px-4 py-3">
        <Link
          to="/match"
          className="grid h-10 w-10 place-items-center rounded-xl text-neutral-500 transition hover:bg-neutral-100"
          aria-label="Kembali"
        >
          <Icon.ArrowLeft size={20} />
        </Link>
        <div className="flex-1">
          <p className="text-[15px] font-bold leading-tight">Match Call</p>
          <p className="text-xs text-neutral-500">Panggilan suara acak · khusus VIP</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-700">
          <Icon.Spark size={12} /> VIP
        </span>
      </header>

      <div className="chat-scroll flex-1 overflow-y-auto">
        {phase === "idle" && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center animate-fade-up">
            <span className="grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-white shadow-float">
              <Icon.Phone size={44} />
            </span>
            <h1 className="mt-6 text-[24px] font-black leading-tight tracking-tight">Panggilan suara dengan orang baru</h1>
            <p className="mt-2 max-w-[280px] text-sm leading-relaxed text-neutral-600">
              Kamu dipasangkan acak dengan pengguna VIP lain yang sedang online. Identitas tetap anonim — hanya gender dan umur yang terlihat.
            </p>
            <div className="mt-8 flex w-full max-w-xs gap-2">
              <Button size="lg" onClick={startSearch} disabled={busy} className="flex-1">
                <Icon.Spark size={18} /> Mulai panggilan
              </Button>
            </div>
            {error && (
              <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-4 w-full max-w-xs text-left">
                {error}
              </Banner>
            )}
          </div>
        )}

        {phase === "searching" && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center animate-fade-up">
            <span className="relative grid h-28 w-28 place-items-center rounded-full bg-amber-50 text-amber-500 radar">
              <Icon.Search size={42} />
            </span>
            <h1 className="mt-8 text-[24px] font-black tracking-tight">Mencari lawan bicara VIP…</h1>
            <p className="mt-2 max-w-[260px] text-sm leading-relaxed text-neutral-600">
              Panggilan tersambung begitu ada pengguna VIP lain yang online.
            </p>
            <Button variant="secondary" size="lg" onClick={cancelSearch} className="mt-8 w-full max-w-xs">
              Batalkan
            </Button>
          </div>
        )}

        {(phase === "calling" || phase === "connected") && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center animate-fade-up">
            <div className="relative">
              <Avatar label={(partner?.gender_label || "?")[0]} size={112} className="text-4xl" />
              {phase === "calling" && (
                <span className="absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-white shadow-soft">
                  <Spinner className="h-4 w-4" />
                </span>
              )}
            </div>
            <h1 className="mt-6 text-[22px] font-black tracking-tight">{partner?.label || "Lawan bicara"}</h1>
            <p className="mt-1 text-sm font-medium text-neutral-500">
              {phase === "connected" ? `Terhubung · ${fmtDur(seconds)}` : "Menghubungkan panggilan…"}
            </p>

            {audioBlocked && (
              <Banner tone="info" icon={<Icon.Phone size={16} />} className="mt-4 w-full max-w-xs text-left">
                Audio belum aktif. <button onClick={enableAudio} className="font-bold underline">Ketuk untuk mengaktifkan suara</button>.
              </Banner>
            )}
            {error && (
              <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-4 w-full max-w-xs text-left">
                {error}
              </Banner>
            )}

            {/* Tambah teman, sama seperti Anon Chat */}
            <div className="mt-5 flex w-full max-w-xs items-center justify-center">
              {fr === "none" && (
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => pairAction(`/pairs/${pair.pair_id}/friend-request`)}
                  disabled={busy || !canFriendReq}
                  title={canFriendReq ? "Tambah teman" : "Bisa setelah panggilan 1 menit"}
                >
                  <Icon.UserPlus size={15} />
                  {canFriendReq ? "Tambah teman" : `Tambah teman dalam ${leftFriend}s`}
                </Button>
              )}
              {fr === "sent" && (
                <span className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-neutral-100 px-3 text-xs font-semibold text-neutral-500">
                  <Icon.Clock size={14} /> Permintaan terkirim · menunggu
                </span>
              )}
              {fr === "received" && (
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => pairAction(`/pairs/${pair.pair_id}/friend-request/accept`)} disabled={busy}>
                    Terima teman
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => pairAction(`/pairs/${pair.pair_id}/friend-request/decline`)} disabled={busy}>
                    Tolak
                  </Button>
                </div>
              )}
              {fr === "friends" && (
                <span className="inline-flex h-9 items-center gap-1 rounded-xl bg-green-50 px-3 text-xs font-semibold text-green-700">
                  <Icon.Check size={14} /> Sudah berteman
                </span>
              )}
            </div>

            <div className="mt-8 flex items-center gap-4">
              <button
                onClick={toggleMute}
                className={`grid h-16 w-16 place-items-center rounded-full border transition ${
                  muted ? "border-neutral-300 bg-neutral-100 text-neutral-600" : "border-neutral-200 bg-white text-ink shadow-soft"
                }`}
                aria-label={muted ? "Nyalakan mikrofon" : "Bisukan mikrofon"}
              >
                {muted ? <Icon.MicOff size={22} /> : <Icon.Mic size={22} />}
              </button>
              <button
                onClick={endCall}
                disabled={busy || !canEnd}
                className="grid h-20 w-20 place-items-center rounded-full bg-red-500 text-white shadow-float transition hover:bg-red-600 active:scale-95 disabled:opacity-40"
                aria-label="Akhiri panggilan"
              >
                <Icon.X size={30} />
              </button>
            </div>
            <p className="mt-3 text-xs text-neutral-400">
              {!canEnd
                ? `Akhiri panggilan tersedia dalam ${Math.max(0, Math.ceil(((pair?.end_allowed_at || 0) - now) / 1000))}s`
                : muted ? "Mikrofon dibisukan" : "Mikrofon aktif"}
            </p>
          </div>
        )}

        {phase === "ended" && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center animate-fade-up">
            <span className="grid h-20 w-20 place-items-center rounded-full bg-green-50 text-green-600">
              <Icon.Check size={36} />
            </span>
            <h1 className="mt-4 text-[24px] font-black tracking-tight">Panggilan selesai</h1>
            <p className="mt-1.5 max-w-[280px] text-sm leading-relaxed text-neutral-600">
              {seconds > 0 ? `Kamu berbicara selama ${fmtDur(seconds)}.` : "Panggilan telah berakhir."}
            </p>
            <div className="mt-7 flex w-full max-w-xs gap-2">
              <Button size="lg" onClick={() => { setSeconds(0); startSearch(); }} disabled={busy} className="flex-1">
                <Icon.Spark size={17} /> Panggilan lagi
              </Button>
              <Button size="lg" variant="secondary" onClick={dismiss} disabled={busy}>
                Selesai
              </Button>
            </div>
            {error && (
              <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-4 w-full max-w-xs text-left">
                {error}
              </Banner>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
