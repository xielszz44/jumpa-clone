import { useEffect, useState } from "react";
import { connectSocket } from "../lib/socket.js";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useFriendCall } from "../lib/callContext.jsx";
import { Icon } from "../components/Icons.jsx";
import { Avatar, Banner, Button, Field, PageLoading, Sheet, inputCls } from "../components/ui.jsx";

const fmtDate = (ts) =>
  ts ? new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "-";

export default function FriendProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const call = useFriendCall();
  const [friend, setFriend] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null); // 'report' | 'block' | 'unfriend'
  const [reason, setReason] = useState("");

  useEffect(() => {
    const load = () => api(`/friends/${id}`)
      .then((d) => setFriend(d.friend))
      .catch((e) => setError(e.message || "Profil tidak ditemukan."));
    load();
    const s = connectSocket();
    const onRemoved = (d) => {
      if (String(d.friend_id) === String(id)) navigate("/teman", { replace: true });
    };
    const onReconnect = () => api(`/friends/${id}`).catch(() => navigate("/teman", { replace: true }));
    s.on("friend:removed", onRemoved);
    s.on("connect", onReconnect);
    return () => {
      s.off("friend:removed", onRemoved);
      s.off("connect", onReconnect);
    };
  }, [id, navigate]);

  async function report() {
    setBusy(true);
    setError("");
    try {
      await api(`/friends/${id}/report`, { method: "POST", body: { reason: reason.trim() } });
      setMsg("Laporan terkirim. Tim kami akan meninjau akun ini.");
      setSheet(null);
      setReason("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function block() {
    setBusy(true);
    setError("");
    try {
      await api(`/friends/${id}/block`, { method: "POST" });
      navigate("/teman", { replace: true });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function unfriend() {
    setBusy(true);
    setError("");
    try {
      await api(`/friends/${id}`, { method: "DELETE" });
      navigate("/teman", { replace: true });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  if (error && !friend) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <Banner tone="danger" icon={<Icon.X size={16} />}>{error}</Banner>
        <Link to="/teman" className="mt-4"><Button variant="secondary">Kembali ke Teman</Button></Link>
      </div>
    );
  }
  if (!friend) return <PageLoading />;

  const name = friend.display_name || friend.username || `Pengguna #${friend.id}`;

  return (
    <div className="flex h-full flex-col bg-cream">
      <header className="safe-top flex items-center gap-2 border-b border-neutral-100 bg-white px-3 py-3">
        <button
          onClick={() => navigate("/teman")}
          className="grid h-10 w-10 place-items-center rounded-xl text-neutral-500 transition hover:bg-neutral-100"
          aria-label="Kembali"
        >
          <Icon.ArrowLeft size={20} />
        </button>
        <h1 className="text-[16px] font-bold tracking-tight">Detail Profil</h1>
      </header>

      <div className="chat-scroll flex-1 overflow-y-auto px-5 py-6">
        <div className="flex flex-col items-center text-center animate-fade-up">
          <Avatar label={name[0].toUpperCase()} src={friend.photo} size={104} online={friend.online} tone={friend.gender === "F" ? "brand" : "neutral"} />
          <h2 className="mt-4 flex items-center gap-1.5 text-[22px] font-black tracking-tight">
            {name}
            {friend.vip && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">VIP</span>}
          </h2>
          <p className="mt-0.5 text-sm text-neutral-500">
            {friend.username ? `@${friend.username}` : "Tanpa username"}
            {friend.age ? ` · ${friend.age} tahun` : ""}
          </p>
          <p className="mt-1 text-xs font-semibold">
            {friend.online ? <span className="text-green-600">● Online</span> : <span className="text-neutral-400">Offline</span>}
          </p>
          {friend.bio && <p className="mt-4 max-w-[300px] whitespace-pre-wrap text-sm leading-relaxed text-neutral-600">{friend.bio}</p>}
        </div>

        <div className="mt-6 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white divide-y divide-neutral-100 text-sm">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-neutral-500">Jenis kelamin</span>
            <b>{friend.gender_label || "-"}</b>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-neutral-500">Umur</span>
            <b>{friend.age ? `${friend.age} tahun` : "-"}</b>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-neutral-500">Status</span>
            <b className={friend.online ? "text-green-600" : "text-neutral-500"}>{friend.online ? "Online" : "Offline"}</b>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-neutral-500">Berteman sejak</span>
            <b>{fmtDate(friend.friend_since || friend.created_at)}</b>
          </div>
        </div>

        {msg && <Banner tone="success" icon={<Icon.Check size={16} />} className="mt-4">{msg}</Banner>}
        {error && <Banner tone="danger" icon={<Icon.X size={16} />} className="mt-4">{error}</Banner>}

        <div className="mt-6 space-y-2.5">
          <Link to={`/teman/${id}`} className="block">
            <Button size="lg" className="w-full"><Icon.Chat size={17} /> Buka chat</Button>
          </Link>
          <Button size="lg" variant="secondary" className="w-full" onClick={() => call?.start(id, friend)}>
            <Icon.Phone size={17} /> Panggilan suara
          </Button>
          <Button size="lg" variant="secondary" className="w-full" onClick={() => setSheet("report")}>
            <Icon.Flag size={17} /> Laporkan teman ini
          </Button>
          <Button size="lg" variant="secondary" className="w-full" onClick={() => setSheet("unfriend")}>
            <Icon.Trash size={17} /> Hapus pertemanan
          </Button>
          <Button size="lg" variant="danger" className="w-full" onClick={() => setSheet("block")}>
            <Icon.Ban size={17} /> Blokir teman ini
          </Button>
        </div>
        <p className="mt-4 text-center text-xs leading-relaxed text-neutral-400">
          Profil asli hanya terlihat oleh orang yang sudah berteman denganmu.
        </p>
      </div>

      {sheet === "report" && (
        <Sheet title="Laporkan teman" subtitle={`Keluhan tentang ${name}`} onClose={() => setSheet(null)}>
          <Field label="Alasan laporan" hint="Jelaskan perilaku yang mengganggu (opsional)">
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              rows={4}
              placeholder="Misalnya: mengirim pesan yang mengganggu, spam, atau melanggar aturan…"
              className={inputCls}
            />
          </Field>
          <Button className="mt-4 w-full" onClick={report} disabled={busy}>
            {busy ? "Mengirim…" : "Kirim laporan"}
          </Button>
        </Sheet>
      )}

      {sheet === "unfriend" && (
        <Sheet title="Hapus pertemanan?" subtitle={`Kalian tidak akan lagi melihat profil asli ${name}.`} onClose={() => setSheet(null)}>
          <p className="text-sm leading-relaxed text-neutral-600">
            Riwayat chat tetap tersimpan, tetapi kalian tidak bisa saling menghubungi atau melakukan panggilan sampai berteman lagi.
          </p>
          <div className="mt-5 flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setSheet(null)} disabled={busy}>Batal</Button>
            <Button variant="danger" className="flex-1" onClick={unfriend} disabled={busy}>
              {busy ? "Menghapus…" : "Hapus pertemanan"}
            </Button>
          </div>
        </Sheet>
      )}

      {sheet === "block" && (
        <Sheet title="Blokir teman?" subtitle={`Kamu tidak akan bisa melihat atau menghubungi ${name} lagi.`} onClose={() => setSheet(null)}>
          <p className="text-sm leading-relaxed text-neutral-600">
            Pemblokiran otomatis menghapus kalian dari daftar teman dan mencegah pertemuan lagi di Anon Chat maupun Match Call.
          </p>
          <div className="mt-5 flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setSheet(null)} disabled={busy}>Batal</Button>
            <Button variant="danger" className="flex-1" onClick={block} disabled={busy}>{busy ? "Memproses…" : "Blokir"}</Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
