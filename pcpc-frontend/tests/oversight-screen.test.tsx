import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { OversightScreen } from '@/components/oversight/OversightScreen';
import { formatHours } from '@/lib/format';
import type { ApiOversight } from '@/types/api';

let state: { data?: ApiOversight; isLoading?: boolean; isError?: boolean } = {};
vi.mock('@/lib/queries', () => ({ useOversight: () => state }));

const who = { projectId: 'p1', projectReference: 'PRJ-0001', projectName: 'Karen Villas', contractor: 'BuildCo' };
const full: ApiOversight = {
  month: '2030-03',
  projectsCovered: 2,
  generatedAt: '2030-03-31T00:00:00Z',
  overdue: {
    total: 2,
    projects: [{ projectId: 'p1', reference: 'PRJ-0001', name: 'Karen Villas', count: 2, oldestDays: 40 }],
    worst: [{ ...who, instructionId: 'i1', reference: 'INS-0007', title: 'Replace the slab', dueDate: '2030-02-10', status: 'in_progress', daysLate: 40 }],
  },
  contractors: [{ contractor: 'BuildCo', issued: 3, medianHoursToAcknowledge: 6, medianHoursToSubmit: 72, unacknowledgedNow: 1, sentBack: 1 }],
  verification: {
    clerkOfWorks: { waitingNow: 2, oldestDays: 9, medianHoursThisMonth: 30, finishedThisMonth: 4 },
    projectManager: { waitingNow: 0, oldestDays: 0, medianHoursThisMonth: null, finishedThisMonth: 0 },
    oldest: [{ ...who, instructionId: 'i2', reference: 'INS-0009', title: 'Test the pipes', waitingOn: 'clerk_of_works', daysWaiting: 9 }],
  },
  monthly: [{ projectId: 'p1', reference: 'PRJ-0001', name: 'Karen Villas', issued: 4, closed: 1, sentBack: 1, openNow: 5, previous: { issued: 2, closed: 3 } }],
};

describe('the management view', () => {
  it('says how long things took the way people say it', () => {
    expect([formatHours(null), formatHours(0.3), formatHours(6.4), formatHours(36), formatHours(72)]).toEqual(['–', 'under 1 h', '6 h', '36 h', '3 days']);
  });

  it('shows the four questions: overdue, contractor response, verification and project performance, each linking to the instruction', () => {
    state = { data: full };
    render(<OversightScreen />);
    expect(screen.getByRole('heading', { name: 'Management' })).toBeInTheDocument();
    const worst = within(screen.getByRole('table', { name: 'Most overdue instructions' }));
    expect(worst.getByRole('link', { name: /INS-0007/ })).toHaveAttribute('href', '/projects/p1/sim/instructions?open=i1');
    expect(worst.getByText('40 days')).toBeInTheDocument();
    const contractors = within(screen.getByRole('table', { name: 'Contractor response' }));
    expect(contractors.getByText('BuildCo')).toBeInTheDocument();
    expect(contractors.getByText('3 days')).toBeInTheDocument();
    expect(screen.getByText('Waiting for the clerk of works')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Longest waiting' })).getByRole('link', { name: /INS-0009/ })).toHaveAttribute('href', '/projects/p1/sim/instructions?open=i2');
    const monthly = within(screen.getByRole('table', { name: 'Project performance' }));
    expect(monthly.getByText('(before: 2)')).toBeInTheDocument();
    expect(monthly.getByText('(before: 3)')).toBeInTheDocument();
  });

  it('says plainly when nothing is overdue and when there are no projects', () => {
    state = { data: { ...full, overdue: { total: 0, projects: [], worst: [] } } };
    const first = render(<OversightScreen />);
    expect(screen.getByText('Nothing is overdue.')).toBeInTheDocument();
    first.unmount();
    state = { data: { ...full, projectsCovered: 0 } };
    render(<OversightScreen />);
    expect(screen.getByText('No projects yet')).toBeInTheDocument();
  });

  it('shows a loading state, and an error that can be retried by reloading', () => {
    state = { isLoading: true };
    const first = render(<OversightScreen />);
    expect(screen.getByText(/loading the management view/i)).toBeInTheDocument();
    first.unmount();
    state = { isError: true };
    render(<OversightScreen />);
    expect(screen.getByText('Could not load this')).toBeInTheDocument();
  });
});
