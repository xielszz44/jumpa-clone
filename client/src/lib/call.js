/* Mesin WebRTC audio bersama untuk Panggilan Teman & Match Call.
   Fokus stabilitas: STUN ganda, Opus diprioritaskan, noise suppression,
   antrean ICECandidate, dan ICE restart otomatis saat jaringan berubah. */
const RTC_CONFIG = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:stun2.l.google.com:19302"] },
    { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.nextcloud.com:443"] },
  ],
  iceCandidatePoolSize: 4,
};

const AUDIO_CONSTRAINTS = {
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
    sampleRate: 48000,
  },
  video: false,
};

export class CallEngine {
  constructor({ audioEl, onSignal, onStatus }) {
    this.getAudioEl = typeof audioEl === "function" ? audioEl : () => audioEl;
    this.onSignal = onSignal || (() => {});
    this.onStatus = onStatus || (() => {});
    this.pc = null;
    this.localStream = null;
    this.remoteStream = null;
    this.pendingIce = [];
    this.starting = null;
    this.restartTimer = null;
    this.closed = false;
    this.muted = false;
  }

  get hasPeer() {
    return !!this.pc;
  }

  attach() {
    const el = this.getAudioEl();
    if (!el || !this.remoteStream) return;
    if (el.srcObject !== this.remoteStream) el.srcObject = this.remoteStream;
    const p = el.play();
    if (p && typeof p.then === "function") {
      p.then(() => this.onStatus({ audioBlocked: false })).catch(() => this.onStatus({ audioBlocked: true }));
    }
  }

  preferOpus() {
    try {
      const codecs = RTCRtpReceiver.getCapabilities?.("audio")?.codecs || [];
      const opus = codecs.filter((c) => c.mimeType.toLowerCase().includes("opus"));
      if (!opus.length) return;
      const ordered = [...opus, ...codecs.filter((c) => !opus.includes(c))];
      this.pc?.getTransceivers().forEach((t) => {
        if (t.receiver?.track?.kind === "audio") t.setCodecPreferences(ordered);
      });
    } catch {
      /* browser tidak mendukung setCodecPreferences, tetap pakai default */
    }
  }

  async start() {
    if (this.pc && !this.closed) return;
    if (this.starting) return this.starting;
    this.starting = (async () => {
      this.closed = false;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Browser tidak mendukung panggilan suara.");
      const stream = await navigator.mediaDevices.getUserMedia(AUDIO_CONSTRAINTS);
      if (this.closed) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.localStream = stream;
      const pc = new RTCPeerConnection(RTC_CONFIG);
      this.pc = pc;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      this.preferOpus();

      pc.ontrack = (ev) => {
        const remote = ev.streams?.[0] || new MediaStream([ev.track]);
        this.remoteStream = remote;
        this.attach();
        this.onStatus({ connected: true, error: "" });
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate && !this.closed) this.onSignal({ type: "ice", candidate: ev.candidate });
      };
      pc.oniceconnectionstatechange = () => {
        const st = pc.iceConnectionState;
        if (st === "connected" || st === "completed") {
          clearTimeout(this.restartTimer);
          this.onStatus({ connected: true, error: "" });
        } else if (st === "disconnected") {
          clearTimeout(this.restartTimer);
          this.restartTimer = setTimeout(() => {
            if (!this.closed && !["connected", "completed"].includes(pc.iceConnectionState)) this.restartIce();
          }, 2500);
        } else if (st === "failed") {
          this.restartIce();
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") this.onStatus({ connected: true, error: "" });
        else if (pc.connectionState === "failed") this.onStatus({ error: "Koneksi sempat terputus, mencoba menyambung ulang…" });
      };
    })();
    try {
      await this.starting;
    } finally {
      this.starting = null;
    }
  }

  async flushIce() {
    const list = this.pendingIce;
    this.pendingIce = [];
    for (const c of list) {
      await this.pc?.addIceCandidate(c).catch(() => {});
    }
  }

  async createOffer({ restart = false } = {}) {
    await this.start();
    if (this.closed || !this.pc) return;
    const offer = await this.pc.createOffer(restart ? { iceRestart: true } : undefined);
    await this.pc.setLocalDescription(offer);
    this.onSignal({ type: "offer", sdp: this.pc.localDescription });
  }

  async handleSignal(data) {
    if (!data || this.closed) return;
    if (data.type === "offer") {
      await this.start();
      if (this.closed || !this.pc) return;
      await this.pc.setRemoteDescription(data.sdp);
      await this.flushIce();
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      this.onSignal({ type: "answer", sdp: this.pc.localDescription });
    } else if (data.type === "answer") {
      await this.start();
      if (this.closed || !this.pc) return;
      await this.pc.setRemoteDescription(data.sdp);
      await this.flushIce();
    } else if (data.type === "ice" && data.candidate) {
      await this.start();
      if (this.closed || !this.pc) return;
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(data.candidate).catch(() => {});
      else this.pendingIce.push(data.candidate);
    }
  }

  async restartIce() {
    if (this.closed || !this.pc) return;
    try {
      await this.createOffer({ restart: true });
    } catch {
      this.onStatus({ error: "Koneksi panggilan gagal dipulihkan. Coba akhiri lalu panggil ulang." });
    }
  }

  setMuted(muted) {
    this.muted = muted;
    this.localStream?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    return this.muted;
  }

  resumeAudio() {
    this.attach();
  }

  close() {
    this.closed = true;
    clearTimeout(this.restartTimer);
    try {
      this.pc?.close();
    } catch {}
    this.localStream?.getTracks().forEach((t) => t.stop());
    const el = this.getAudioEl();
    if (el) el.srcObject = null;
    this.pc = null;
    this.localStream = null;
    this.remoteStream = null;
    this.pendingIce = [];
    this.onStatus({ connected: false, audioBlocked: false });
  }
}
