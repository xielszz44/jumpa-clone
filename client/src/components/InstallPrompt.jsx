import { useEffect, useState } from "react";
import { Button } from "./ui.jsx";
import { Icon } from "./Icons.jsx";

/* Tombol "Pasang aplikasi" untuk PWA; muncul hanya saat browser mendukung pemasangan. */
export default function InstallPrompt() {
  const [deferred, setDeferred] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setDeferred(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (window.matchMedia?.("(display-mode: standalone)").matches) setInstalled(true);
    try {
      if (localStorage.getItem("ny_install_dismissed") === "1") setHidden(true);
    } catch {}
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || !deferred || hidden) return null;

  async function install() {
    if (!deferred) return;
    deferred.prompt();
    try {
      await deferred.userChoice;
    } catch {}
    setDeferred(null);
  }

  function dismiss() {
    setHidden(true);
    try { localStorage.setItem("ny_install_dismissed", "1"); } catch {}
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50/70 p-3.5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-brand shadow-sm">
        <Icon.Spark size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">Pasang NgobrolYuk</p>
        <p className="text-[12px] text-neutral-500">Akses cepat dari layar utama seperti aplikasi.</p>
      </div>
      <Button size="sm" onClick={install}>Pasang</Button>
      <button
        onClick={dismiss}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-neutral-400 hover:bg-white"
        aria-label="Tutup"
      >
        <Icon.X size={15} />
      </button>
    </div>
  );
}
