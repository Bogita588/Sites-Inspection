import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ContractorAnswer } from '@/components/inspection/ContractorAnswer';

function show(status: string, ask: { kind: 'clarification_request' | 'decline'; body: string } | null = null) {
  const onAcknowledge = vi.fn().mockResolvedValue(true);
  const onSend = vi.fn().mockResolvedValue(true);
  render(<ContractorAnswer status={status} ask={ask} busy={false} onAcknowledge={onAcknowledge} onSend={onSend} />);
  return { onAcknowledge, onSend, user: userEvent.setup({ delay: null }) };
}

describe('the contractor answers an issued instruction in place', () => {
  it('offers Acknowledge, Ask for more information and Decline, and no Work complete yet', async () => {
    const { onAcknowledge, user } = show('issued');
    expect(screen.getByRole('button', { name: 'Ask for more information' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Work complete' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Acknowledge' }));
    expect(onAcknowledge).toHaveBeenCalledOnce();
  });

  it('sends a decline only with a reason', async () => {
    const { onSend, user } = show('issued');
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await user.click(screen.getByRole('button', { name: 'Send the decline' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Say why you decline.');
    expect(onSend).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/why you decline/i), 'The lintel cannot be supplied');
    await user.click(screen.getByRole('button', { name: 'Send the decline' }));
    expect(onSend).toHaveBeenCalledWith('decline', 'The lintel cannot be supplied');
  });

  it('sends a question', async () => {
    const { onSend, user } = show('issued');
    await user.click(screen.getByRole('button', { name: 'Ask for more information' }));
    await user.type(screen.getByLabelText(/your question/i), 'Which gridline is this?');
    await user.click(screen.getByRole('button', { name: 'Send the question' }));
    expect(onSend).toHaveBeenCalledWith('ask', 'Which gridline is this?');
  });

  it('offers Work complete after acknowledging, and needs the note', async () => {
    const { onSend, user } = show('acknowledged');
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Work complete' }));
    await user.click(screen.getByRole('button', { name: 'Send: work complete' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Say what was done.');
    await user.type(screen.getByLabelText(/what was done/i), 'Lintel replaced and made good');
    await user.click(screen.getByRole('button', { name: 'Send: work complete' }));
    expect(onSend).toHaveBeenCalledWith('done', 'Lintel replaced and made good');
  });

  it('shows the decline and waits on PLENG instead of the buttons', () => {
    show('issued', { kind: 'decline', body: 'Cannot supply it' });
    expect(screen.getByText('You declined')).toBeInTheDocument();
    expect(screen.getByText(/Cannot supply it/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
  });

  it('shows nothing once the work is submitted', () => {
    const { } = show('submitted_for_verification');
    expect(screen.queryByRole('region', { name: 'Your answer' })).not.toBeInTheDocument();
  });
});
