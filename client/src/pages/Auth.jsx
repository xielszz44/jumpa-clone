import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../components/Icons.jsx";
import { Banner, Button, Field, inputCls } from "../components/ui.jsx";

export default function Auth() {
  const { login, user, needsOnboarding } = useAuth();
  const navigate = useNavigate();
  const [config, setConfig] = useState(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/config")
      .then(setConfig)
      .catch(() => setConfig({ google_configured: false, demo_login: false }));
  }, []);

  useEffect(() => {
    if (user) navigate(needsOnboarding ? "/mulai" : "/match", { replace: true });
  }, [user, needsOnboarding, navigate]);

  async function googleLogin() {
    setError("");
    setBusy(true);
    try {
      const { url } = await api("/auth/google");
      window.location.href = url;
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function demoLogin(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = await api("/auth/google/demo", { method: "POST", body: { email } });
      login(data);
      navigate(data.user.onboarding?.required ? "/mulai" : "/match", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-backdrop min-h-full">
      <div className="mx-auto flex min-h-full max-w-md flex-col px-6 py-8">
        <Link
          to="/"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-neutral-500 transition hover:text-brand"
        >
          <Icon.ArrowLeft size={17} /> Kembali
        </Link>

        <div className="mt-auto animate-fade-up">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand">
            <Icon.Heart size={24} />
          </span>
          <h1 className="mt-4 text-[30px] font-black tracking-tight">Masuk ke NgobrolYuk</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">
            Gunakan akun Google. Tidak perlu password, tidak perlu nama tampilan.
          </p>
        </div>

        <div className="mt-8 animate-fade-up">
          <Button
            variant="secondary"
            size="lg"
            onClick={googleLogin}
            disabled={busy || !config?.google_configured}
            className="w-full shadow-sm"
          >
            <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
            </svg>
            {busy ? "Memproses…" : "Lanjut dengan Google"}
          </Button>
        </div>

        {config && !config.google_configured && (
          <Banner tone="neutral" className="mt-4" icon={<Icon.Info size={17} />}>
            Google OAuth belum dikonfigurasi di server (set <code>GOOGLE_CLIENT_ID</code> dan{" "}
            <code>GOOGLE_CLIENT_SECRET</code>). Untuk uji coba, pakai login demo di bawah.
          </Banner>
        )}

        {config?.demo_login && (
          <form onSubmit={demoLogin} className="mt-6 animate-fade-up rounded-2xl border border-dashed border-neutral-300 bg-white/70 p-4">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-neutral-400">
              Login demo · simulasi Google
            </p>
            <Field label="Email">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@contoh.com"
                className={inputCls}
                autoComplete="email"
              />
            </Field>
            <Button
              variant="dark"
              size="md"
              disabled={busy || !email}
              className="mt-3 w-full"
            >
              Masuk sebagai akun Google demo
            </Button>
          </form>
        )}

        {error && (
          <Banner tone="danger" className="mt-4" icon={<Icon.X size={17} />}>
            {error}
          </Banner>
        )}

        <p className="mt-auto pt-8 text-center text-xs text-neutral-400">
          Dengan masuk, kamu setuju berusia 18 tahun ke atas.
        </p>
      </div>
    </div>
  );
}
