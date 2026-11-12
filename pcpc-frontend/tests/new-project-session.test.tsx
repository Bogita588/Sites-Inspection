import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NewProjectDialog } from '@/components/admin/NewProjectDialog';
import { SESSION_KEY } from '@/lib/session';
import { ToastProvider } from '@/lib/toast';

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
    fetchMock.mockResolvedValue(json({ success: true, data: { id: 'new-project', reference: 'PRJ-2026-050', name: 'Karen Villas' } }, 201));
    const sessionLoads = vi.fn().mockResolvedValue({ user: { userId: 'u' }, access: { systemRoles: [], systemPermissions: [], memberships: [] } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await client.fetchQuery({ queryKey: SESSION_KEY, queryFn: sessionLoads, staleTime: 5 * 60_000 });
    expect(sessionLoads).toHaveBeenCalledTimes(1);

    const user = userEvent.setup();
    render(<QueryClientProvider client={client}><ToastProvider><NewProjectDialog onClose={() => {}} /></ToastProvider></QueryClientProvider>);
    await user.type(screen.getByLabelText(/^Reference/), 'PRJ-2026-050');
    await user.type(screen.getByLabelText(/^Project name/), 'Karen Villas');
    await user.click(screen.getByRole('button', { name: /create project/i }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/projects/new-project/team'));
    // The session was loaded again before the redirect, so the Team page already knows they are the project manager.
    expect(sessionLoads).toHaveBeenCalledTimes(2);
  });
});
