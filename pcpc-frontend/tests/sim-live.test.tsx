import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useSimLive } from '@/lib/sim-live';

const answers: (string | Error)[] = [];
vi.mock('@/lib/api', () => ({
  api: vi.fn(async () => {
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return { revision: next, status: 'open' };
  }),
}));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => useSimLive('p1', 'v1'), { wrapper });
  const key = ['projects', 'p1', 'sim', 'v1', 'revision'];
  return { client, invalidate, hook, key };
}

describe('the live inspection page', () => {
  it('does not reload anything for its first answer or for an answer that has not changed', async () => {
    answers.push('r1', 'r1');
    const { client, invalidate, key } = setup();
    await waitFor(() => expect(client.getQueryData(key)).toBeTruthy());
    await act(async () => void (await client.refetchQueries({ queryKey: key })));
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads the project data again when a teammate changed the page', async () => {
    answers.push('r1', 'r2');
    const { client, invalidate, key } = setup();
    await waitFor(() => expect(client.getQueryData(key)).toBeTruthy());
    await act(async () => void (await client.refetchQueries({ queryKey: key })));
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    // Not the revision check itself: only what is on the page.
    const { predicate } = invalidate.mock.calls[0]![0]!;
    expect(predicate?.({ queryKey: ['projects', 'p1', 'sim', 'v1'] } as never)).toBe(true);
    expect(predicate?.({ queryKey: key } as never)).toBe(false);
  });

  it('says it is paused when the check fails (no signal), and carries on when it works again', async () => {
    answers.push('r1', new Error('offline'), 'r1');
    const { client, hook, key } = setup();
    await waitFor(() => expect(client.getQueryData(key)).toBeTruthy());
    await act(async () => void (await client.refetchQueries({ queryKey: key })));
    await waitFor(() => expect(hook.result.current.paused).toBe(true));
    await act(async () => void (await client.refetchQueries({ queryKey: key })));
    await waitFor(() => expect(hook.result.current.paused).toBe(false));
  });
});
