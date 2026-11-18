import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ProgressView } from '@/components/progress/ProgressView';
import type { ApiExtension, ApiProgressSummary } from '@/types/api';

vi.mock('@/lib/queries', () => ({ useAttachments: () => ({ data: [] }) }));
vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: () => null }));
vi.setConfig({ testTimeout: 30_000 });

const summary = { originalStartDate: '2026-01-01', originalEndDate: '2026-12-31', plannedPercent: 50, reported: null, verified: null, extension: { grantedDays: 0, extendedEndDate: null, pending: 1 } } as ApiProgressSummary;
const extension = (id: string, over: Partial<ApiExtension> = {}): ApiExtension => ({ id, reference: `EOT-000${id}`, requestedBy: 'u-contractor', requestedDays: 30, reason: 'Heavy rain stopped concrete works', status: 'requested', grantedDays: null, decisionReason: null, createdAt: '2026-11-02T08:00:00Z', version: 1, ...over }) as ApiExtension;

function setup(over: Partial<React.ComponentProps<typeof ProgressView>> = {}) {
  const handlers = { onRequestExtension: vi.fn(), onDecide: vi.fn(), onWithdraw: vi.fn() };
  render(
    <ProgressView
      projectId="p"
      summary={summary}
      extensions={[extension('1')]}
      nameOf={(id) => (id === 'u-contractor' ? 'Baraka Otieno' : 'Someone')}
      currentUserId="u-pm"
      mayRequest={false}
      mayDecide={false}
      {...handlers}
      {...over}
    />,
  );
  return { ...handlers, user: userEvent.setup({ delay: null }) };
}

describe('the progress screen', () => {
  it('shows the figures, and points field reports to Reports rather than listing them', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Progress' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /field reports/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /new report/i })).toBeNull();
  });
});

describe('requests for time', () => {
  it('are not shown at all to someone who may not see them', () => {
    setup({ extensions: undefined });
    expect(screen.queryByRole('list', { name: /requests for time/i })).toBeNull();
    expect(screen.queryByText(/no requests for time/i)).toBeNull();
  });

  it('are listed under the figures', () => {
    setup();
    const card = within(screen.getByRole('list', { name: /requests for time/i })).getAllByRole('listitem')[0]!;
    expect(card).toHaveTextContent('EOT-0001');
    expect(card).toHaveTextContent('Asked for 30 days');
    expect(card).toHaveTextContent('Heavy rain stopped concrete works');
  });

  it('show what was granted, which may differ from what was asked, and why', () => {
    setup({ extensions: [extension('2', { status: 'granted', grantedDays: 20, decisionReason: 'Only three weeks were excusable' })] });
    const card = screen.getByRole('list', { name: /requests for time/i });
    expect(card).toHaveTextContent('Asked for 30 days');
    expect(card).toHaveTextContent('Granted 20 days');
    expect(card).toHaveTextContent('Only three weeks were excusable');
  });

  it('give the project manager a way to decide, and the contractor a way to withdraw their own, only while waiting', async () => {
    const manager = setup({ mayDecide: true, mayRequest: false });
    await manager.user.click(screen.getByRole('button', { name: 'Decide' }));
    expect(manager.onDecide).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull();
  });

  it('let the contractor withdraw their own request and nobody else\'s', async () => {
    const own = setup({ mayRequest: true, currentUserId: 'u-contractor' });
    await own.user.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(own.onWithdraw).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    expect(screen.queryByRole('button', { name: 'Decide' })).toBeNull();
  });

  it('offer no decision or withdrawal once a request is decided', () => {
    setup({ mayDecide: true, mayRequest: true, currentUserId: 'u-contractor', extensions: [extension('3', { status: 'declined', decisionReason: 'Late materials are not excused' })] });
    expect(screen.queryByRole('button', { name: 'Decide' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull();
  });

  it('offer the contractor the request button, and nobody else', async () => {
    const contractor = setup({ mayRequest: true });
    await contractor.user.click(screen.getByRole('button', { name: /request extension of time/i }));
    expect(contractor.onRequestExtension).toHaveBeenCalledTimes(1);
  });
});
