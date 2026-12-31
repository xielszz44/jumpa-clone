import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth.jsx";
import { Button } from "../components/ui.jsx";

export default function Banned() {
  const { ban, logout } = useAuth();
  const navigate = useNavigate();
  const permanent = ban.until - Date.now() > 3650 * 24 * 3600 * 1000;
  const until = new Date(ban.until).toLocaleString("id-ID", {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center px-6 py-10 text-center">
      <h1 className="text-2xl font-black tracking-tight">Akunmu diblokir</h1>
      <p className="mt-3 text-sm text-neutral-600">
        {permanent ? "Pemblokiran ini permanen." : `Pemblokiran berlaku sampai ${until}.`}
      </p>
      <p className="mt-4 w-full break-words rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
        Alasan: {ban.reason || "Pelanggaran aturan"}
      </p>
      <Button variant="secondary" className="mt-6" onClick={() => { logout(); navigate("/"); }}>
        Keluar
      </Button>
    </div>
  );
}
