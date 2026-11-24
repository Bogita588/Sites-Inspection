import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { WithdrawInstruction } from '@/components/inspection/WithdrawInstruction';

vi.setConfig({ testTimeout: 30_000 });

describe('withdrawing an instruction', () => {
  it('needs a reason of a few words, then sends it and closes', async () => {
    const onWithdraw = vi.fn().mockResolvedValue(true);
    const user = userEvent.setup({ delay: null });
    render(<WithdrawInstruction reference="INS-0007" onWithdraw={onWithdraw} />);
    await user.click(screen.getByRole('button', { name: 'Withdraw instruction' }));
    const submit = screen.getAllByRole('button', { name: 'Withdraw instruction' }).at(-1)!;
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText(/^Why is it being withdrawn/), 'Scope changed');
    await user.click(submit);
    await waitFor(() => expect(onWithdraw).toHaveBeenCalledWith('Scope changed'));
    await waitFor(() => expect(screen.queryByLabelText(/^Why is it being withdrawn/)).not.toBeInTheDocument());
  });

  it('stays open when the server refuses', async () => {
    const onWithdraw = vi.fn().mockResolvedValue(false);
    const user = userEvent.setup({ delay: null });
    render(<WithdrawInstruction reference="INS-0007" onWithdraw={onWithdraw} />);
    await user.click(screen.getByRole('button', { name: 'Withdraw instruction' }));
    await user.type(screen.getByLabelText(/^Why is it being withdrawn/), 'Scope changed');
    await user.click(screen.getAllByRole('button', { name: 'Withdraw instruction' }).at(-1)!);
    await waitFor(() => expect(onWithdraw).toHaveBeenCalled());
    expect(screen.getByLabelText(/^Why is it being withdrawn/)).toBeInTheDocument();
  });
});
