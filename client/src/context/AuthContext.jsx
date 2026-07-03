import { createContext, useContext, useEffect, useState } from "react";
import api from "../api";
import { resetSocket } from "../socket";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [farewell, setFarewell] = useState(null);

  useEffect(() => {
    const t = localStorage.getItem("halobid_token");
    if (!t) return setLoading(false);
    api.get("/auth/me")
      .then((r) => setUser(r.data.user))
      .catch(() => localStorage.removeItem("halobid_token"))
      .finally(() => setLoading(false));
  }, []);

  const signIn = (token, u) => {
    localStorage.setItem("halobid_token", token);
    sessionStorage.setItem("halobid_splash", "1");
    resetSocket();
    setUser(u);
  };
  const signOut = () => {
    localStorage.removeItem("halobid_token");
    resetSocket();
    setUser(null);
  };
  const refresh = () => api.get("/auth/me").then((r) => setUser(r.data.user));
  const requestSignOut = () => setFarewell(user?.name || "friend");
  const completeSignOut = () => { signOut(); setFarewell(null); };

  return <Ctx.Provider value={{ user, loading, signIn, signOut, refresh, farewell, requestSignOut, completeSignOut }}>{children}</Ctx.Provider>;
}
