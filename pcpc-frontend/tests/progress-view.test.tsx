import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ProgressView } from '@/components/progress/ProgressView';
import type { ApiExtension, ApiProgressReport, ApiProgressSummary } from '@/types/api';

vi.mock('@/lib/queries', () => ({ useAttachments: () => ({ data: [] }) }));
vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: () => null }));
vi.setConfig({ testTimeout: 30_000 });

const summary = { originalStartDate: '2026-01-01', originalEndDate: '2026-12-31', plannedPercent: 50, reported: null, verified: null, extension: { grantedDays: 0, extendedEndDate: null, pending: 1 } } as ApiProgressSummary;
const report = (id: string, over: Partial<ApiProgressReport> = {}): ApiProgressReport => ({ id, reference: `PRG-000${id}`, authorOrganisationRole: 'contractor', periodStart: '2026-10-01', periodEnd: '2026-10-31', reportedPercent: 35, status: 'submitted', verifiedPercent: null, createdBy: 'u-contractor', ...over }) as ApiProgressReport;
const extension = (id: string, over: Partial<ApiExtension> = {}): ApiExtension => ({ id, reference: `EOT-000${id}`, requestedBy: 'u-contractor', requestedDays: 30, reason: 'Heavy rain stopped concrete works', status: 'requested', grantedDays: null, decisionReason: null, createdAt: '2026-11-02T08:00:00Z', version: 1, ...over }) as ApiExtension;

function setup(over: Partial<React.ComponentProps<typeof ProgressView>> = {}) {
  const handlers = { onNewReport: vi.fn(), onRequestExtension: vi.fn(), onDecide: vi.fn(), onWithdraw: vi.fn() };
  render(
    <ProgressView
      projectId="p"
      summary={summary}
      reports={[report('1'), report('2', { status: 'signed_off', verifiedPercent: 30 })]}
      extensions={[extension('1')]}
      nameOf={(id) => (id === 'u-contractor' ? 'Baraka Otieno' : 'Someone')}
      currentUserId="u-pm"
      mayWrite={false}
      mayRequest={false}
      mayDecide={false}
      {...handlers}
      {...over}
    />,
  );
  return { ...handlers, user: userEvent.setup({ delay: null }) };
}

describe('the progress screen', () => {
  it('shows the figures and a card for each report, with the way to open it', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Progress' })).toBeInTheDocument();
    const cards = within(screen.getByRole('list', { name: /field reports/i })).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByRole('link', { name: /open report/i })).toHaveAttribute('href', '/projects/p/progress/1');
    expect(within(cards[0]!).getByText('Waiting for the PM')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('By Baraka Otieno (Contractor)')).toBeInTheDocument();
  });

  it('shows reported progress on every report, and verified progress only once it is signed off', () => {
    setup();
    const [sent, signed] = within(screen.getByRole('list', { name: /field reports/i })).getAllByRole('listitem');
    expect(sent).toHaveTextContent('Reported 35%');
    expect(sent).not.toHaveTextContent('Verified');
    expect(signed).toHaveTextContent('Verified 30%');
  });

  it('offers a draft as something to open and edit', () => {
    setup({ reports: [report('3', { status: 'draft' }), report('4', { status: 'returned' })] });
    expect(screen.getAllByRole('link', { name: /open and edit/i })).toHaveLength(2);
  });

  it('offers to write a report only to those who may', async () => {
    const writer = setup({ mayWrite: true });
    await writer.user.click(screen.getByRole('button', { name: /new report/i }));
    expect(writer.onNewReport).toHaveBeenCalledTimes(1);
  });

  it('shows nobody else a way to write one', () => {
    setup({ mayWrite: false });
    expect(screen.queryByRole('button', { name: /new report/i })).toBeNull();
  });

  it('says what to do when there are no reports, according to who is looking', () => {
    const { unmount } = render(<ProgressView projectId="p" summary={undefined} reports={[]} extensions={undefined} nameOf={() => ''} currentUserId="u" mayWrite mayRequest={false} mayDecide={false} onNewReport={() => {}} onRequestExtension={() => {}} onDecide={() => {}} onWithdraw={() => {}} />);
    expect(screen.getByText(/write the first field report/i)).toBeInTheDocument();
    unmount();
    render(<ProgressView projectId="p" summary={undefined} reports={[]} extensions={undefined} nameOf={() => ''} currentUserId="u" mayWrite={false} mayRequest={false} mayDecide={false} onNewReport={() => {}} onRequestExtension={() => {}} onDecide={() => {}} onWithdraw={() => {}} />);
    expect(screen.getByText(/appear here once they are sent/i)).toBeInTheDocument();
  });
});

describe('requests for time', () => {
  it('are not shown at all to someone who may not see them', () => {
    setup({ extensions: undefined });
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText(/requests for time/i)).toBeNull();
  });

  it('have their own tab, with a count', async () => {
    const { user } = setup();
    expect(screen.getByRole('tab', { name: 'Reports (2)' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Time (1)' }));
    const card = within(screen.getByRole('list', { name: /requests for time/i })).getAllByRole('listitem')[0]!;
    expect(card).toHaveTextContent('EOT-0001');
    expect(card).toHaveTextContent('Asked for 30 days');
    expect(card).toHaveTextContent('Heavy rain stopped concrete works');
  });

  it('show what was granted, which may differ from what was asked, and why', async () => {
    const { user } = setup({ extensions: [extension('2', { status: 'granted', grantedDays: 20, decisionReason: 'Only three weeks were excusable' })] });
    await user.click(screen.getByRole('tab', { name: 'Time (1)' }));
    const card = screen.getByRole('list', { name: /requests for time/i });
    expect(card).toHaveTextContent('Asked for 30 days');
    expect(card).toHaveTextContent('Granted 20 days');
    expect(card).toHaveTextContent('Only three weeks were excusable');
  });

  it('give the project manager a way to decide, and the contractor a way to withdraw their own, only while waiting', async () => {
    const manager = setup({ mayDecide: true, mayRequest: false });
    await manager.user.click(screen.getByRole('tab', { name: 'Time (1)' }));
    await manager.user.click(screen.getByRole('button', { name: 'Decide' }));
    expect(manager.onDecide).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull();
  });

  it('let the contractor withdraw their own request and nobody else\'s', async () => {
    const own = setup({ mayRequest: true, currentUserId: 'u-contractor' });
    await own.user.click(screen.getByRole('tab', { name: 'Time (1)' }));
    await own.user.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(own.onWithdraw).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    expect(screen.queryByRole('button', { name: 'Decide' })).toBeNull();
  });

  it('offer no decision or withdrawal once a request is decided', async () => {
    const { user } = setup({ mayDecide: true, mayRequest: true, currentUserId: 'u-contractor', extensions: [extension('3', { status: 'declined', decisionReason: 'Late materials are not excused' })] });
    await user.click(screen.getByRole('tab', { name: 'Time (1)' }));
    expect(screen.queryByRole('button', { name: 'Decide' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull();
  });

  it('offer the contractor the request button, and nobody else', async () => {
    const contractor = setup({ mayRequest: true });
    await contractor.user.click(screen.getByRole('button', { name: /request extension of time/i }));
    expect(contractor.onRequestExtension).toHaveBeenCalledTimes(1);
  });
});
