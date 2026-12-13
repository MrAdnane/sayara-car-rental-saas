import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  apiFetch,
  checkApiReachable,
  getToken,
  setToken,
} from "../lib/api";
import type { AgencyMembership, Profile } from "../lib/types";

interface MeResponse {
  user: Profile;
  membership: AgencyMembership | null;
}

interface AuthResponse extends MeResponse {
  token: string;
}

interface AuthState {
  /** True while the first session check is running. */
  loading: boolean;
  /** False when the Express API does not answer (not started yet). */
  apiReachable: boolean;
  user: Profile | null;
  /** Alias of user, kept for the role home screens. */
  profile: Profile | null;
  membership: AgencyMembership | null;
  login: (email: string, password: string) => Promise<Profile>;
  register: (input: {
    fullName: string;
    email: string;
    password: string;
    phone: string | null;
  }) => Promise<Profile>;
  refresh: () => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [apiReachable, setApiReachable] = useState(true);
  const [user, setUser] = useState<Profile | null>(null);
  const [membership, setMembership] = useState<AgencyMembership | null>(null);

  const applyMe = useCallback((me: MeResponse | null) => {
    setUser(me?.user ?? null);
    setMembership(me?.membership ?? null);
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      applyMe(null);
      return;
    }
    try {
      const me = await apiFetch<MeResponse>("/api/auth/me");
      setApiReachable(true);
      applyMe(me);
    } catch (error) {
      if (error instanceof ApiError && error.network) {
        setApiReachable(false);
      } else {
        // Invalid/expired token: forget it and show the login page.
        setToken(null);
        applyMe(null);
      }
    }
  }, [applyMe]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const reachable = await checkApiReachable();
      if (cancelled) return;
      setApiReachable(reachable);
      if (reachable) await refresh();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiFetch<AuthResponse>("/api/auth/login", {
        method: "POST",
        body: { email, password },
        auth: false,
      });
      setToken(data.token);
      setApiReachable(true);
      applyMe(data);
      return data.user;
    },
    [applyMe],
  );

  const register = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password: string;
      phone: string | null;
    }) => {
      const data = await apiFetch<AuthResponse>("/api/auth/register", {
        method: "POST",
        body: {
          full_name: input.fullName,
          email: input.email,
          password: input.password,
          phone: input.phone,
        },
        auth: false,
      });
      setToken(data.token);
      setApiReachable(true);
      applyMe(data);
      return data.user;
    },
    [applyMe],
  );

  const signOut = useCallback(() => {
    // JWT sessions are stateless: signing out means forgetting the
    // token on this browser.
    setToken(null);
    applyMe(null);
  }, [applyMe]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        apiReachable,
        user,
        profile: user,
        membership,
        login,
        register,
        refresh,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
