import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { withPostHog } from "./analytics";
import { api, getToken, setToken, User } from "./api";

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());

  const refresh = async () => {
    const res = await api<{ data: User }>("/users/me");
    setUser(res.data);
  };

  // Tie PostHog activity to the account by id only: no email or name leaves for analytics.
  useEffect(() => {
    if (user) withPostHog((ph) => ph.identify(user.id, {
      role: user.role, domain_id: user.domain_id, skill_level: user.skill_level, goal: user.goal,
    }));
  }, [user?.id]);

  useEffect(() => {
    if (!getToken()) return;
    refresh()
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api<{ access_token: string; refresh_token: string }>("/auth/login", {
      method: "POST",
      body: { email, password },
    });
    setToken(res.access_token, res.refresh_token);
    await refresh();
  };

  const logout = () => {
    api("/auth/logout", { method: "POST" }).catch(() => {});
    setToken(null);
    setUser(null);
    withPostHog((ph) => ph.reset()); // the next person on this browser starts anonymous
  };

  return (
    <Ctx.Provider value={{ user, loading, login, logout, refresh }}>
      {children}
    </Ctx.Provider>
  );
}
