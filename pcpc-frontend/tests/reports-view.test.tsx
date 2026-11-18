import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ReportsView } from '@/components/reports/ReportsView';
import type { ApiProgressReport, ApiReportRequest } from '@/types/api';

const report = (id: string, over: Partial<ApiProgressReport> = {}): ApiProgressReport => ({ id, reference: `PRG-000${id}`, authorOrganisationRole: 'contractor', periodStart: '2026-10-01', periodEnd: '2026-10-31', reportedPercent: 35, status: 'submitted', verifiedPercent: null, createdBy: 'u-contractor', ...over }) as ApiProgressReport;
const request = (id: string, over: Partial<ApiReportRequest> = {}): ApiReportRequest =>
  ({ id, requestedFromRole: 'contractor_representative', kind: 'weekly', periodStart: '2026-11-09', periodEnd: '2026-11-15', dueDate: '2026-11-17', note: null, status: 'open', skipReason: null, overdue: false, report: null, createdBy: 'u-pm', createdAt: '2026-11-16T08:00:00Z', version: 1, ...over }) as ApiReportRequest;

function setup(over: Partial<React.ComponentProps<typeof ReportsView>> = {}) {
  const handlers = { onNewReport: vi.fn(), onAsk: vi.fn(), onSkip: vi.fn(), onCancel: vi.fn() };
  render(
    <ReportsView projectId="p" reports={[report('1'), report('2', { status: 'signed_off', verifiedPercent: 30 })]} requests={[]} nameOf={(id) => (id === 'u-contractor' ? 'Baraka Otieno' : 'Peter PM')} mayWrite={false} mayRequest={false} {...handlers} {...over} />,
  );
  return { ...handlers, user: userEvent.setup({ delay: null }) };
}

describe('the reports screen', () => {
  it('shows a card for each report, opening under Reports, with verified progress only once signed off', () => {
    setup();
    const [sent, signed] = within(screen.getByRole('list', { name: /field reports/i })).getAllByRole('listitem');
    expect(within(sent!).getByRole('link', { name: /open report/i })).toHaveAttribute('href', '/projects/p/reports/1');
    expect(sent).toHaveTextContent('Waiting for the PM');
    expect(sent).toHaveTextContent('By Baraka Otieno (Contractor)');
    expect(sent).toHaveTextContent('Reported 35%');
    expect(sent).not.toHaveTextContent('Verified');
    expect(signed).toHaveTextContent('Verified 30%');
  });

  it('offers a draft or a returned report as something to open and edit', () => {
    setup({ reports: [report('3', { status: 'draft' }), report('4', { status: 'returned' })] });
    expect(screen.getAllByRole('link', { name: /open and edit/i })).toHaveLength(2);
  });

  it('offers to write a report without a request only to those who may write, and a request button only to the project manager', async () => {
    const writer = setup({ mayWrite: true });
    await writer.user.click(screen.getByRole('button', { name: /new report/i }));
    expect(writer.onNewReport).toHaveBeenCalledWith();
    expect(screen.queryByRole('button', { name: /request a report/i })).toBeNull();
  });

  it('shows the project manager the request button and no way to write', async () => {
    const pm = setup({ mayRequest: true });
    await pm.user.click(screen.getByRole('button', { name: /request a report/i }));
    expect(pm.onAsk).toHaveBeenCalledWith();
    expect(screen.queryByRole('button', { name: /new report/i })).toBeNull();
  });

  it('says what to do when there are no reports, according to who is looking', () => {
    const { unmount } = render(<ReportsView projectId="p" reports={[]} requests={[]} nameOf={() => ''} mayWrite mayRequest={false} onNewReport={() => {}} onAsk={() => {}} onSkip={() => {}} onCancel={() => {}} />);
    expect(screen.getByText(/write the first field report/i)).toBeInTheDocument();
    unmount();
    render(<ReportsView projectId="p" reports={[]} requests={undefined} nameOf={() => ''} mayWrite={false} mayRequest={false} onNewReport={() => {}} onAsk={() => {}} onSkip={() => {}} onCancel={() => {}} />);
    expect(screen.getByText(/appear here once they are sent/i)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /report requests/i })).toBeNull();
  });
});

describe('requests for reports', () => {
  it('show what is asked, from whom, for which period and by when, with overdue marked', () => {
    setup({ requests: [request('r1', { overdue: true, note: 'Include the ceiling works' })] });
    const card = within(screen.getByRole('list', { name: /report requests/i })).getByRole('listitem');
    expect(card).toHaveTextContent('Contractor');
    expect(card).toHaveTextContent('Weekly report');
    expect(card).toHaveTextContent('Overdue');
    expect(card).toHaveTextContent('Include the ceiling works');
    expect(card).toHaveTextContent('asked by Peter PM');
  });

  it('let the person asked write the report for it, or say there is none this period', async () => {
    const author = setup({ mayWrite: true, requests: [request('r1')] });
    await author.user.click(screen.getByRole('button', { name: /write this report/i }));
    expect(author.onNewReport).toHaveBeenCalledWith('r1');
    await author.user.click(screen.getByRole('button', { name: /no report this period/i }));
    expect(author.onSkip).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }));
  });

  it('send the person to the draft already started, rather than offering a second report', () => {
    setup({ mayWrite: true, requests: [request('r1', { report: { id: 'rep-9', reference: 'PRG-0009', status: 'draft' } })] });
    expect(screen.getByRole('link', { name: /continue the report/i })).toHaveAttribute('href', '/projects/p/reports/rep-9');
    expect(screen.queryByRole('button', { name: /write this report/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /no report this period/i })).toBeNull();
  });

  it('let the project manager cancel an open one, and ask for the next after an answered one', async () => {
    const pm = setup({ mayRequest: true, requests: [request('open'), request('done', { status: 'submitted' })] });
    expect(screen.getAllByRole('button', { name: /cancel request/i })).toHaveLength(1);
    await pm.user.click(screen.getByRole('button', { name: /cancel request/i }));
    expect(pm.onCancel).toHaveBeenCalledWith(expect.objectContaining({ id: 'open' }));
    await pm.user.click(screen.getByRole('button', { name: /ask for the next one/i }));
    expect(pm.onAsk).toHaveBeenCalledWith(expect.objectContaining({ id: 'done' }));
  });

  it('show a skipped period with the reason, and no actions for the author', () => {
    setup({ mayWrite: true, requests: [request('r1', { status: 'skipped', skipReason: 'Site closed for the week' })] });
    const card = within(screen.getByRole('list', { name: /report requests/i })).getByRole('listitem');
    expect(card).toHaveTextContent('No report this period');
    expect(card).toHaveTextContent('Site closed for the week');
    expect(within(card).queryByRole('button')).toBeNull();
  });
});
