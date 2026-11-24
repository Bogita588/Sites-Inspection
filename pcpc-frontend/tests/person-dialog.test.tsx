import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PersonDialog } from '@/components/admin/PersonDialog';
import { ToastProvider } from '@/lib/toast';

const json = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
const wrap = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ToastProvider>{ui}</ToastProvider>
  </QueryClientProvider>
);

const person = (over: object = {}) => ({
  id: 'u1', organisationId: 'o1', organisationName: 'PLENG', email: 'a@x.test', fullName: 'Ann Architect', phone: null, status: 'active',
  hasPassword: true, lastLoginAt: null, lockedUntil: null, createdAt: '2026-11-01T00:00:00Z', primaryDisciplineId: null, systemRoles: [], memberships: [], ...over,
});

function serve(p: object) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (init?.method && init.method !== 'GET') return json(p);
    if (u.includes('/disciplines')) return json([{ id: 'd1', key: 'architecture', name: 'Architecture' }]);
    if (u.includes('/organisations')) return json([{ id: 'o1', name: 'PLENG' }, { id: 'o2', name: 'Other Ltd' }]);
    return json(p);
  });
}
const calls = (method: string) => fetchMock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === method);

describe('PersonDialog', () => {
  it('saves the changed name and discipline', async () => {
    serve(person());
    const user = userEvent.setup();
    render(wrap(<PersonDialog userId="u1" isSelf={false} onClose={() => {}} />));
    const name = await screen.findByLabelText(/^Full name/);
    await user.clear(name);
    await user.type(name, 'Ann Renamed');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Architecture' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Discipline/), 'architecture');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1));
    expect(JSON.parse((calls('PATCH')[0]![1] as RequestInit).body as string)).toMatchObject({ fullName: 'Ann Renamed', primaryDisciplineKey: 'architecture' });
  });

  it('shows the saved title, saves a changed one, and sends null when it is cleared', async () => {
    serve(person({ jobTitle: 'Director' }));
    const user = userEvent.setup();
    render(wrap(<PersonDialog userId="u1" isSelf={false} onClose={() => {}} />));
    const title = await screen.findByLabelText(/^Title/);
    expect(title).toHaveValue('Director');
    await user.clear(title);
    await user.type(title, 'Principal Engineer');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1));
    expect(JSON.parse((calls('PATCH')[0]![1] as RequestInit).body as string)).toMatchObject({ jobTitle: 'Principal Engineer' });

    await user.clear(title);
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(calls('PATCH')).toHaveLength(2));
    expect(JSON.parse((calls('PATCH')[1]![1] as RequestInit).body as string)).toMatchObject({ jobTitle: null });
  });

  it('locks the organisation while they are on projects, and lists those projects', async () => {
    serve(person({ memberships: [{ projectId: 'p', projectReference: 'PRJ-1', projectName: 'Tower', roleKey: 'consultant', roleName: 'Consultant', organisationRole: 'consultant' }] }));
    render(wrap(<PersonDialog userId="u1" isSelf={false} onClose={() => {}} />));
    expect(await screen.findByText(/PRJ-1 Tower/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Organisation/)).toBeDisabled();
  });

  it('gives a platform role, and will not let you remove your own', async () => {
    serve(person({ systemRoles: ['ict_admin'] }));
    const user = userEvent.setup();
    const { unmount } = render(wrap(<PersonDialog userId="u1" isSelf={false} onClose={() => {}} />));
    const give = await screen.findByRole('button', { name: 'Give' });
    await user.click(give);
    await waitFor(() => expect(calls('PUT')).toHaveLength(1));
    expect(String(calls('PUT')[0]![0])).toContain('/users/u1/system-roles/main_consultant');
    unmount();

    render(wrap(<PersonDialog userId="u1" isSelf onClose={() => {}} />));
    expect(await screen.findByRole('button', { name: 'Remove' })).toBeDisabled();
  });

  it('sends a corrected email only when it changed, and does not offer it for your own account', async () => {
    serve(person());
    const user = userEvent.setup();
    const first = render(wrap(<PersonDialog userId="u1" isSelf={false} onClose={() => {}} />));
    await user.click(await screen.findByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1));
    expect(JSON.parse((calls('PATCH')[0]![1] as RequestInit).body as string)).not.toHaveProperty('email');

    const email = screen.getByLabelText(/^Email/);
    await user.clear(email);
    await user.type(email, 'Right@x.test');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(calls('PATCH')).toHaveLength(2));
    expect(JSON.parse((calls('PATCH')[1] as unknown as [string, RequestInit])[1].body as string)).toMatchObject({ email: 'Right@x.test' });
    first.unmount();

    render(wrap(<PersonDialog userId="u1" isSelf onClose={() => {}} />));
    await screen.findByLabelText(/^Full name/);
    expect(screen.queryByLabelText(/^Email/)).not.toBeInTheDocument();
  });
});
