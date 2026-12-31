const API = "/api";

export function getToken() {
  return localStorage.getItem("jumpa_token");
}

export function setToken(token) {
  if (token) localStorage.setItem("jumpa_token", token);
  else localStorage.removeItem("jumpa_token");
}

export async function api(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  const t = token || getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(API + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.code === "banned") {
      window.dispatchEvent(new CustomEvent("account:banned", { detail: { reason: data.reason, until: data.until } }));
    }
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data;
}
