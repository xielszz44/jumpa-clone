import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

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
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center px-6 py-10">
      <Link to="/" className="text-sm text-neutral-500 hover:text-brand">
        ← Kembali
      </Link>
      <h1 className="mt-6 text-3xl font-black">Masuk ke Jumpa</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Gunakan akun Google. Tidak perlu password, tidak perlu nama tampilan.
      </p>

      <div className="mt-8 space-y-3">
        <button
          onClick={googleLogin}
          disabled={busy || !config?.google_configured}
          className="flex w-full items-center justify-center gap-3 rounded-2xl border border-neutral-300 bg-white py-4 font-semibold shadow-sm transition hover:bg-neutral-50 disabled:opacity-50"
        >
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
          </svg>
          {busy ? "Memproses…" : "Lanjut dengan Google"}
        </button>
      </div>

      {config && !config.google_configured && (
        <div className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Google OAuth belum dikonfigurasi di server (set <code>GOOGLE_CLIENT_ID</code> dan{" "}
          <code>GOOGLE_CLIENT_SECRET</code>). Untuk uji coba, pakai login demo di bawah.
        </div>
      )}

      {config?.demo_login && (
        <form onSubmit={demoLogin} className="mt-6 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Login demo (simulasi Google)</p>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@contoh.com"
            className="w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-brand"
            autoComplete="email"
          />
          <button
            disabled={busy || !email}
            className="w-full rounded-2xl bg-neutral-900 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            Masuk sebagai akun Google demo
          </button>
        </form>
      )}

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
