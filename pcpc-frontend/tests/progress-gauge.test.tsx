import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ProgressGauge, gapAgainstProgramme } from '@/components/progress/ProgressGauge';
import type { ApiProgressSummary } from '@/types/api';

const summary = (over: Partial<ApiProgressSummary> = {}): ApiProgressSummary => ({
  originalStartDate: '2026-01-01',
  originalEndDate: '2026-11-30',
  plannedPercent: 62.1,
  reported: null,
  verified: null,
  extension: { grantedDays: 0, extendedEndDate: null, pending: 0 },
  ...over,
});
const reported = { reference: 'FR-0003', percent: 55, periodEnd: '2026-11-15', byName: 'Joseph Otieno', byOrganisationRole: 'contractor' } as ApiProgressSummary['reported'];
const verified = { reference: 'FR-0002', percent: 48, signedOffAt: '2026-11-10T08:00:00Z', signedOffByName: 'Grace Wanjiru' } as ApiProgressSummary['verified'];

describe('the progress gauge under the page heading', () => {
  it('shows the programme, the report and the verified figure, and says plainly when there is no report or sign-off yet', () => {
    render(<ProgressGauge summary={summary()} />);
    const figure = (label: string) => screen.getByText(label).closest('div')!.querySelector('dd')!;
    expect(figure('Planned by the programme')).toHaveTextContent('62.1%');
    expect(figure('Reported')).toHaveTextContent('–');
    expect(screen.getByText('No report sent yet.')).toBeInTheDocument();
    expect(screen.getByText('Nothing signed off yet.')).toBeInTheDocument();
    expect(screen.getByText(/original finish 30 nov 2026/i)).toBeInTheDocument();
  });

  it('names the report and the sign-off behind each figure', () => {
    render(<ProgressGauge summary={summary({ reported, verified })} />);
    expect(screen.getByText(/FR-0003 by Joseph Otieno \(Contractor\), period to/)).toBeInTheDocument();
    expect(screen.getByText(/FR-0002, signed off by Grace Wanjiru/)).toBeInTheDocument();
    expect(screen.getByText('Verified by the project manager').closest('div')!.querySelector('dd')).toHaveTextContent('48%');
  });

  it('says how the verified figure stands against the programme, in words', () => {
    expect(gapAgainstProgramme(summary({ verified }))?.text).toBe('Verified progress is 14.1 points behind the programme.');
    expect(gapAgainstProgramme(summary({ plannedPercent: 40, verified }))?.text).toBe('Verified progress is 8 points ahead of the programme.');
    expect(gapAgainstProgramme(summary({ plannedPercent: 48, verified }))?.text).toBe('Verified progress is on the programme.');
    expect(gapAgainstProgramme(summary())).toBeNull();
    expect(gapAgainstProgramme(summary({ plannedPercent: null, verified }))).toBeNull();
  });

  it('shows time that was granted beside the original finish, and the requests still waiting', () => {
    render(<ProgressGauge summary={summary({ extension: { grantedDays: 14, extendedEndDate: '2026-12-14', pending: 2 } })} />);
    const band = screen.getByRole('region', { name: 'Progress' });
    expect(within(band).getByText(/original finish 30 nov 2026/i)).toBeInTheDocument();
    expect(within(band).getByText(/extended by 14 days to 14 dec 2026/i)).toBeInTheDocument();
    expect(within(band).getByText('2 requests for time waiting')).toBeInTheDocument();
  });

  it('draws the track only as a picture: the figures are in the words, so a screen reader is not read it twice', () => {
    render(<ProgressGauge summary={summary({ reported, verified })} />);
    const band = screen.getByRole('region', { name: 'Progress' });
    expect(band.querySelector('[aria-hidden="true"].mt-5')).not.toBeNull();
    expect(within(band).queryByRole('progressbar')).toBeNull();
  });

  it('says there are no dates yet when the project has no programme', () => {
    render(<ProgressGauge summary={summary({ plannedPercent: null, originalEndDate: null })} />);
    expect(screen.getByText('The project has no start and finish dates yet.')).toBeInTheDocument();
  });
});
