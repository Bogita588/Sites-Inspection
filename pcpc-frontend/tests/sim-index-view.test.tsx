import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SimIndexView, sortPages } from '@/components/sim/SimIndexView';
import type { ApiSimIndexEntry, SiteVisitStatus } from '@/types/api';

const page = (id: string, status: SiteVisitStatus, over: Partial<ApiSimIndexEntry> = {}): ApiSimIndexEntry =>
  ({
    id,
    reference: `SV-000${id}`,
    visitType: 'routine',
    status,
    purpose: `Purpose of visit ${id}`,
    locationText: null,
    scheduledAt: null,
    completedAt: null,
    createdAt: `2026-11-0${id}T08:00:00Z`,
    counts: { observations: 2, defects: 1, instructions: 0 },
    canWrite: false,
    attendees: [],
    ...over,
  }) as unknown as ApiSimIndexEntry;

describe('the SIM index', () => {
  it('puts open pages first, then those waiting, then the rest, newest first within each', () => {
    const sorted = sortPages([page('1', 'completed'), page('2', 'requested'), page('3', 'approved'), page('4', 'approved'), page('5', 'cancelled')]);
    expect(sorted.map((entry) => entry.id)).toEqual(['4', '3', '2', '1', '5']);
  });

  it('shows each visit as a page, with its state and how much was recorded', () => {
    render(<SimIndexView projectId="p" pages={[page('1', 'approved'), page('2', 'requested')]} />);
    const open = screen.getByText('Purpose of visit 1').closest('li')!;
    expect(within(open).getByText('Open')).toBeInTheDocument();
    expect(within(open).getByText('2 observations · 1 defects · 0 instructions')).toBeInTheDocument();
    expect(within(screen.getByText('Purpose of visit 2').closest('li')!).getByText('Waiting for the PM')).toBeInTheDocument();
  });

  it('tells people who may write that they may, and links each card to its page', () => {
    render(<SimIndexView projectId="p" pages={[page('1', 'approved', { canWrite: true }), page('2', 'completed')]} />);
    const writable = screen.getByText('Purpose of visit 1').closest('li')!;
    expect(within(writable).getByText('You can write here')).toBeInTheDocument();
    expect(within(writable).getByRole('link', { name: /open and write/i })).toHaveAttribute('href', '/projects/p/sim/1');
    const reader = screen.getByText('Purpose of visit 2').closest('li')!;
    expect(within(reader).queryByText('You can write here')).toBeNull();
    expect(within(reader).getByRole('link', { name: /open page/i })).toHaveAttribute('href', '/projects/p/sim/2');
  });

  it('filters by state, with the counts shown', async () => {
    const user = userEvent.setup();
    render(<SimIndexView projectId="p" pages={[page('1', 'approved'), page('2', 'requested'), page('3', 'completed'), page('4', 'completed')]} />);
    expect(screen.getByRole('button', { name: 'All (4)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Completed (2)' }));
    expect(screen.queryByText('Purpose of visit 1')).toBeNull();
    expect(screen.getByText('Purpose of visit 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Waiting (1)' }));
    expect(screen.getByText('Purpose of visit 2')).toBeInTheDocument();
    expect(screen.queryByText('Purpose of visit 3')).toBeNull();
  });

  it('explains how a page comes to exist when there are no visits yet', () => {
    render(<SimIndexView projectId="p" pages={[]} />);
    expect(screen.getByText(/no visits yet/i)).toBeInTheDocument();
    expect(screen.getByText(/when the project manager opens it, its page appears here/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /go to site visits/i })).toHaveAttribute('href', '/projects/p/site-visits');
  });
});
