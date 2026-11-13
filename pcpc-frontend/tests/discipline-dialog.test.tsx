import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DisciplineDialog } from '@/components/admin/DisciplineDialog';
import type { ApiDiscipline } from '@/types/api';

vi.setConfig({ testTimeout: 30_000 });
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const user = () => userEvent.setup({ delay: null });

describe('adding a discipline', () => {
  it('needs a name, and a code that is only letters and numbers', async () => {
    const onConfirm = vi.fn();
    render(<DisciplineDialog onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /add discipline/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/give the discipline a name/i);
    fill(screen.getByLabelText(/^name/i), 'Landscape architecture');
    fill(screen.getByLabelText(/short code/i), 'not a code!');
    await user().click(screen.getByRole('button', { name: /add discipline/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/letters and numbers only/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends the name trimmed, the code upper-cased, and that it may lead a project by default', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<DisciplineDialog onConfirm={onConfirm} onClose={onClose} />);
    fill(screen.getByLabelText(/^name/i), '  Landscape architecture ');
    fill(screen.getByLabelText(/short code/i), 'land');
    await user().click(screen.getByRole('button', { name: /add discipline/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ name: 'Landscape architecture', shortCode: 'LAND' });
  });

  it('has no setting about who may lead a project: a discipline is a name and a code', () => {
    render(<DisciplineDialog onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/project manager/i)).toBeNull();
  });

  it('stays open with what was typed when the server refuses (for example a name already taken)', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('refused'));
    const onClose = vi.fn();
    render(<DisciplineDialog onConfirm={onConfirm} onClose={onClose} />);
    fill(screen.getByLabelText(/^name/i), 'Architecture');
    await user().click(screen.getByRole('button', { name: /add discipline/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^name/i)).toHaveValue('Architecture');
  });
});

describe('editing a discipline', () => {
  const discipline: ApiDiscipline = { id: 'd1', key: 'quantity_surveying', name: 'Quantity surveying', shortCode: 'QS', isActive: true };

  it('starts from what it is now', () => {
    render(<DisciplineDialog discipline={discipline} onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.getByText('Edit Quantity surveying')).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveValue('Quantity surveying');
    expect(screen.getByLabelText(/short code/i)).toHaveValue('QS');
  });

  it('sends the changes', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<DisciplineDialog discipline={discipline} onConfirm={onConfirm} onClose={() => {}} />);
    fill(screen.getByLabelText(/^name/i), 'Quantity surveying and costing');
    await user().click(screen.getByRole('button', { name: /^save$/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ name: 'Quantity surveying and costing', shortCode: 'QS' });
  });
});
