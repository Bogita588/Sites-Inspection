'use client';

/**
 * lib/session.tsx
 *
 * Who is signed in. The session lives in the backend's HttpOnly cookies; this provider just
 * asks `GET /auth/me` who that is and exposes login / logout.
 *
 *   const { session, isLoading, login, logout } = useSession();
 *
 * Logging out (or losing the session) wipes every cached query, so one person's data is never
 * shown to the next person using the same phone.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, api, setSessionLostHandler } from '@/lib/api';
import type { Session } from '@/types/api';

export const SESSION_KEY = ['session'] as const;

/** `null` means "nobody is signed in" (not an error). */
export async function fetchSession(): Promise<Session | null> {
  try {
    return await api<Session>('/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

interface SessionContextValue {
  session: Session | null;
  /** True only while the very first "who am I?" check is running. */
  isLoading: boolean;
  /** True after the person pressed Sign out (reset by the next sign-in). */
  signedOut: boolean;
  login: (email: string, password: string) => Promise<Session>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | undefined>(undefined);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [signedOut, setSignedOut] = useState(false);
  const query = useQuery({ queryKey: SESSION_KEY, queryFn: fetchSession, staleTime: 5 * 60_000, retry: false });

  // Wipes every cached query EXCEPT the session itself. Removing the session query while it is
  // still loading would leave the screen waiting for an answer that can never arrive.
  const clearEverything = useCallback(() => {
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY[0] });
    queryClient.setQueryData(SESSION_KEY, null);
  }, [queryClient]);

  // The API client calls this when a silent refresh fails: the session is really over.
  useEffect(() => {
    setSessionLostHandler(clearEverything);
    return () => setSessionLostHandler(null);
  }, [clearEverything]);

  const login = useCallback(
    async (email: string, password: string) => {
      await api('/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      const session = await fetchSession();
      // The server accepted the password but the follow-up "who am I?" saw no session: the browser
      // did not keep the cookies. Say so, instead of blaming the password.
      if (!session) {
        throw new ApiError({
          status: 401,
          code: 'SESSION_NOT_STARTED',
          message: 'You signed in, but this browser did not keep the session. Check that cookies are allowed for this site, then try again.',
        });
      }
      queryClient.setQueryData(SESSION_KEY, session);
      setSignedOut(false);
      return session;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // Offline or already signed out: clear the screen anyway.
    }
    setSignedOut(true);
    clearEverything();
  }, [clearEverything]);

  const value = useMemo<SessionContextValue>(
    () => ({ session: query.data ?? null, isLoading: query.isPending, signedOut, login, logout }),
    [query.data, query.isPending, signedOut, login, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** The session when there is one: for a dialog that is also used where none is provided. */
export function useOptionalSession(): SessionContextValue | undefined {
  return useContext(SessionContext);
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside <SessionProvider>.');
  return context;
}
