import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AdminOverview, attentionItems } from '@/components/admin/AdminOverview';
import type { ApiAdminOverview } from '@/types/api';

let state: { data?: ApiAdminOverview; isPending?: boolean; isError?: boolean } = {};
vi.mock('@/lib/queries', () => ({ useAdminOverview: () => ({ isPending: false, isError: false, refetch: vi.fn(), ...state }) }));

const base: ApiAdminOverview = {
  generatedAt: '2026-11-16T10:00:00Z',
  people: { active: 5, invited: 2, disabled: 1, locked: 1 },
  projects: { byStatus: { active: 3 }, activeByPhase: { implementation: 2, design: 1 } },
  organisations: { pleng: 1, contractor: 2 },
  email: { enabled: false, waiting: 4, last24h: { sent: 6, failed: 2 } },
  attention: {
    staleInvites: [{ id: 'i1', fullName: 'Slow Invitee', email: 's@x.test', invitedAt: '2026-11-01T00:00:00Z' }],
    lockedAccounts: [{ id: 'l1', fullName: 'Locked Lara', email: 'l@x.test', lockedUntil: '2026-11-16T12:00:00Z' }],
    failedEmails: 2,
    projectsWithoutManager: [{ id: 'p1', reference: 'PRJ-1', name: 'Tower' }],
    projectsWithoutClerk: [],
  },
  activity: [{ id: 'a1', occurredAt: '2026-11-16T09:00:00Z', action: 'user.created', entityType: 'user', entityId: 'e', projectId: null, actorName: 'Ann Admin' }],
  staleInviteDays: 7,
};

describe('the administration overview', () => {
  it('shows the totals', () => {
    state = { data: base };
    render(<AdminOverview />);
    const totals = screen.getByRole('list', { name: 'Totals' });
    expect(within(totals).getByText('7')).toBeInTheDocument(); // 5 active + 2 invited
    expect(within(totals).getByText(/2 Implementation, 1 Design/)).toBeInTheDocument();
    expect(within(totals).getByText('Off')).toBeInTheDocument();
    expect(within(totals).getByText(/4 waiting, 6 sent in 24h/)).toBeInTheDocument();
  });

  it('lists what needs attention, each with a link to fix it', () => {
    state = { data: base };
    render(<AdminOverview />);
    expect(screen.getByRole('link', { name: /Locked Lara is locked out/ })).toHaveAttribute('href', '/administration/users');
    expect(screen.getByRole('link', { name: /2 emails failed/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Slow Invitee has not accepted/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /PRJ-1 Tower has no project manager/ })).toHaveAttribute('href', '/projects/p1/team');
  });

  it('says so when nothing needs attention, and shows recent activity', () => {
    state = { data: { ...base, attention: { staleInvites: [], lockedAccounts: [], failedEmails: 0, projectsWithoutManager: [], projectsWithoutClerk: [] } } };
    render(<AdminOverview />);
    expect(screen.getByText(/nothing needs attention/i)).toBeInTheDocument();
    expect(screen.getByText('User created')).toBeInTheDocument();
    expect(attentionItems(state.data!)).toEqual([]);
  });

  it('offers to try again when it cannot load', () => {
    state = { isError: true };
    render(<AdminOverview />);
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
