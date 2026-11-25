'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { api } from '@/lib/api';

/** How often an open page asks whether a teammate changed it. Cheap for the server, quick enough to feel live. */
export const SIM_LIVE_INTERVAL_MS = 3_000;

interface Revision {
  revision: string;
  status: string;
}

/**
 * Keeps an open inspection page live. Everyone on site has the page open; each screen asks the server every few seconds whether anything
 * on it changed (an entry, a file, a reply, the closing). When the answer differs from the last one, the project's data is read again, so a
 * teammate's entry appears without a reload and a closed page locks everywhere at once. Nothing typed on this screen is touched: what a
 * person is writing lives in the form, not in the data that is read again. The checks pause while the tab is hidden and resume when it is shown.
 */
export function useSimLive(projectId: string | undefined, visitId: string | undefined): { paused: boolean } {
  const client = useQueryClient();
  const seen = useRef<string | null>(null);
  const query = useQuery({
    queryKey: ['projects', projectId, 'sim', visitId, 'revision'],
    queryFn: () => api<Revision>(`/projects/${projectId}/sim/${visitId}/revision`),
    enabled: Boolean(projectId && visitId),
    refetchInterval: SIM_LIVE_INTERVAL_MS,
    refetchOnWindowFocus: true,
    retry: false,
    staleTime: 0,
  });

  const revision = query.data?.revision;
  useEffect(() => {
    if (!revision) return;
    // The first answer is only what this screen already has; every later difference is somebody's change.
    if (seen.current !== null && seen.current !== revision) {
      void client.invalidateQueries({ queryKey: ['projects', projectId], predicate: (entry) => entry.queryKey[4] !== 'revision' });
    }
    seen.current = revision;
  }, [revision, client, projectId]);

  // Without signal the checks fail; say so, and carry on checking: it resumes by itself when the signal returns.
  return { paused: query.isError };
}
