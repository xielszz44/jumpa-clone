import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { connectSocket } from "../lib/socket.js";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Banner, Button, EmptyState, PageLoading, Spinner } from "../components/ui.jsx";

const ICE = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

function fmtDur(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function MatchCall() {
  const { user, setUser } = useAuth();
  const [me, setMe] = useState(null);
  const [state, setState] = useState(null); // anon state
  const [phase, setPhase] = useState("idle"); // idle | searching | calling | connected | ended
  const [partner, setPartner] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const initiatorRef = useRef(false);
  const remoteDescSet = useRef(false);
  const pendingIce = useRef([]);
  const pairIdRef = useRef(null);

  useEffect(() => {
    Promise.all([api("/me"), api("/anon/state")])
      .then(([m, s]) => {
        setMe(m.user);
        setUser(m.user);
        setState(s);
        if (s.state === "matched" && s.pair?.kind === "call") {
          setPartner(s.pair.partner);
          pairIdRef.current = s.pair.pair_id;
          setPhase("calling");
        } else if (s.state === "searching" && s.queue_kind === "call") {
          setPhase("searching");
        }
      })
      .catch(() => {});
  }, [setUser]);

  useEffect(() => {
    const s = connectSocket();
    socketRef.current = s;

    const onMatched = (d) => {
      if (d.kind !== "call") return;
      setPartner(d.partner);
      pairIdRef.current = d.pair_id;
      initiatorRef.current = !!d.initiator;
      setState({ state: "matched", pair: { ...d, kind: "call" }, messages: [] });
      setPhase("calling");
      setError("");
      if (d.initiator) startCall(true);
      else setupLocal().catch((e) => setError(e.message));
    };
    const onSignal = async (d) => {
      if (!pcRef.current && !d.data?.type) return;
      try {
        const data = d.data;
        if (data.type === "offer") {
          await setupLocal();
          await pcRef.current.setRemoteDescription(data.sdp);
          remoteDescSet.current = true;
          const answer = await pcRef.current.createAnswer();
          await pcRef.current.setLocalDescription(answer);
          s.emit("call:signal", { pair_id: pairIdRef.current, data: { type: "answer", sdp: answer } });
          flushIce();
        } else if (data.type === "answer") {
          await pcRef.current.setRemoteDescription(data.sdp);
          remoteDescSet.current = true;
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
      api("/anon/state").then((st) => setState(st)).catch(() => {});
    };
    const onError = (e) => setError(e?.message || "Terjadi kesalahan");

    s.on("anon:matched", onMatched);
    s.on("call:signal", onSignal);
    s.on("anon:ended", onEnded);
    s.on("anon:error", onError);
    return () => {
      s.off("anon:matched", onMatched);
      s.off("call:signal", onSignal);
      s.off("anon:ended", onEnded);
      s.off("anon:error", onError);
      closeCall();
    };
  }, []);

  useEffect(() => {
    if (phase !== "connected") return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  async function setupLocal() {
    if (localStreamRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Browser tidak mendukung panggilan suara.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    localStreamRef.current = stream;
    const pc = new RTCPeerConnection(ICE);
    pcRef.current = pc;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.ontrack = () => setPhase("connected");
    pc.onicecandidate = (ev) => {
      if (ev.candidate) socketRef.current.emit("call:signal", { pair_id: pairIdRef.current, data: { type: "ice", candidate: ev.candidate } });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") setPhase("connected");
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        setError("Koneksi panggilan terputus.");
      }
    };
  }

  function flushIce() {
    const list = pendingIce.current;
    pendingIce.current = [];
    list.forEach((c) => pcRef.current.addIceCandidate(c).catch(() => {}));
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
    remoteDescSet.current = false;
    pendingIce.current = [];
  }

  function startSearch() {
    setError("");
    setPhase("searching");
    socketRef.current.emit("anon:queue", { kind: "call" });
  }

  function cancelSearch() {
    socketRef.current.emit("anon:cancel");
    setPhase("idle");
  }

  function toggleMute() {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    const next = !muted;
    tracks.forEach((t) => (t.enabled = !next));
    setMuted(next);
  }

  async function endCall() {
    setBusy(true);
    try {
      await api("/anon/end", { method: "POST" });
    } catch {}
    closeCall();
    setPhase("ended");
    setBusy(false);
    api("/anon/state").then((st) => setState(st)).catch(() => {});
  }

  async function dismiss() {
    await api("/anon/dismiss", { method: "POST" }).catch(() => {});
    closeCall();
    setPartner(null);
    pairIdRef.current = null;
    setSeconds(0);
    setPhase("idle");
    api("/anon/state").then((st) => setState(st)).catch(() => {});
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

  return (
    <div className="flex h-full flex-col bg-cream">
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

            {error && (
              <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-4 w-full max-w-xs text-left">
                {error}
              </Banner>
            )}

            <div className="mt-10 flex items-center gap-4">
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
                disabled={busy}
                className="grid h-20 w-20 place-items-center rounded-full bg-red-500 text-white shadow-float transition hover:bg-red-600 active:scale-95 disabled:opacity-50"
                aria-label="Akhiri panggilan"
              >
                <Icon.X size={30} />
              </button>
            </div>
            <p className="mt-3 text-xs text-neutral-400">{muted ? "Mikrofon dibisukan" : "Mikrofon aktif"}</p>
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
