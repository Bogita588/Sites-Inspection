import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import TeamPage from '@/app/(app)/projects/[projectId]/team/page';
import type { Membership, Session } from '@/types/api';

vi.mock('next/navigation', () => ({ useParams: () => ({ projectId: 'p1' }), useRouter: () => ({ push: vi.fn() }) }));

let session: Session;
vi.mock('@/lib/session', () => ({ useSession: () => ({ session }), SESSION_KEY: ['session'] }));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.mock('@/lib/queries', () => ({
  useMembers: () => ({ data: [{ id: 'm1', userId: 'u2', fullName: 'Wanjiru Kamau', email: 'w@x.test', role: 'consultant', organisationName: 'Plenge', organisationRole: 'consultant', status: 'active' }], isPending: false, isError: false }),
  useProject: () => ({ data: { id: 'p1', reference: 'PRJ-1', name: 'Tower', organisations: [{ id: 'po1', organisationId: 'o1', organisationName: 'Plenge', projectRole: 'consultant' }] } }),
  useEndMember: () => ({ mutateAsync: vi.fn() }),
  useChangeProjectManager: () => ({ mutateAsync: vi.fn() }),
}));

const as = (role: string, permissions: string[], systemRoles: string[] = [], systemPermissions: string[] = []): Session => ({
  user: { userId: 'u1', organisationId: 'o1', email: 'a@x.test', fullName: 'A Person' },
  access: { systemRoles, systemPermissions, memberships: [{ projectId: 'p1', role, organisationRole: 'consultant', permissions } as Membership] },
});
const PM = ['project:view', 'project:manage_members', 'user:view', 'organisation:create'];

beforeEach(() => vi.clearAllMocks());

describe('the Team page', () => {
  it('gives the project manager the team: add an organisation, add a person, but not the project details', () => {
    session = as('project_manager', PM);
    render(<TeamPage />);
    expect(screen.queryByRole('button', { name: /edit project details/i })).toBeNull();
    expect(screen.getByRole('button', { name: /add organisation/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add person/i })).toBeInTheDocument();
    expect(screen.queryByText(/the project manager changes who is on the project/i)).toBeNull();
  });

  it('gives the Project Lead the project details, but not the team', () => {
    session = as('x', [], ['main_consultant'], ['project:view', 'project:edit', 'user:view']);
    session.access.memberships = [];
    render(<TeamPage />);
    expect(screen.getByRole('button', { name: /edit project details/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add person/i })).toBeNull();
  });

  it('shows a consultant the team, but no way to change it, and says who can', () => {
    session = as('consultant', ['project:view']);
    render(<TeamPage />);
    expect(screen.getAllByText('Wanjiru Kamau').length).toBeGreaterThan(0); // the table and the phone cards both list them
    expect(screen.queryByRole('button', { name: /edit project details/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add organisation/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add person/i })).toBeNull();
    expect(screen.getByText(/the project manager changes who is on the project; the project lead and ict change its details/i)).toBeInTheDocument();
  });

  it('shows the contractor and the client the same: read only', () => {
    for (const role of ['contractor_representative', 'client_representative']) {
      session = as(role, ['project:view']);
      const { unmount } = render(<TeamPage />);
      expect(screen.queryByRole('button', { name: /add person|add organisation|edit project details/i }), role).toBeNull();
      expect(screen.getByText(/the project manager changes who is on the project/i)).toBeInTheDocument();
      unmount();
    }
  });

  it('keeps an administrator able to help, as an override for support', () => {
    session = as('x', [], ['ict_admin'], ['project:view', 'project:edit', 'project:manage_members', 'project:change_manager', 'user:view', 'organisation:create']);
    session.access.memberships = [];
    render(<TeamPage />);
    expect(screen.getByRole('button', { name: /edit project details/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add person/i })).toBeInTheDocument();
  });

  it('offers the administrator, and nobody else, a way to change the project manager', () => {
    session = as('x', [], ['ict_admin'], ['project:view', 'project:change_manager']);
    session.access.memberships = [];
    const { unmount } = render(<TeamPage />);
    expect(screen.getByRole('button', { name: /change project manager/i })).toBeInTheDocument();
    unmount();
    session = as('project_manager', PM);
    render(<TeamPage />);
    expect(screen.queryByRole('button', { name: /change project manager/i })).toBeNull();
  });
});
