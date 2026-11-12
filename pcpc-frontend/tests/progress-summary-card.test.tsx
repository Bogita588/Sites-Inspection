import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ProgressSummaryCard } from '@/components/progress/ProgressSummaryCard';
import type { ApiProgressSummary } from '@/types/api';

const summary = (over: Partial<ApiProgressSummary> = {}): ApiProgressSummary => ({
  originalStartDate: '2026-01-01', originalEndDate: '2026-12-31', plannedPercent: 52.4,
  reported: { reportId: 'r2', reference: 'PRG-0002', percent: 50, periodEnd: '2026-11-30', submittedAt: '2026-12-01T08:00:00Z' },
  verified: { reportId: 'r2', reference: 'PRG-0002', percent: 44, periodEnd: '2026-11-30', signedOffAt: '2026-12-02T08:00:00Z' },
  extension: { grantedDays: 0, extendedEndDate: null, pending: 0 }, ...over,
});
const bar = (name: string) => screen.getByRole('progressbar', { name });

describe('the progress figures', () => {
  it('show the plan, what was reported and what the project manager verified, side by side', () => {
    render(<ProgressSummaryCard summary={summary()} />);
    expect(bar('Planned by the programme')).toHaveAttribute('aria-valuenow', '52.4');
    expect(bar('Reported')).toHaveAttribute('aria-valuenow', '50');
    expect(bar('Verified by the project manager')).toHaveAttribute('aria-valuenow', '44');
    expect(screen.getByText('44%')).toBeInTheDocument();
    expect(screen.getByText(/PRG-0002, period to/)).toBeInTheDocument();
  });

  it('say plainly when nothing has been reported or signed off', () => {
    render(<ProgressSummaryCard summary={summary({ plannedPercent: null, reported: null, verified: null })} />);
    expect(screen.getByText(/no start and finish dates yet/i)).toBeInTheDocument();
    expect(screen.getByText(/no report sent yet/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing signed off yet/i)).toBeInTheDocument();
    expect(bar('Reported')).not.toHaveAttribute('aria-valuenow');
  });

  it('keep the original finish date, and show granted time beside it rather than in place of it', () => {
    render(<ProgressSummaryCard summary={summary({ extension: { grantedDays: 34, extendedEndDate: '2027-02-03', pending: 0 } })} />);
    expect(screen.getByText(/original finish/i)).toHaveTextContent('31 Dec 2026');
    expect(screen.getByText(/extended by 34 days to/i)).toHaveTextContent('3 Feb 2027');
  });

  it('show no extension when none was granted', () => {
    render(<ProgressSummaryCard summary={summary()} />);
    expect(screen.queryByText(/extended by/i)).toBeNull();
  });

  it('tell those who may see requests how many wait, and nobody else', () => {
    const { unmount } = render(<ProgressSummaryCard summary={summary({ extension: { grantedDays: 0, extendedEndDate: null, pending: 2 } })} />);
    expect(screen.getByText('2 requests for time waiting')).toBeInTheDocument();
    unmount();
    render(<ProgressSummaryCard summary={summary({ extension: { grantedDays: 0, extendedEndDate: null, pending: null } })} />);
    expect(screen.queryByText(/waiting/i)).toBeNull();
  });

  it('keeps every bar inside its track, whatever the figure', () => {
    render(<ProgressSummaryCard summary={summary({ plannedPercent: 100, reported: { reportId: 'r', reference: 'PRG-0009', percent: 100, periodEnd: '2026-12-31', submittedAt: null }, verified: null })} />);
    const track = within(bar('Planned by the programme'));
    expect(track).toBeDefined();
    expect(bar('Planned by the programme').firstElementChild).toHaveStyle({ width: '100%' });
  });
});
