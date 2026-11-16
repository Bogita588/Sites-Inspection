import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AuditPage from '@/app/(app)/administration/audit/page';
import type { ApiAuditEntry, Session } from '@/types/api';

const useAuditLog = vi.fn();
let session: Session;
let pages: { items: ApiAuditEntry[]; total: number }[] = [];
let hasNextPage = false;
const fetchNextPage = vi.fn();

vi.mock('@/lib/session', () => ({ useSession: () => ({ session }) }));
vi.mock('@/lib/queries', () => ({
  useAuditLog: (...args: unknown[]) => (useAuditLog(...args), { isPending: false, isError: false, data: { pages }, hasNextPage, fetchNextPage, isFetchingNextPage: false, refetch: vi.fn() }),
  useAuditFacets: () => ({ data: { actions: ['user.created', 'project.updated'], entityTypes: ['user', 'project'] } }),
  useUsers: () => ({ data: [{ id: 'u1', fullName: 'Ann Admin' }] }),
  useProjects: () => ({ data: [{ id: 'p1', name: 'Tower' }] }),
}));

const entry = (over: Partial<ApiAuditEntry> = {}): ApiAuditEntry => ({
  id: 'a1', occurredAt: '2026-11-16T10:00:00Z', actorUserId: 'u1', actorName: 'Ann Admin', action: 'user.updated', entityType: 'user', entityId: 'e1',
  projectId: null, projectReference: null, projectName: null, previousValue: { phone: '1' }, newValue: { phone: '2' }, reason: 'Corrected', requestId: 'r1', ...over,
});
const as = (permissions: string[]): Session => ({
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A' },
  access: { systemRoles: [], systemPermissions: permissions, memberships: [] },
});

beforeEach(() => {
  useAuditLog.mockReset();
  session = as(['audit:view']);
  pages = [{ items: [entry()], total: 120 }];
  hasNextPage = true;
});

describe('the audit log page', () => {
  it('is only for those who may view the audit log', () => {
    session = as([]);
    render(<AuditPage />);
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
  });

  it('lists entries with how many there are in all, and loads more', async () => {
    render(<AuditPage />);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 120');
    await userEvent.click(screen.getByRole('button', { name: /show more/i }));
    expect(fetchNextPage).toHaveBeenCalled();
  });

  it('narrows by what was chosen, and clears again', async () => {
    render(<AuditPage />);
    await userEvent.selectOptions(screen.getByLabelText('Action'), 'user.created');
    expect(useAuditLog).toHaveBeenLastCalledWith({ action: 'user.created' }, { enabled: true });
    await userEvent.type(screen.getByLabelText('Search'), 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(useAuditLog).toHaveBeenLastCalledWith({ action: 'user.created', q: 'password' }, { enabled: true });
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(useAuditLog).toHaveBeenLastCalledWith({}, { enabled: true });
  });

  it('opens an entry to show what changed', async () => {
    render(<AuditPage />);
    await userEvent.click(screen.getAllByText('User updated')[0]!);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('phone')).toBeInTheDocument();
    expect(within(dialog).getByText('Corrected')).toBeInTheDocument();
  });

  it('says so when nothing matches', () => {
    pages = [{ items: [], total: 0 }];
    hasNextPage = false;
    render(<AuditPage />);
    expect(screen.getByText(/no entries match/i)).toBeInTheDocument();
  });
});
