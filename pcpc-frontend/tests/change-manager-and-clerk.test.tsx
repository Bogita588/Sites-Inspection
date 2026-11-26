import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ChangeManagerDialog } from '@/components/admin/ChangeManagerDialog';
import type { ProjectMember } from '@/types/api';

vi.mock('@/lib/queries', () => ({
  useUsers: () => ({
    isPending: false,
    data: [
      { id: 'u-pleng', fullName: 'Njeri PLENG', organisationId: 'o-pleng', organisationName: 'PLENG', status: 'active' },
      { id: 'u-client', fullName: 'Client Person', organisationId: 'o-client', organisationName: 'Client Ltd', status: 'active' },
    ],
  }),
  useDisciplines: () => ({ data: [] }),
}));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.setConfig({ testTimeout: 30_000 });
const user = () => userEvent.setup({ delay: null });

const member = (userId: string, fullName: string, role: string, status: 'active' | 'ended' = 'active'): ProjectMember =>
  ({ id: `m-${userId}`, userId, fullName, email: `${userId}@x.test`, role, organisationName: 'PLENG', organisationRole: 'consultant', status }) as ProjectMember;

describe('changing the project manager', () => {
  const team = [member('u-pm', 'Amina Hassan', 'project_manager'), member('u-c1', 'Wanjiru Kamau', 'consultant'), member('u-c2', 'Otieno Odhiambo', 'consultant'), member('u-gone', 'Left Already', 'consultant', 'ended'), member('u-b', 'Builder Rep', 'contractor_representative')];

  it('says who is in charge now and that they stay on as a consultant, and offers only the consultants on the project', () => {
    render(<ChangeManagerDialog members={team} onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.getByText('Amina Hassan')).toBeInTheDocument();
    expect(screen.getByText(/stay on the project as a consultant/i)).toBeInTheDocument();
    const options = within(screen.getByLabelText(/who takes over/i)).getAllByRole('option').map((option) => option.textContent);
    expect(options.join('|')).toMatch(/Wanjiru Kamau/);
    expect(options.join('|')).toMatch(/Otieno Odhiambo/);
    expect(options.join('|')).not.toMatch(/Left Already|Builder Rep|Amina Hassan/);
  });

  it('needs someone chosen and a reason', async () => {
    const onConfirm = vi.fn();
    render(<ChangeManagerDialog members={team} onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /change the project manager/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/choose who takes over/i);
    await user().selectOptions(screen.getByLabelText(/who takes over/i), 'u-c1');
    await user().click(screen.getByRole('button', { name: /change the project manager/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/say why/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends who takes over and why, and stays open when the server refuses', async () => {
    const onConfirm = vi.fn().mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    render(<ChangeManagerDialog members={team} onConfirm={onConfirm} onClose={onClose} />);
    await user().selectOptions(screen.getByLabelText(/who takes over/i), 'u-c1');
    fireEvent.change(screen.getByLabelText(/^why/i), { target: { value: 'On leave until March' } });
    await user().click(screen.getByRole('button', { name: /change the project manager/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith('u-c1', 'On leave until March');
  });

  it('keeps the dialog open with what was typed when the change is refused', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('refused'));
    const onClose = vi.fn();
    render(<ChangeManagerDialog members={team} onConfirm={onConfirm} onClose={onClose} />);
    await user().selectOptions(screen.getByLabelText(/who takes over/i), 'u-c2');
    fireEvent.change(screen.getByLabelText(/^why/i), { target: { value: 'Has left the company' } });
    await user().click(screen.getByRole('button', { name: /change the project manager/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^why/i)).toHaveValue('Has left the company');
  });
});
