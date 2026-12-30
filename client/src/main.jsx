import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./lib/auth.jsx";
import { initTheme } from "./lib/theme.js";
import "./index.css";

initTheme();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);

/* laporan error klien ke panel admin (dibatasi agar tidak spam) */
(function reportClientErrors() {
  let sent = 0;
  const send = (message, stack) => {
    if (sent > 5 || !message) return;
    sent += 1;
    try {
      fetch("/api/client-errors", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("jumpa_token") || ""}` },
        body: JSON.stringify({ message: String(message).slice(0, 500), stack: String(stack || "").slice(0, 2000), page: location.pathname }),
      }).catch(() => {});
    } catch {}
  };
  window.addEventListener("error", (e) => send(e.message, e.error?.stack));
  window.addEventListener("unhandledrejection", (e) => send(e.reason?.message || String(e.reason), e.reason?.stack));
})();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
