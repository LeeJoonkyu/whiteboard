import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  AuthUser,
  LoginRequest,
  SignupRequest,
} from '@protocol/auth';
import { authApi } from './api';

type AuthStatus = 'loading' | 'authed' | 'anon';

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
}

interface AuthContextValue extends AuthState {
  login: (body: LoginRequest) => Promise<AuthUser>;
  signup: (body: SignupRequest) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    status: 'loading',
    user: null,
  });

  const refreshMe = useCallback(async () => {
    try {
      const me = await authApi.me();
      if (me?.user) {
        setState({ status: 'authed', user: me.user });
      } else {
        setState({ status: 'anon', user: null });
      }
    } catch {
      setState({ status: 'anon', user: null });
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = useCallback(async (body: LoginRequest) => {
    const res = await authApi.login(body);
    setState({ status: 'authed', user: res.user });
    return res.user;
  }, []);

  const signup = useCallback(async (body: SignupRequest) => {
    const res = await authApi.signup(body);
    setState({ status: 'authed', user: res.user });
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout();
    setState({ status: 'anon', user: null });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, login, signup, logout, refreshMe }),
    [state, login, signup, logout, refreshMe]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within <AuthProvider>');
  }
  return ctx;
}
