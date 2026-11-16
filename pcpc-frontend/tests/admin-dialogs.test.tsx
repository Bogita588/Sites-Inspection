import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AddMemberDialog } from '@/components/admin/AddMemberDialog';
import { NewProjectDialog } from '@/components/admin/NewProjectDialog';
import { defaultDisciplineId, hasSystemPermission } from '@/lib/portal';
import { ToastProvider } from '@/lib/toast';
import type { ProjectDetail, ProjectMember, Session } from '@/types/api';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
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

describe('NewProjectDialog', () => {
  it('does not ask for a reference: the system generates it', () => {
    render(wrap(<NewProjectDialog onClose={() => {}} />));
    expect(screen.queryByLabelText(/^Reference/)).toBeNull();
    expect(screen.getByLabelText(/^Project name/)).toBeInTheDocument();
  });

  it('will not send a project whose end date is before its start', async () => {
    const user = userEvent.setup();
    render(wrap(<NewProjectDialog onClose={() => {}} />));
    await user.type(screen.getByLabelText(/^Project name/), 'Test Tower');
    await user.type(screen.getByLabelText(/^Planned start/), '2026-12-10');
    await user.type(screen.getByLabelText(/^Planned end/), '2026-12-01');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/before the start date/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the form and what was typed when the server refuses', async () => {
    fetchMock.mockResolvedValue(json({ success: false, error: { code: 'CONFLICT', message: 'The project could not be created. Try again.', details: [] } }, 409));
    const user = userEvent.setup();
    render(wrap(<NewProjectDialog onClose={() => {}} />));
    await user.type(screen.getByLabelText(/^Project name/), 'Duplicate');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByText('The project could not be created. Try again.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Project name/)).toHaveValue('Duplicate');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('keeps the create button off until the required fields are filled', async () => {
    render(wrap(<NewProjectDialog onClose={() => {}} />));
    expect(screen.getByRole('button', { name: /create project/i })).toBeDisabled();
  });
});

describe('AddMemberDialog', () => {
  const emptyProject = { id: 'p', organisations: [] } as unknown as ProjectDetail;
  it('explains that organisations come first when the project has none', () => {
    render(wrap(<AddMemberDialog project={emptyProject} members={[] as ProjectMember[]} onClose={() => {}} />));
    expect(screen.getByText(/no organisations yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^add person$/i })).not.toBeInTheDocument();
  });

  it('offers people who are not already on the project, and starts from their own organisation', async () => {
    const project = { id: 'p', organisations: [{ id: 'po1', organisationId: 'o-b', organisationName: 'Demo Builders', projectRole: 'contractor' }] } as unknown as ProjectDetail;
    const members = [{ id: 'm1', userId: 'u-on', status: 'active' }] as unknown as ProjectMember[];
    fetchMock.mockResolvedValue(json({ success: true, data: [
      { id: 'u-on', fullName: 'Already There', organisationId: 'o-b', organisationName: 'Demo Builders', status: 'active' },
      { id: 'u-new', fullName: 'Fresh Person', organisationId: 'o-b', organisationName: 'Demo Builders', status: 'active' },
      { id: 'u-off', fullName: 'Switched Off', organisationId: 'o-b', organisationName: 'Demo Builders', status: 'disabled' },
    ], meta: {} }));
    const user = userEvent.setup();
    render(wrap(<AddMemberDialog project={project} members={members} onClose={() => {}} />));
    await waitFor(() => expect(screen.getByRole('option', { name: /Fresh Person/ })).toBeInTheDocument());
    expect(screen.queryByRole('option', { name: /Already There/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Switched Off/ })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Person/), 'u-new');
    expect(screen.getByLabelText(/^Organisation on this project/)).toHaveValue('po1');
  });
});

describe('hasSystemPermission', () => {
  const session = (systemPermissions: string[], memberPerms: string[] = []): Session => ({
    user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A' },
    access: { systemRoles: [], systemPermissions, memberships: [{ projectId: 'p', role: 'project_manager', organisationRole: 'consultant', permissions: memberPerms }] },
  });
  it('is true only for platform-wide permissions, never for ones held on a single project', () => {
    expect(hasSystemPermission(session(['user:view']), 'user:view')).toBe(true);
    expect(hasSystemPermission(session([], ['user:view']), 'user:view')).toBe(false);
    expect(hasSystemPermission(null, 'user:view')).toBe(false);
  });
});

describe('discipline defaults', () => {
  const session = (primary: string | null, memberDiscipline: string | null): Session => ({
    user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A', primaryDisciplineId: primary },
    access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p', role: 'project_manager', organisationRole: 'consultant', permissions: [], disciplineId: memberDiscipline }] },
  });
  const list = [{ id: 'd-arch' }, { id: 'd-qs' }];
  it('prefers the project discipline, then the person\'s own, and only if offered', () => {
    expect(defaultDisciplineId(session('d-qs', 'd-arch'), 'p', list)).toBe('d-arch');
    expect(defaultDisciplineId(session('d-qs', null), 'p', list)).toBe('d-qs');
    expect(defaultDisciplineId(session('gone', null), 'p', list)).toBe('');
    expect(defaultDisciplineId(null, 'p', list)).toBe('');
  });

  it('Add person starts from the person\'s discipline and sends it', async () => {
    const project = { id: 'p', organisations: [{ id: 'po1', organisationId: 'o-b', organisationName: 'PLENG', projectRole: 'consultant' }] } as unknown as ProjectDetail;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return json({ success: true, data: { id: 'm' }, meta: {} });
      if (String(url).includes('/disciplines')) return json({ success: true, data: [{ id: 'd-arch', key: 'architect', name: 'Architect' }], meta: {} });
      return json({ success: true, data: [{ id: 'u-new', fullName: 'Fresh Person', organisationId: 'o-b', organisationName: 'PLENG', status: 'active', primaryDisciplineId: 'd-arch' }], meta: {} });
    });
    const user = userEvent.setup();
    render(wrap(<AddMemberDialog project={project} members={[]} onClose={() => {}} />));
    await waitFor(() => expect(screen.getByRole('option', { name: /Fresh Person/ })).toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('option', { name: 'Architect' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Person/), 'u-new');
    expect(screen.getByLabelText(/^Discipline on this project/)).toHaveValue('architect');
    await user.click(screen.getByRole('button', { name: /^add person$/i }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST');
      expect(JSON.parse((post![1] as RequestInit).body as string)).toMatchObject({ userId: 'u-new', disciplineKey: 'architect' });
    });
  });
});
