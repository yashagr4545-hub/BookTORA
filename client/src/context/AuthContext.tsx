import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  clearAuthSession,
  getAuthSession,
  setAuthSession,
  subscribeAuth,
} from '@/lib/authToken';
import * as authService from '@/services/auth.service';
import type { AuthUser, LoginInput, RegisterInput } from '@/types/auth';

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  initializing: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  updateUser: (user: AuthUser) => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isAuthenticated: false,
  initializing: false,
  login: async () => {
    throw new Error('AuthProvider is missing');
  },
  register: async () => {
    throw new Error('AuthProvider is missing');
  },
  logout: async () => {},
  updateUser: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(() => getAuthSession());
  const [initializing, setInitializing] = useState(import.meta.env.MODE !== 'test');

  useEffect(() => subscribeAuth((next) => setSession({ ...next })), []);

  useEffect(() => {
    // Tests seed the in-memory session directly; skip the network refresh.
    if (import.meta.env.MODE === 'test') return undefined;
    if (getAuthSession().user) {
      setInitializing(false);
      return undefined;
    }
    let cancelled = false;
    authService
      .refreshSession()
      .catch(() => null)
      .finally(() => {
        if (!cancelled) setInitializing(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const result = await authService.login(input);
    return result.user;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const result = await authService.register(input);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      clearAuthSession();
    }
  }, []);

  const updateUser = useCallback((user: AuthUser) => {
    const current = getAuthSession();
    if (current.accessToken) {
      setAuthSession({ user, accessToken: current.accessToken });
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session.user,
      isAuthenticated: Boolean(session.user && session.accessToken),
      initializing,
      login,
      register,
      logout,
      updateUser,
    }),
    [session, initializing, login, register, logout, updateUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

export default AuthContext;
