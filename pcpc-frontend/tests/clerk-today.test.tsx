import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ClerkToday } from '@/components/overview/ClerkToday';
import { OverviewView } from '@/components/overview/OverviewView';
import type { ApiProjectOverview } from '@/types/api';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.setConfig({ testTimeout: 30_000 });

const overview = (over: Partial<ApiProjectOverview> = {}): ApiProjectOverview => ({
  view: 'clerk_of_works',
  phaseNudge: null,
  banner: { id: 'v1', reference: 'SV-0001', purpose: 'Foundation inspection', scheduledAt: '2026-11-30T09:00:00Z', more: 0 },
  waiting: {
    total: 2,
    items: [
      { kind: 'instruction', id: 'i1', reference: 'INS-0001', title: 'Fix the column formwork', status: 'submitted_for_verification', dueDate: '2027-01-20', overdue: false },
      { kind: 'request', id: 'r1', reference: null, title: 'Weekly report, 30 Nov to 5 Dec', status: null, dueDate: '2026-12-05', overdue: true },
    ],
  },
  overdue: null,
  progress: null,
  reports: { openRequests: 1, overdueRequests: 1, awaitingSignOff: 0, signedOff: 0, latest: null },
  instructions: { total: 3, overdue: 0, groups: { issued: 2, inProgress: 0, awaitingVerification: 1, completed: 0, paused: 0 } },
  latest: null,
  inspections: { open: 1, observations: 0, lastClosedAt: null },
  activity: [],
  ...over,
});
const project = { reference: 'DEMO-01', name: 'Demo School Classroom Block', phase: 'in_progress' } as const;

describe("the clerk of works' home", () => {
  it('opens on the inspection to continue, as one big link', () => {
    render(<ClerkToday projectId="p1" data={overview()} project={project} />);
    const link = screen.getByRole('link', { name: /Continue inspection SV-0001/ });
    expect(link).toHaveAttribute('href', '/projects/p1/sim/v1');
  });

  it('offers to start an inspection when none is open, and only if the clerk may', async () => {
    const start = vi.fn();
    const user = userEvent.setup({ delay: null });
    const { rerender } = render(<ClerkToday projectId="p1" data={overview({ banner: null })} project={project} onNewInspection={start} />);
    await user.click(screen.getByRole('button', { name: 'Start an inspection' }));
    expect(start).toHaveBeenCalledTimes(1);
    rerender(<ClerkToday projectId="p1" data={overview({ banner: null })} project={project} />);
    expect(screen.queryByRole('button', { name: 'Start an inspection' })).toBeNull();
    expect(screen.getByText('No inspection is open.')).toBeInTheDocument();
  });

  it('lists what is waiting, each with one button in the clerk\'s own words, and flags what is late', () => {
    render(<ClerkToday projectId="p1" data={overview()} project={project} />);
    const todo = screen.getByRole('region', { name: 'To do on site' });
    expect(within(todo).getByText('2 waiting')).toBeInTheDocument();
    expect(within(todo).getByRole('link', { name: /Check on site: Fix the column formwork/ })).toHaveAttribute('href', '/projects/p1/sim/instructions?open=i1');
    expect(within(todo).getByRole('link', { name: /Write the report: Weekly report/ })).toHaveAttribute('href', '/projects/p1/reports');
    expect(within(todo).getByText('Overdue')).toBeInTheDocument();
  });

  it('says so, in green, when nothing is waiting', () => {
    render(<ClerkToday projectId="p1" data={overview({ waiting: { total: 0, items: [] } })} project={project} />);
    expect(screen.getByRole('status')).toHaveTextContent('Nothing is waiting on you');
  });

  it('says how many more there are when the list is cut short', () => {
    render(<ClerkToday projectId="p1" data={overview({ waiting: { total: 9, items: overview().waiting!.items } })} project={project} />);
    expect(screen.getByText('And 7 more.')).toBeInTheDocument();
  });
});

describe('the project at a glance, under the clerk\'s own work', () => {
  it('leaves out the open inspection, the tiles and the waiting list, which are shown above, and keeps the rest', () => {
    render(<OverviewView projectId="p1" data={overview()} glance />);
    expect(screen.queryByText(/Open inspection:/)).toBeNull();
    expect(screen.queryByRole('list', { name: 'Key figures' })).toBeNull();
    expect(screen.queryByText('Action required')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Instructions' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Reports' })).toBeInTheDocument();
  });

  it('is unchanged for everyone else', () => {
    render(<OverviewView projectId="p1" data={overview({ view: 'project_manager' })} />);
    expect(screen.getByText('Open inspection: SV-0001')).toBeInTheDocument();
    expect(screen.getByText('Action required')).toBeInTheDocument();
  });
});
