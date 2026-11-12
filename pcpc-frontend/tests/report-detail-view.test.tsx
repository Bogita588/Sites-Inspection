import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ReportDetailView } from '@/components/progress/ReportDetailView';
import type { ApiProgressReportDetail, ReportAction } from '@/types/api';

vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: ({ alt }: { alt: string }) => <div role="img" aria-label={alt} /> }));
vi.setConfig({ testTimeout: 30_000 });

const detail = (over: Partial<ApiProgressReportDetail> = {}): ApiProgressReportDetail => ({
  id: 'r1', projectId: 'p', reference: 'PRG-0004', authorOrganisationRole: 'contractor', periodStart: '2026-10-01', periodEnd: '2026-10-31',
  narrative: 'Substructure complete and columns cast to Level 2.', reportedPercent: 60, workItems: [{ name: 'Substructure', percent: 100 }, { name: 'Superstructure', percent: 20 }],
  delaysConstraints: 'Rain stopped concrete works for four days.', status: 'submitted', visibility: 'contractor', verifiedPercent: null, verificationReason: null,
  decisionReason: null, decidedBy: null, decidedAt: null, submittedAt: '2026-11-02T08:00:00Z', createdBy: 'u-contractor', createdAt: '2026-11-01T08:00:00Z',
  updatedAt: '2026-11-02T08:00:00Z', version: 2, recommendations: [], actions: [], ...over,
});
const NAMES: Record<string, string> = { 'u-contractor': 'Baraka Otieno', 'u-consultant': 'Wanjiru Kamau', 'u-pm': 'Amina Hassan' };

function setup(over: Partial<ApiProgressReportDetail> = {}, viewer = 'u-pm') {
  const handlers = { onEdit: vi.fn(), onSend: vi.fn(), onRecommend: vi.fn(), onSignOff: vi.fn(), onReturn: vi.fn() };
  render(<ReportDetailView projectId="p" report={detail(over)} nameOf={(id) => NAMES[id] ?? 'Someone'} currentUserId={viewer} files={[]} {...handlers} />);
  return handlers;
}
const buttons = () => screen.queryAllByRole('button').map((button) => button.textContent);

describe('a report in full', () => {
  it('shows who wrote it, when it was sent and what it covers', () => {
    setup();
    expect(screen.getByRole('heading', { name: /1 Oct 2026 to 31 Oct 2026/ })).toBeInTheDocument();
    expect(screen.getByText(/by baraka otieno \(contractor\), sent/i)).toBeInTheDocument();
    expect(screen.getByText('PRG-0004')).toBeInTheDocument();
    expect(screen.getByText('Waiting for the PM')).toBeInTheDocument();
  });

  it('shows what was done, each work item with its figure, and the delays', () => {
    setup();
    expect(screen.getByText(/substructure complete and columns cast/i)).toBeInTheDocument();
    const items = within(screen.getByRole('region', { name: /work items/i }));
    expect(items.getByText('Substructure')).toBeInTheDocument();
    expect(items.getByText('20%')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /delays and constraints/i })).getByText(/rain stopped concrete works/i)).toBeInTheDocument();
  });

  it('keeps the reported figure and the verified one apart, and says when verification has not happened yet', () => {
    setup();
    expect(screen.getByRole('progressbar', { name: 'Reported' })).toHaveAttribute('aria-valuenow', '60');
    expect(screen.getByRole('progressbar', { name: /verified by the project manager/i })).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByText(/set when the report is signed off/i)).toBeInTheDocument();
  });

  it('shows both figures after sign-off, and why they differ', () => {
    setup({ status: 'signed_off', visibility: 'all_parties', verifiedPercent: 45, verificationReason: 'Level 3 columns are not yet cast' });
    expect(screen.getByRole('progressbar', { name: 'Reported' })).toHaveAttribute('aria-valuenow', '60');
    expect(screen.getByRole('progressbar', { name: /verified by the project manager/i })).toHaveAttribute('aria-valuenow', '45');
    expect(screen.getByText(/why the verified figure differs/i).closest('p')).toHaveTextContent('Level 3 columns are not yet cast');
    expect(screen.getByText(/different from the reported figure/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/locked/i);
  });

  it('says nothing about a difference when the figures agree', () => {
    setup({ status: 'signed_off', verifiedPercent: 60 });
    expect(screen.queryByText(/why the verified figure differs/i)).toBeNull();
    expect(screen.getByText(/same as the reported figure/i)).toBeInTheDocument();
  });
});

describe('what each person may do', () => {
  it('lets the project manager sign off or return a sent report', async () => {
    const handlers = setup({ actions: ['sign_off', 'return'] });
    expect(buttons()).toEqual(['Return to author', 'Sign off']);
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Sign off' }));
    expect(handlers.onSignOff).toHaveBeenCalledTimes(1);
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Return to author' }));
    expect(handlers.onReturn).toHaveBeenCalledTimes(1);
  });

  it('lets a consultant recommend, and nothing else', async () => {
    const handlers = setup({ actions: ['recommend'] }, 'u-consultant');
    expect(buttons()).toEqual(['Add recommendation']);
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Add recommendation' }));
    expect(handlers.onRecommend).toHaveBeenCalledTimes(1);
  });

  it('lets the author edit and send a draft, once it is complete', async () => {
    const handlers = setup({ status: 'draft', actions: ['edit', 'submit'] }, 'u-contractor');
    expect(buttons()).toEqual(['Edit report', 'Send to the PM']);
    expect(screen.getByRole('status')).toHaveTextContent(/only you can see this draft/i);
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Send to the PM' }));
    expect(handlers.onSend).toHaveBeenCalledTimes(1);
  });

  it('will not offer to send a draft that says nothing yet, and says why', () => {
    setup({ status: 'draft', narrative: '', reportedPercent: null, actions: ['edit', 'submit'] }, 'u-contractor');
    expect(screen.getByRole('button', { name: 'Send to the PM' })).toBeDisabled();
    expect(screen.getByText(/describe the work done in the period/i)).toBeInTheDocument();
  });

  it('tells the author why a returned report came back, and offers to send it again', () => {
    setup({ status: 'returned', decisionReason: 'The percentage does not match the work described', actions: ['edit', 'submit'] }, 'u-contractor');
    expect(screen.getByRole('status')).toHaveTextContent(/sent this back: The percentage does not match the work described/);
    expect(screen.getByRole('button', { name: 'Send again' })).toBeInTheDocument();
  });

  it('offers the contractor and the client nothing to do', () => {
    setup({ actions: [] }, 'u-client');
    expect(buttons()).toEqual([]);
  });

  it('offers nothing on a signed-off report to anyone', () => {
    setup({ status: 'signed_off', verifiedPercent: 60, actions: [] as ReportAction[] });
    expect(buttons()).toEqual([]);
  });
});

describe('the advice consultants gave', () => {
  const advice = [
    { id: 'a1', reportId: 'r1', userId: 'u-consultant', stance: 'query' as const, comment: 'The slab figure looks high for this period', createdAt: '2026-11-03T09:00:00Z' },
    { id: 'a2', reportId: 'r1', userId: 'u-pm', stance: 'agree' as const, comment: null, createdAt: '2026-11-03T10:00:00Z' },
  ];

  it('is shown to PLENG, with who said it and that it is advice only', () => {
    setup({ recommendations: advice });
    const section = within(screen.getByRole('region', { name: /recommendations/i }));
    expect(section.getByText('Queries')).toBeInTheDocument();
    expect(section.getByText('Wanjiru Kamau')).toBeInTheDocument();
    expect(section.getByText(/slab figure looks high/i)).toBeInTheDocument();
    expect(section.getByText('Agrees')).toBeInTheDocument();
    expect(section.getByText(/seen by pleng only/i)).toBeInTheDocument();
  });

  it('is not even a heading for the contractor or the client, who are given none', () => {
    setup({ recommendations: [], actions: [] }, 'u-client');
    expect(screen.queryByRole('region', { name: /recommendations/i })).toBeNull();
  });

  it('shows a consultant who may recommend an empty list, rather than nothing', () => {
    setup({ recommendations: [], actions: ['recommend'] }, 'u-consultant');
    expect(within(screen.getByRole('region', { name: /recommendations/i })).getByText(/no recommendations yet/i)).toBeInTheDocument();
  });
});
