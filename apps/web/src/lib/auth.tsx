import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, refreshSession, setAccessToken, setSessionExpiredHandler } from './api';
import type { Me } from './types';

interface AuthState {
  user: Me | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  login: (email: string, password: string) => Promise<Me>;
  register: (name: string, email: string, password: string) => Promise<Me>;
  logout: () => Promise<void>;
  setUser: (u: Me) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [status, setStatus] = useState<AuthState['status']>('loading');
  const qc = useQueryClient();

  useEffect(() => {
    // Restore a session from the HttpOnly refresh cookie on load.
    refreshSession().then((s) => {
      if (s) {
        setUser(s.user as Me);
        setStatus('authenticated');
      } else setStatus('anonymous');
    });
    setSessionExpiredHandler(() => {
      setAccessToken(null);
      setUser(null);
      setStatus('anonymous');
      qc.clear();
    });
  }, [qc]);

  const accept = useCallback((data: { user: Me; accessToken: string }) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      status,
      setUser,
      login: async (email, password) => accept(await api.post('/auth/login', { email, password })),
      register: async (name, email, password) =>
        accept(await api.post('/auth/register', { name, email, password })),
      logout: async () => {
        await api.post('/auth/logout').catch(() => undefined);
        setAccessToken(null);
        setUser(null);
        setStatus('anonymous');
        qc.clear();
      },
    }),
    [user, status, accept, qc],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
