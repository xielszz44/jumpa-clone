import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

export default function GoogleCallback() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");

  useEffect(() => {
    const search = window.location.search || "";
    const hash = window.location.hash || "";
    const qIndex = hash.indexOf("?");
    const params = new URLSearchParams(search.length > 1 ? search : qIndex >= 0 ? hash.slice(qIndex + 1) : "");
    const token = params.get("token");
    if (!token) {
      setError("Token login tidak ditemukan.");
      return;
    }
    api("/me", { token })
      .then((d) => {
        login({ token, user: d.user });
        window.history.replaceState(null, "", "/");
        navigate(d.user.onboarding?.required ? "/mulai" : "/match", { replace: true });
      })
      .catch((e) => setError(e.message));
  }, [login, navigate]);

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center px-6 py-10 text-center">
      {error ? (
        <>
          <p className="text-red-600">{error}</p>
          <a href="/masuk" className="mt-4 text-sm font-semibold text-brand">
            Coba lagi
          </a>
        </>
      ) : (
        <p className="text-neutral-500">Memproses login Google…</p>
      )}
    </div>
  );
}
