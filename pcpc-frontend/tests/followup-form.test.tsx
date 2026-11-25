import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FollowUpForm } from '@/components/sim/FollowUpForm';
import type { ApiFollowup } from '@/types/api';

const saveLine = vi.fn();
let data: ApiFollowup | undefined;
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.mock('@/lib/queries', () => ({
  useFollowup: () => ({ data, isPending: !data, isError: false }),
  useSaveFollowup: () => ({ mutateAsync: saveLine, isPending: false }),
}));
vi.mock('@/components/inspection/InstructionEvidence', () => ({ InstructionEvidence: ({ instructionId }: { instructionId: string }) => <div data-testid={`evidence-${instructionId}`} /> }));
vi.setConfig({ testTimeout: 30_000 });
const user = () => userEvent.setup({ delay: null });

const row = (n: number, line: ApiFollowup['rows'][number]['line'] = null): ApiFollowup['rows'][number] => ({
  instruction: { id: `i${n}`, reference: `INS-000${n}`, title: `Instruction ${n}`, status: 'acknowledged', dueDate: '2027-01-01' },
  line,
});
const form = (over: Partial<ApiFollowup> = {}): ApiFollowup => ({ visitStatus: 'open', canFill: true, fillerRole: 'clerk_of_works', rows: [row(1), row(2)], ...over });

beforeEach(() => {
  saveLine.mockReset().mockResolvedValue({ verified: false });
});

describe('the follow-up on earlier instructions', () => {
  it('shows nothing when there is nothing from earlier visits', () => {
    data = form({ rows: [] });
    const { container } = render(<FollowUpForm projectId="p" visitId="v" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks in the order the work is done: how it stands, what was seen, photographs, then save', () => {
    data = form();
    render(<FollowUpForm projectId="p" visitId="v" />);
    const first = screen.getByRole('listitem', { name: 'INS-0001' });
    expect(within(first).getByText(/1\. How does the work stand/)).toBeInTheDocument();
    expect(within(first).getByText(/2\. What did you see/)).toBeInTheDocument();
    expect(within(first).getByText(/3\. Photographs/)).toBeInTheDocument();
    expect(within(first).getByRole('button', { name: /4\. Save/ })).toBeInTheDocument();
    expect(screen.getByText('0 of 2 done')).toBeInTheDocument();
  });

  it('needs a status and words before it saves anything', async () => {
    data = form();
    render(<FollowUpForm projectId="p" visitId="v" />);
    const first = screen.getByRole('listitem', { name: 'INS-0001' });
    await user().click(within(first).getByRole('button', { name: /4\. Save/ }));
    expect(await within(first).findByRole('alert')).toHaveTextContent(/choose how the work stands/i);
    await user().click(within(first).getByRole('radio', { name: 'Partly done' }));
    await user().click(within(first).getByRole('button', { name: /4\. Save/ }));
    expect(await within(first).findByRole('alert')).toHaveTextContent(/say what you saw/i);
    expect(saveLine).not.toHaveBeenCalled();
  });

  it('saves exactly what was chosen and written, for that instruction', async () => {
    data = form();
    render(<FollowUpForm projectId="p" visitId="v" />);
    const second = screen.getByRole('listitem', { name: 'INS-0002' });
    await user().click(within(second).getByRole('radio', { name: 'Blocked' }));
    await user().type(within(second).getByLabelText(/what did you see/i), '  Waiting for the steel delivery ');
    await user().click(within(second).getByRole('button', { name: /4\. Save/ }));
    expect(saveLine).toHaveBeenCalledWith({ visitId: 'v', instructionId: 'i2', status: 'blocked', note: 'Waiting for the steel delivery' });
  });

  it('opens the photographs of that instruction when asked, and says they are needed to verify "done"', async () => {
    data = form();
    render(<FollowUpForm projectId="p" visitId="v" />);
    const first = screen.getByRole('listitem', { name: 'INS-0001' });
    expect(within(first).queryByTestId('evidence-i1')).toBeNull();
    await user().click(within(first).getByRole('radio', { name: 'Done' }));
    expect(within(first).getByText(/needed to verify/i)).toBeInTheDocument();
    await user().click(within(first).getByRole('button', { name: /add or see photographs/i }));
    expect(within(first).getByTestId('evidence-i1')).toBeInTheDocument();
  });

  it('is read-only for people who do not fill it, and says who has to', () => {
    data = form({ canFill: false, fillerRole: null, rows: [row(1, { status: 'partly', note: 'Rails fixed', filledByName: 'Cy Cow', reportedByContractor: false, updatedAt: '2026-11-20T08:00:00Z' }), row(2)] });
    render(<FollowUpForm projectId="p" visitId="v" />);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText(/the clerk of works fills this in/i)).toBeInTheDocument();
    expect(screen.getByText(/Rails fixed/)).toBeInTheDocument();
    expect(screen.getByText('Not yet looked at.')).toBeInTheDocument();
  });

  it('tells a contractor representative filling it that it is only reported, until PLENG confirms it', () => {
    data = form({ fillerRole: 'contractor' });
    render(<FollowUpForm projectId="p" visitId="v" />);
    expect(screen.getByText(/no clerk of works/i)).toBeInTheDocument();
  });

  it('is the report once the inspection is closed: no controls, and a title that says so', () => {
    data = form({ visitStatus: 'closed', canFill: false, fillerRole: null, rows: [row(1, { status: 'done', note: 'Verified', filledByName: 'Cy Cow', reportedByContractor: true, updatedAt: '2026-11-20T08:00:00Z' })] });
    render(<FollowUpForm projectId="p" visitId="v" />);
    expect(screen.getByRole('heading', { name: 'Report on earlier instructions' })).toBeInTheDocument();
    expect(screen.getByText(/reported by the contractor/i)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
