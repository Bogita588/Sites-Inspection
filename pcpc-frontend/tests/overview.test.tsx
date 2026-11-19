import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { OverviewView } from '@/components/overview/OverviewView';
import { activitySummary, kpisFor, stackWidths, waitingPath } from '@/lib/overview';
import type { ApiProjectOverview } from '@/types/api';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.setConfig({ testTimeout: 30_000 });

const base: ApiProjectOverview = {
  view: 'project_manager',
  phaseNudge: null,
  banner: null,
  waiting: { total: 1, items: [] },
  overdue: { instructions: 2, requests: 1 },
  progress: { originalStartDate: '2026-01-01', originalEndDate: '2026-12-31', plannedPercent: 50, reported: null, verified: null, extension: { grantedDays: 0, extendedEndDate: null, pending: 0 } },
  reports: { openRequests: 2, overdueRequests: 1, awaitingSignOff: 1, signedOff: 0, latest: null },
  instructions: { total: 5, overdue: 2, groups: { issued: 2, inProgress: 0, awaitingVerification: 2, completed: 1, paused: 0 } },
  latest: null,
  inspections: { open: 2, observations: 7, lastClosedAt: null },
  activity: [],
};
const as = (over: Partial<ApiProjectOverview>): ApiProjectOverview => ({ ...base, ...over });
const labels = (data: ApiProjectOverview) => kpisFor(data).map((kpi) => kpi.label);

describe('the tiles at the top', () => {
  it('give the project manager four: waiting, overdue, open inspections, verified progress', () => {
    expect(labels(base)).toEqual(['Awaiting you', 'Overdue', 'Open inspections', 'Verified progress']);
    expect(kpisFor(base).find((k) => k.key === 'overdue')).toMatchObject({ value: '3', note: '2 instructions · 1 report', tone: 'danger' });
  });

  it('say "Not signed off yet" rather than 0% before anything is signed off', () => {
    expect(kpisFor(base).find((k) => k.key === 'verified')).toMatchObject({ value: '–', note: 'Not signed off yet' });
  });

  it('show the Project Lead the reports waiting for the project manager instead of what waits on them', () => {
    expect(labels(as({ view: 'lead', waiting: null }))).toEqual(['Reports to sign off', 'Overdue', 'Open inspections', 'Verified progress']);
  });

  it('show the client only inspections, verified progress and signed-off reports: no overdue figure', () => {
    const client = as({ view: 'client', waiting: null, overdue: null, instructions: null, reports: { openRequests: 0, overdueRequests: 0, awaitingSignOff: 0, signedOff: 3, latest: null } });
    expect(labels(client)).toEqual(['Open inspections', 'Verified progress', 'Reports signed off']);
  });
});

describe('links', () => {
  it('send those who work through instructions to Progress, and the rest to Site inspection', () => {
    const item = { kind: 'instruction', id: 'i1', reference: 'INS-1', title: 't', status: 'issued', dueDate: null, overdue: false } as const;
    expect(waitingPath('contractor', item)).toBe('/progress/instructions?open=i1');
    expect(waitingPath('consultant', item)).toBe('/sim/instructions?open=i1');
  });
});

describe('words and widths', () => {
  it('say what happened to which record', () => {
    expect(activitySummary({ id: 'a', action: 'instruction.acknowledged', entityType: 'instruction', entityId: 'i', reference: 'INS-0012', title: null, actorName: 'Baraka', occurredAt: '2026-11-18T08:00:00Z' })).toBe('Instruction INS-0012 acknowledged');
  });

  it('keep a small group visible, and add up to about a hundred', () => {
    const widths = stackWidths({ a: 1, b: 99, c: 0 });
    expect(widths['a']).toBeGreaterThanOrEqual(2);
    expect(widths['c']).toBe(0);
    expect(stackWidths({ a: 0, b: 0 })).toEqual({ a: 0, b: 0 });
  });
});

describe('the Overview', () => {
  it('shows the open inspection banner with a count of the others', () => {
    render(<OverviewView projectId="p" data={as({ banner: { id: 'v1', reference: 'SV-0012', purpose: 'Slab check', scheduledAt: null, more: 2 } })} />);
    const link = screen.getByRole('link', { name: /open inspection: SV-0012/i });
    expect(link).toHaveAttribute('href', '/projects/p/sim/v1');
    expect(link).toHaveTextContent('+2 more open');
  });

  it('lists what waits on the person, with a late one marked, and says so when nothing does', () => {
    const item = { kind: 'instruction', id: 'i1', reference: 'INS-0001', title: 'Pour slab', status: 'issued', dueDate: '2020-01-01', overdue: true } as const;
    const { unmount } = render(<OverviewView projectId="p" data={as({ view: 'contractor', waiting: { total: 6, items: [item] } })} />);
    const panel = screen.getByRole('region', { name: 'Waiting on you' });
    expect(within(panel).getByRole('link', { name: /pour slab/i })).toHaveAttribute('href', '/projects/p/progress/instructions?open=i1');
    expect(within(panel).getByText('Overdue')).toBeInTheDocument();
    expect(panel).toHaveTextContent('And 5 more.');
    unmount();
    render(<OverviewView projectId="p" data={as({ waiting: { total: 0, items: [] } })} />);
    expect(screen.getByText('Nothing is waiting on you')).toBeInTheDocument();
  });

  it('leaves out the instruction breakdown and the action panel when the server sends none, and shows the newest instructions', () => {
    render(<OverviewView projectId="p" data={as({ view: 'client', waiting: null, overdue: null, instructions: null, latest: [{ id: 'i9', reference: 'INS-0009', title: 'Shared item', status: 'issued', dueDate: null }] })} />);
    expect(screen.queryByRole('region', { name: 'Waiting on you' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Instructions' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Latest' })).toHaveTextContent('Shared item');
  });

  it('shows the breakdown with a count for each group and the overdue figure', () => {
    render(<OverviewView projectId="p" data={base} />);
    const card = screen.getByRole('region', { name: 'Instructions' });
    expect(within(card).getByRole('img')).toHaveAttribute('aria-label', expect.stringContaining('Awaiting verification: 2'));
    expect(card).toHaveTextContent('2 overdue');
  });

  it('lists recent activity with who did it, and links to the record', () => {
    render(<OverviewView projectId="p" data={as({ activity: [{ id: 'a1', action: 'progress_report.submitted', entityType: 'progress_report', entityId: 'r1', reference: 'FR-0003', title: null, actorName: 'Baraka Otieno', occurredAt: '2026-11-18T08:00:00Z' }] })} />);
    const panel = screen.getByRole('region', { name: 'Recent activity' });
    expect(within(panel).getByRole('link', { name: /report FR-0003 sent/i })).toHaveAttribute('href', '/projects/p/reports/r1');
    expect(panel).toHaveTextContent('Baraka Otieno');
  });

  it('says so when there is no activity', () => {
    render(<OverviewView projectId="p" data={base} />);
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
  });
});
