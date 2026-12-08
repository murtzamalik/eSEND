"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type ClientUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  organisationId: string | null;
  identityPool: string;
  mfaEnabled: boolean;
};

type SessionContextValue = {
  user: ClientUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

const KEEPALIVE_MS = 1000 * 60 * 4; // every 4 minutes while tab visible

export function SessionProvider({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: ClientUser | null;
}) {
  const [user, setUser] = useState<ClientUser | null>(initialUser);
  const [loading, setLoading] = useState(!initialUser);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        return;
      }
      const data = await res.json();
      setUser(data.user ?? null);
    } catch {
      /* network blip — keep last known user */
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    setUser(null);
    window.location.href = "/login";
  }, []);

  useEffect(() => {
    if (!initialUser) void refresh();
  }, [initialUser, refresh]);

  useEffect(() => {
    if (!user) return;

    const tick = () => {
      if (document.visibilityState === "visible") {
        void fetch("/api/auth/refresh", { method: "POST", credentials: "include" }).then(async (res) => {
          if (res.status === 401) {
            setUser(null);
            window.location.href = "/login?reason=session_expired";
          }
        });
      }
    };

    const id = window.setInterval(tick, KEEPALIVE_MS);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [user]);

  const value = useMemo(
    () => ({ user, loading, refresh, logout }),
    [user, loading, refresh, logout]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}
