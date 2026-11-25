import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { InstructionReplies } from '@/components/inspection/InstructionReplies';
import type { ApiReply } from '@/types/api';

const add = vi.fn();
const decide = vi.fn();
let data: ApiReply[] = [];
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.mock('@/lib/queries', () => ({
  useReplies: () => ({ data, isPending: false }),
  useReplyActions: () => ({ add: { mutateAsync: add, isPending: false }, decide: { mutateAsync: decide, isPending: false } }),
}));
vi.setConfig({ testTimeout: 30_000 });
const user = () => userEvent.setup({ delay: null });

const reply = (over: Partial<ApiReply> = {}): ApiReply => ({
  id: 'r1', type: 'cost_change', body: 'Extra steel is needed', amount: '120000.00', newDueDate: null, status: 'pending', authorName: 'Peter Otieno', createdAt: '2026-11-20T08:00:00Z',
  reviewers: [
    { userId: 'qs', fullName: 'Quincy QS', required: true, decision: null, note: null, decidedAt: null },
    { userId: 'pm', fullName: 'Amina PM', required: false, decision: 'accepted', note: 'Fine by me', decidedAt: '2026-11-21T08:00:00Z' },
  ],
  canDecide: false,
  ...over,
});
beforeEach(() => {
  add.mockReset().mockResolvedValue({ id: 'new' });
  decide.mockReset().mockResolvedValue({ status: 'accepted' });
  data = [];
});
const show = (canReply: boolean, status = 'acknowledged') => render(<InstructionReplies projectId="p" instructionId="i1" status={status} canReply={canReply} />);

describe('the replies on an instruction', () => {
  it('shows nothing to someone who cannot reply when there are none', () => {
    const { container } = show(false);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the reply, who it is directed to, who must agree, and where it stands', () => {
    data = [reply()];
    show(false);
    const card = screen.getByRole('listitem', { name: 'Cost will change' });
    expect(within(card).getByText('Waiting for an answer')).toBeInTheDocument();
    expect(within(card).getByText(/Amount: 120,000.00/)).toBeInTheDocument();
    expect(within(card).getByText(/must agree/)).toBeInTheDocument();
    expect(within(card).getByText(/has not answered yet/)).toBeInTheDocument();
    expect(within(card).getByText(/accepted: Fine by me/)).toBeInTheDocument();
    expect(within(card).queryByRole('button')).toBeNull();
  });

  it('lets a reviewer accept with no words, and needs a reason to decline or to ask for more', async () => {
    data = [reply({ canDecide: true })];
    show(false);
    await user().click(screen.getByRole('button', { name: 'Decline' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/say why/i);
    expect(decide).not.toHaveBeenCalled();
    await user().click(screen.getByRole('button', { name: 'Accept' }));
    expect(decide).toHaveBeenCalledWith({ instructionId: 'i1', replyId: 'r1', decision: 'accepted' });
    await user().type(screen.getByLabelText('Your answer'), 'Send the quotation');
    await user().click(screen.getByRole('button', { name: 'Need more information' }));
    expect(decide).toHaveBeenLastCalledWith({ instructionId: 'i1', replyId: 'r1', decision: 'needs_info', note: 'Send the quotation' });
  });

  it('lets the contractor reply once the instruction is acknowledged, in the order: what it is about, the figure, why', async () => {
    show(true);
    const form = screen.getByRole('form', { name: 'Reply to PLENG' });
    await user().selectOptions(within(form).getByLabelText(/1\. What is it about/), 'cost_change');
    await user().type(within(form).getByLabelText(/2\. By how much/), '45000');
    await user().type(within(form).getByLabelText(/3\. Why/), 'Extra steel is needed');
    await user().click(within(form).getByRole('button', { name: 'Send reply' }));
    expect(add).toHaveBeenCalledWith({ instructionId: 'i1', type: 'cost_change', body: 'Extra steel is needed', amount: 45000 });
  });

  it('asks for the date when more time is needed, and for words always', async () => {
    show(true);
    const form = screen.getByRole('form', { name: 'Reply to PLENG' });
    await user().click(within(form).getByRole('button', { name: 'Send reply' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(/say what you want to tell plenG/i);
    await user().selectOptions(within(form).getByLabelText(/1\. What is it about/), 'time_change');
    await user().type(within(form).getByLabelText(/3\. Why/), 'Rain delays the pour');
    await user().click(within(form).getByRole('button', { name: 'Send reply' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(/give the date/i);
    expect(add).not.toHaveBeenCalled();
  });

  it('offers a reply as soon as the instruction is issued, but not on a draft or once it is closed', () => {
    show(true, 'draft');
    expect(screen.queryByRole('form', { name: 'Reply to PLENG' })).toBeNull();
    show(true, 'completed');
    expect(screen.queryByRole('form', { name: 'Reply to PLENG' })).toBeNull();
  });
});
