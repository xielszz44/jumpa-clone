import { createContext, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api.js";

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ban, setBan] = useState(null);

  useEffect(() => {
    const onBanned = (e) => setBan(e.detail);
    window.addEventListener("account:banned", onBanned);
    return () => window.removeEventListener("account:banned", onBanned);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api("/me")
      .then((d) => setUser(d.user))
      .catch((e) => e.code !== "banned" && setToken(null))
      .finally(() => setLoading(false));
  }, []);

  function login(data) {
    setToken(data.token);
    setUser(data.user);
  }

  function logout() {
    setToken(null);
    setUser(null);
    setBan(null);
  }

  const needsOnboarding = !!user && !!user.onboarding?.required;

  return (
    <AuthCtx.Provider value={{ user, setUser, login, logout, loading, needsOnboarding, ban }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  return useContext(AuthCtx);
}
