import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ReportFormDialog } from '@/components/progress/ReportFormDialog';
import { defaultPeriod, type ReportForm } from '@/lib/progress';
import type { ApiProgressReport } from '@/types/api';

// A slow computer (a dev server running in another window, say) must never turn into a false failure.
vi.setConfig({ testTimeout: 30_000 });
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const user = () => userEvent.setup({ delay: null });
const saved = (onSave: ReturnType<typeof vi.fn>) => onSave.mock.calls[0] as [ReportForm, { send: boolean }];

const report = { id: 'r1', reference: 'PRG-0005', periodStart: '2026-10-01', periodEnd: '2026-10-31', narrative: 'Columns cast to Level 2 and formwork prepared.', reportedPercent: 35, workItems: [], delaysConstraints: null, status: 'returned', decisionReason: 'The percentage does not match the work described', version: 3 } as unknown as ApiProgressReport;

describe('the report form', () => {
  it('starts on the current month, which is the usual reporting period', () => {
    render(<ReportFormDialog onSave={vi.fn()} onClose={() => {}} />);
    const month = defaultPeriod();
    expect(screen.getByLabelText(/^Period from/)).toHaveValue(month.start);
    expect(screen.getByLabelText(/^Period to/)).toHaveValue(month.end);
  });

  it('saves a draft with only the period filled in', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<ReportFormDialog onSave={onSave} onClose={onClose} />);
    await user().click(screen.getByRole('button', { name: /^save draft$/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saved(onSave)[1]).toEqual({ send: false });
  });

  it('will not send a report that says nothing, and explains what is missing', async () => {
    const onSave = vi.fn();
    render(<ReportFormDialog onSave={onSave} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /save and send to the pm/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/describe the work done/i);
    fill(screen.getByLabelText(/^What was done/), 'Substructure complete and columns cast to Level 2.');
    await user().click(screen.getByRole('button', { name: /save and send to the pm/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/how far along/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('sends a complete report, and says that it is to be sent', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ReportFormDialog onSave={onSave} onClose={() => {}} />);
    fill(screen.getByLabelText(/^What was done/), 'Substructure complete and columns cast to Level 2.');
    fill(screen.getByLabelText(/^Overall percentage complete/), '35');
    await user().click(screen.getByRole('button', { name: /save and send to the pm/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    const [form, options] = saved(onSave);
    expect(options).toEqual({ send: true });
    expect(form).toMatchObject({ percent: '35', narrative: 'Substructure complete and columns cast to Level 2.' });
  });

  it('refuses an impossible percentage, even for a draft', async () => {
    const onSave = vi.fn();
    render(<ReportFormDialog onSave={onSave} onClose={() => {}} />);
    fill(screen.getByLabelText(/^Overall percentage complete/), '120');
    await user().click(screen.getByRole('button', { name: /^save draft$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/0 to 100/);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('lets work items be added and taken off again, and sends the ones that were filled in', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ReportFormDialog onSave={onSave} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /add a work item/i }));
    await user().click(screen.getByRole('button', { name: /add a work item/i }));
    fill(screen.getByLabelText('Work item 1 name'), 'Substructure');
    fill(screen.getByLabelText('Work item 1 percentage'), '100');
    await user().click(screen.getByRole('button', { name: /remove work item 2/i }));
    expect(screen.queryByLabelText('Work item 2 name')).toBeNull();
    await user().click(screen.getByRole('button', { name: /^save draft$/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(saved(onSave)[0].workItems).toEqual([{ name: 'Substructure', percent: '100' }]);
  });

  it('keeps the form open, with everything typed, when saving fails', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('The server refused it'));
    const onClose = vi.fn();
    render(<ReportFormDialog onSave={onSave} onClose={onClose} />);
    fill(screen.getByLabelText(/^What was done/), 'Substructure complete and columns cast to Level 2.');
    await user().click(screen.getByRole('button', { name: /^save draft$/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^What was done/)).toHaveValue('Substructure complete and columns cast to Level 2.');
    expect(screen.getByRole('button', { name: /^save draft$/i })).toBeEnabled();
  });

  it('can carry files to attach', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ReportFormDialog onSave={onSave} onClose={() => {}} />);
    const photo = new File(['x'], 'slab.jpg', { type: 'image/jpeg' });
    await user().upload(screen.getByTestId('evidence-files'), photo);
    expect(screen.getByText('slab.jpg')).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: /^save draft$/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(saved(onSave)[0].files).toEqual([photo]);
  });
});

describe('correcting a report', () => {
  it('starts from what was written, and shows why it was returned', () => {
    render(<ReportFormDialog report={report} onSave={vi.fn()} onClose={() => {}} />);
    expect(screen.getByText(/edit PRG-0005/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^What was done/)).toHaveValue('Columns cast to Level 2 and formwork prepared.');
    expect(screen.getByLabelText(/^Overall percentage complete/)).toHaveValue('35');
    expect(screen.getByText(/the percentage does not match the work described/i)).toBeInTheDocument();
  });

  it('offers to send it again, rather than to send it for the first time', () => {
    render(<ReportFormDialog report={report} onSave={vi.fn()} onClose={() => {}} />);
    expect(screen.getByRole('button', { name: /save and send again/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save and send to the pm/i })).toBeNull();
  });

  it('does not show a return reason for an ordinary draft', () => {
    render(<ReportFormDialog report={{ ...report, status: 'draft', decisionReason: null }} onSave={vi.fn()} onClose={() => {}} />);
    expect(screen.queryByText(/returned by the project manager/i)).toBeNull();
    expect(screen.getByRole('button', { name: /save and send to the pm/i })).toBeInTheDocument();
  });
});
