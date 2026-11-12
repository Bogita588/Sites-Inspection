import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ExtensionDecisionDialog, ExtensionRequestDialog, RecommendDialog, ReturnDialog, SignOffDialog } from '@/components/progress/ProgressDialogs';
import type { ApiExtension, ApiProgressReport } from '@/types/api';

// A slow computer (a dev server running in another window, say) must never turn into a false failure.
vi.setConfig({ testTimeout: 30_000 });
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const report = { id: 'r1', reference: 'PRG-0003', reportedPercent: 60, status: 'submitted' } as ApiProgressReport;
const extension = { id: 'e1', reference: 'EOT-0001', requestedDays: 30, reason: 'Heavy rain stopped concrete works for three weeks', status: 'requested', version: 1 } as ApiExtension;
const user = () => userEvent.setup({ delay: null });

describe('SignOffDialog', () => {
  it('accepts the reported figure as it stands, and publishes by default', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<SignOffDialog report={report} onConfirm={onConfirm} onClose={onClose} />);
    expect(screen.getByText(/reported by the contractor/i)).toHaveTextContent('60%');
    await user().click(screen.getByRole('button', { name: /^sign off$/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ publish: true });
  });

  it('needs a reason when the verified figure differs, and says so as soon as it does', async () => {
    const onConfirm = vi.fn();
    render(<SignOffDialog report={report} onConfirm={onConfirm} onClose={() => {}} />);
    fill(screen.getByLabelText(/^Verified percentage/), '45');
    expect(screen.getByLabelText(/^Why it differs/)).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: /^sign off$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/why the verified figure differs/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends both the adjusted figure and the reason, and can keep the report from the client', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<SignOffDialog report={report} onConfirm={onConfirm} onClose={() => {}} />);
    fill(screen.getByLabelText(/^Verified percentage/), '45');
    fill(screen.getByLabelText(/^Why it differs/), 'Level 3 columns are not yet cast');
    await user().click(screen.getByRole('checkbox', { name: /publish to every party/i }));
    await user().click(screen.getByRole('button', { name: /^sign off$/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ verifiedPercent: 45, reason: 'Level 3 columns are not yet cast', publish: false });
  });

  it('keeps the dialog open, with everything typed, when the server refuses', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('This was changed by someone else'));
    const onClose = vi.fn();
    render(<SignOffDialog report={report} onConfirm={onConfirm} onClose={onClose} />);
    fill(screen.getByLabelText(/^Verified percentage/), '45');
    fill(screen.getByLabelText(/^Why it differs/), 'Level 3 columns are not yet cast');
    await user().click(screen.getByRole('button', { name: /^sign off$/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Verified percentage/)).toHaveValue('45');
    expect(screen.getByRole('button', { name: /^sign off$/i })).toBeEnabled();
  });

  it('refuses a figure that is not a percentage', async () => {
    render(<SignOffDialog report={report} onConfirm={vi.fn()} onClose={() => {}} />);
    fill(screen.getByLabelText(/^Verified percentage/), '140');
    await user().click(screen.getByRole('button', { name: /^sign off$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/0 to 100/);
  });
});

describe('ReturnDialog', () => {
  it('needs a reason, and sends it trimmed', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ReturnDialog report={report} onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /return report/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/what the author should correct/i);
    expect(onConfirm).not.toHaveBeenCalled();
    fill(screen.getByLabelText(/^What should be corrected/), '  Recheck the superstructure figure  ');
    await user().click(screen.getByRole('button', { name: /return report/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Recheck the superstructure figure'));
  });
});

describe('RecommendDialog', () => {
  it('agrees without a comment', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<RecommendDialog report={report} onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /add recommendation/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith('agree', ''));
  });

  it('needs to know what is being queried', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<RecommendDialog report={report} onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('radio', { name: /i have a query/i }));
    await user().click(screen.getByRole('button', { name: /add recommendation/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/what you are querying/i);
    expect(onConfirm).not.toHaveBeenCalled();
    fill(screen.getByLabelText(/^What are you querying/), 'The slab figure looks high');
    await user().click(screen.getByRole('button', { name: /add recommendation/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith('query', 'The slab figure looks high'));
  });

  it('says that it is advice only', () => {
    render(<RecommendDialog report={report} onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.getByText(/the project manager decides/i)).toBeInTheDocument();
  });
});

describe('ExtensionRequestDialog', () => {
  it('needs whole days and a real explanation before anything is sent', async () => {
    const onConfirm = vi.fn();
    render(<ExtensionRequestDialog onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /send request/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/whole number of days/i);
    fill(screen.getByLabelText(/^How many days/), '30');
    fill(screen.getByLabelText(/^What caused the delay/), 'Rain');
    await user().click(screen.getByRole('button', { name: /send request/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/explain what caused/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends the days, the reason and the evidence', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ExtensionRequestDialog onConfirm={onConfirm} onClose={() => {}} />);
    fill(screen.getByLabelText(/^How many days/), '30');
    fill(screen.getByLabelText(/^What caused the delay/), '  Heavy rain stopped concrete works for three weeks  ');
    const photo = new File(['x'], 'rain-gauge.jpg', { type: 'image/jpeg' });
    await user().upload(screen.getByTestId('evidence-files'), photo);
    await user().click(screen.getByRole('button', { name: /send request/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ days: 30, reason: 'Heavy rain stopped concrete works for three weeks', files: [photo] });
  });
});

describe('ExtensionDecisionDialog', () => {
  it('shows what was asked for, and grants all of it when no number is given', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ExtensionDecisionDialog extension={extension} onConfirm={onConfirm} onClose={() => {}} />);
    expect(screen.getByText(/30 days/)).toBeInTheDocument();
    expect(screen.getByText(/heavy rain stopped concrete works/i)).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: /^grant$/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ decision: 'grant', grantedDays: 30 }));
  });

  it('needs a reason to grant a different number of days, and says so as soon as the number differs', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ExtensionDecisionDialog extension={extension} onConfirm={onConfirm} onClose={() => {}} />);
    fill(screen.getByLabelText(/^Days to grant/), '20');
    expect(screen.getByLabelText(/^Why a different number of days/)).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: /^grant$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/different number of days/i);
    expect(onConfirm).not.toHaveBeenCalled();
    fill(screen.getByLabelText(/^Why a different number of days/), 'Only three weeks were outside the contractor\'s control');
    await user().click(screen.getByRole('button', { name: /^grant$/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ decision: 'grant', grantedDays: 20, reason: 'Only three weeks were outside the contractor\'s control' }));
  });

  it('declines only with a reason, and then offers no days', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ExtensionDecisionDialog extension={extension} onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('radio', { name: /decline/i }));
    expect(screen.queryByLabelText(/^Days to grant/)).toBeNull();
    await user().click(screen.getByRole('button', { name: /^decline$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/why the request is declined/i);
    fill(screen.getByLabelText(/^Why is it declined/), 'Late materials are not excused by the contract');
    await user().click(screen.getByRole('button', { name: /^decline$/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ decision: 'decline', reason: 'Late materials are not excused by the contract' }));
  });
});
