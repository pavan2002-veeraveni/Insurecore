'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthenticatedUserDTO } from '@insurecore/shared-types';
import { apiFetch, clearTokens, getAccessToken, setTokens } from './api';

interface ToastItem {
  id: string;
  title: string;
  variant: 'success' | 'error' | 'info';
}

interface AuthContextValue {
  user: AuthenticatedUserDTO | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthenticatedUserDTO>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  notify: (title: string, variant?: 'success' | 'error' | 'info') => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: 1,
          },
        },
      })
  );

  const [user, setUser] = useState<AuthenticatedUserDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((title: string, variant: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, title, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await apiFetch<AuthenticatedUserDTO>('/auth/me');
      setUser(data);
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { data } = await apiFetch<{
        accessToken: string;
        refreshToken: string;
        user: AuthenticatedUserDTO;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        skipAuth: true,
      });
      setTokens(data.accessToken, data.refreshToken);
      setUser(data.user);
      notify(`Signed in as ${data.user.firstName} ${data.user.lastName}`, 'success');
      return data.user;
    },
    [notify]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error when clearing local state
    } finally {
      clearTokens();
      setUser(null);
      queryClient.clear();
      notify('Signed out', 'info');
    }
  }, [notify, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ user, loading, login, logout, refreshUser, notify }}>
        {children}
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-lg px-4 py-3 text-sm font-medium shadow-lg border transition-all ${
                t.variant === 'success'
                  ? 'bg-emerald-950 text-emerald-50 border-emerald-700'
                  : t.variant === 'error'
                  ? 'bg-rose-950 text-rose-50 border-rose-700'
                  : 'bg-slate-900 text-slate-50 border-slate-700'
              }`}
            >
              {t.title}
            </div>
          ))}
        </div>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AppProviders');
  return ctx;
}
