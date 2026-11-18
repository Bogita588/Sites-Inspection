import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NewProjectDialog } from '@/components/admin/NewProjectDialog';
import { SESSION_KEY } from '@/lib/session';
import { ToastProvider } from '@/lib/toast';

// A slow computer (a dev server running in another window, say) must never turn into a false failure.
vi.setConfig({ testTimeout: 30_000 });

/** Sets a field in one step. Typing a sentence key by key re-renders the whole form for every key, which is slow when the machine is busy. */
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fetchMock = vi.fn();
beforeEach(() => {
  push.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('starting a project', () => {
  it('fetches what the person may do again BEFORE sending them to the new project, because creating it made them its project manager', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes('/users') || String(url).includes('/organisations')
        ? json({ success: true, data: [], meta: {} })
        : json({ success: true, data: { id: 'new-project', reference: 'PRJ-2026-050', name: 'Karen Villas' } }, 201),
    );
    const sessionLoads = vi.fn().mockResolvedValue({ user: { userId: 'u' }, access: { systemRoles: [], systemPermissions: [], memberships: [] } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await client.fetchQuery({ queryKey: SESSION_KEY, queryFn: sessionLoads, staleTime: 5 * 60_000 });
    expect(sessionLoads).toHaveBeenCalledTimes(1);

    const user = userEvent.setup({ delay: null });
    render(<QueryClientProvider client={client}><ToastProvider><NewProjectDialog onClose={() => {}} /></ToastProvider></QueryClientProvider>);
    fill(screen.getByLabelText(/^Project name/), 'Karen Villas');
    await user.click(screen.getByRole('button', { name: /create project/i }));

    // The team is chosen next; skipping it goes on to the Team page.
    await user.click(await screen.findByRole('button', { name: /skip for now/i }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/projects/new-project/team'));
    // The session was loaded again before the redirect, so the Team page already knows they are the project manager.
    expect(sessionLoads).toHaveBeenCalledTimes(2);
  });
});
