import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FollowUpView } from '@/components/sim/FollowUpView';
import { buildFollowUp, filterFollowUp } from '@/lib/follow-up';
import type { InstructionStatus } from '@/types/api';
import type { Observation, SiteInstruction, Suggestion } from '@/types/view';

// What a row opens into is tested with its own screens; here only that the right one opens in place.
vi.mock('@/components/sim/FollowUpDetail', () => ({
  InstructionInline: ({ instructionId }: { instructionId: string }) => <div>{`instruction in place ${instructionId}`}</div>,
  SuggestionInline: ({ suggestion }: { suggestion: { id: string } }) => <div>{`suggestion in place ${suggestion.id}`}</div>,
  ObservationInline: ({ observation, instructionReference }: { observation: { id: string }; instructionReference?: string }) => <div>{`observation in place ${observation.id}${instructionReference ? ` led to ${instructionReference}` : ''}`}</div>,
}));

const person = { userId: 'u', fullName: 'Jane Mwangi', role: 'consultant' };
const instruction = (id: string, status: InstructionStatus, over: Partial<SiteInstruction> = {}): SiteInstruction =>
  ({ id, projectId: 'p', reference: `INS-000${id}`, title: `Instruction ${id}`, body: '', status, visibility: 'all_parties', createdBy: person, siteVisitId: 'v1', siteVisitReference: 'SV-0001', issuedAt: `2026-11-0${id}T08:00:00Z`, ...over }) as SiteInstruction;
const observation = (id: string): Observation => ({ id, projectId: 'p', reference: `OBS-000${id}`, description: `Observation ${id}`, siteVisitId: 'v1', siteVisitReference: 'SV-0001', visibility: 'all_parties', recordedBy: person, recordedAt: `2026-11-0${id}T07:00:00Z`, version: 1 }) as Observation;
const suggestion = (id: string, status: Suggestion['status']): Suggestion => ({ id, projectId: 'p', reference: `SUG-000${id}`, description: `Suggestion ${id}`, siteVisitId: 'v2', siteVisitReference: 'SV-0002', status, recordedBy: person, recordedAt: `2026-11-0${id}T06:00:00Z`, version: 1 }) as Suggestion;

const build = (over: { canDecide?: boolean } = {}) =>
  buildFollowUp({
    instructions: [instruction('1', 'issued', { awaitingYou: true }), instruction('2', 'acknowledged'), instruction('3', 'completed'), instruction('4', 'issued', { observationId: '2', observationReference: 'OBS-0002' })],
    observations: [observation('1'), observation('2')],
    suggestions: [suggestion('1', 'submitted'), suggestion('2', 'accepted')],
    waitingFor: () => 'Verify and close it',
    canDecide: over.canDecide ?? false,
  });

describe('grouping what the inspections produced', () => {
  it('puts what the server says waits on the person under "you", with what to do', () => {
    const row = build().find((entry) => entry.id === '1' && entry.kind === 'instruction')!;
    expect(row).toMatchObject({ group: 'you', waiting: 'Verify and close it', action: 'Close instruction' });
  });

  it('puts open work that waits on someone else under "others", saying who', () => {
    const rows = build();
    expect(rows.find((entry) => entry.reference === 'INS-0002')).toMatchObject({ group: 'others', waiting: 'Waiting for the contractor to do the work' });
    expect(rows.find((entry) => entry.reference === 'INS-0004')).toMatchObject({ group: 'others', waiting: 'Waiting for the contractor to answer' });
  });

  it('shows a decline or a question as waiting on the writer, with what was said', () => {
    const asked = (kind: 'decline' | 'clarification_request', mine: boolean) =>
      buildFollowUp({ instructions: [instruction('1', 'issued', { awaitingYou: mine, openAsk: { kind, body: 'Cannot supply it' } })], observations: [], suggestions: [], waitingFor: () => null, canDecide: false })[0]!;
    expect(asked('decline', false)).toMatchObject({ group: 'others', waiting: 'Declined: Cannot supply it' });
    expect(asked('clarification_request', false)).toMatchObject({ group: 'others', waiting: 'Asked: Cannot supply it' });
    expect(asked('decline', true)).toMatchObject({ group: 'you', action: 'Answer the decline' });
    expect(asked('clarification_request', true)).toMatchObject({ group: 'you', action: 'Answer the question' });
  });

  it('puts an approved suggestion on the consultant it was directed to, or on the project manager, until the instruction is written', () => {
    const approved = (over: object = {}) => ({ id: 's9', projectId: 'p', reference: 'SUG-0009', description: 'Ramp', status: 'accepted', recordedBy: { userId: 'c', fullName: 'Client', role: 'client_representative' }, recordedAt: '2026-11-25T08:00:00Z', version: 1, ...over });
    const make = (suggestion: object, over: object = {}, instructions: ReturnType<typeof instruction>[] = []) =>
      buildFollowUp({ instructions, observations: [], suggestions: [suggestion as never], waitingFor: () => null, canDecide: false, me: 'arch', ...over }).find((row) => row.kind === 'suggestion')!;
    const arch = { userId: 'arch', fullName: 'Arch. Wanjiru', role: 'consultant' };
    expect(make(approved({ writer: arch }))).toMatchObject({ group: 'you', action: 'Write instruction', waiting: 'Write the instruction' });
    expect(make(approved({ writer: arch }), { me: 'other' })).toMatchObject({ group: 'others', waiting: 'Waiting for Arch. Wanjiru to write the instruction' });
    expect(make(approved(), { canDecide: true })).toMatchObject({ group: 'you', action: 'Write instruction' });
    expect(make(approved(), { me: 'other' })).toMatchObject({ group: 'others', waiting: 'Waiting for the project manager to write the instruction' });
    expect(make(approved({ writer: arch }), {}, [instruction('9', 'issued', { suggestionReference: 'SUG-0009' })])).toMatchObject({ group: 'done', instructionReference: 'INS-0009' });
  });

  it('puts finished work under "done"', () => {
    expect(build().find((entry) => entry.reference === 'INS-0003')).toMatchObject({ group: 'done', waiting: '' });
  });

  it('treats an observation as done once an instruction came from it, and open until then', () => {
    const rows = build();
    expect(rows.find((entry) => entry.reference === 'OBS-0002')).toMatchObject({ group: 'done', statusLabel: 'Became INS-0004' });
    expect(rows.find((entry) => entry.reference === 'OBS-0001')).toMatchObject({ group: 'others', waiting: 'No instruction written yet' });
  });

  it('puts an undecided suggestion on the person who decides, and on the project manager for everyone else', () => {
    expect(build({ canDecide: true }).find((entry) => entry.reference === 'SUG-0001')).toMatchObject({ group: 'you', action: 'Decide' });
    expect(build({ canDecide: false }).find((entry) => entry.reference === 'SUG-0001')).toMatchObject({ group: 'others', waiting: 'Waiting for the project manager to decide' });
    expect(build().find((entry) => entry.reference === 'SUG-0002')).toMatchObject({ group: 'others', statusLabel: 'Approved', waiting: 'Waiting for the project manager to write the instruction' });
  });

  it('narrows by inspection and by kind', () => {
    const rows = build();
    expect(filterFollowUp(rows, 'v2', 'all').map((row) => row.reference).sort()).toEqual(['SUG-0001', 'SUG-0002']);
    expect(filterFollowUp(rows, 'all', 'observation')).toHaveLength(2);
  });

  it('turns what waits on the person into the words of the button', () => {
    for (const [waiting, action] of [['Issue it', 'Issue instruction'], ['Check the work on site', 'Check the work'], ['Verify and close it', 'Close instruction'], ['Answer the contractor’s question', 'Answer the reply']] as const) {
      const rows = buildFollowUp({ instructions: [instruction('1', 'issued', { awaitingYou: true })], observations: [], suggestions: [], waitingFor: () => waiting, canDecide: false });
      expect(rows[0]).toMatchObject({ action });
    }
  });
});


describe('the Follow-up page', () => {
  const visits = [{ id: 'v1', reference: 'SV-0001', purpose: 'Slab check' }, { id: 'v2', reference: 'SV-0002', purpose: 'Client walk' }];

  it('shows the three groups with their counts, each card with its one action, and what is done folded away', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FollowUpView projectId="p" rows={build()} visits={visits} />);
    expect(within(screen.getByRole('region', { name: 'Waiting on you' })).getByRole('button', { name: 'Close instruction INS-0001' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Waiting on others' })).getByText('INS-0002')).toBeInTheDocument();
    const done = screen.getByRole('region', { name: 'Done' });
    expect(within(done).queryByText('INS-0003')).toBeNull();
    await user.click(within(done).getByRole('button', { name: /Show the 2 completed items/ }));
    expect(within(screen.getByRole('region', { name: 'Done' })).getByText('INS-0003')).toBeInTheDocument();
  });

  it('narrows with the pills, the type, one inspection and a search', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FollowUpView projectId="p" rows={build()} visits={visits} />);
    await user.click(screen.getByRole('button', { name: /^Waiting on me \(/ }));
    expect(screen.queryByRole('region', { name: 'Waiting on others' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^All \(/ }));
    await user.click(screen.getByRole('button', { name: /^Suggestions \(/ }));
    expect(screen.queryByText('INS-0001')).toBeNull();
    expect(screen.getByText('SUG-0001')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Suggestions \(/ }));
    await user.selectOptions(screen.getByLabelText('Show'), 'v2');
    expect(screen.queryByText('INS-0001')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Show'), 'all');
    await user.type(screen.getByLabelText('Search'), 'INS-0002');
    expect(screen.getByText('INS-0002')).toBeInTheDocument();
    expect(screen.queryByText('INS-0001')).toBeNull();
  });

  it('says so when nothing was written yet', () => {
    render(<FollowUpView projectId="p" rows={[]} visits={[]} />);
    expect(screen.getByText('Nothing to follow up yet')).toBeInTheDocument();
  });
});

describe('a Follow-up row opened in place', () => {
  const visits = [{ id: 'v1', reference: 'SV-0001', purpose: 'Slab check' }];

  it('opens an instruction, a suggestion and an observation where they stand, and closes them again', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FollowUpView projectId="p" rows={build({ canDecide: true })} visits={visits} />);
    const open = screen.getByRole('button', { name: 'Close instruction INS-0001' });
    await user.click(open);
    expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('instruction in place 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Decide SUG-0001' }));
    expect(screen.getByText('suggestion in place 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open OBS-0001' }));
    expect(screen.getByText('observation in place 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hide OBS-0001' }));
    expect(screen.queryByText('observation in place 1')).toBeNull();
  });

  it('opens the entry a link points to at once, even one that is done', () => {
    render(<FollowUpView projectId="p" rows={build()} visits={visits} initialOpen="3" />);
    expect(screen.getByText('instruction in place 3')).toBeInTheDocument();
  });

  it('tells an observation which instruction it led to', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FollowUpView projectId="p" rows={build()} visits={visits} />);
    await user.click(screen.getByRole('button', { name: /Show the 2 completed items/ }));
    await user.click(screen.getByRole('button', { name: 'Open OBS-0002' }));
    expect(screen.getByText('observation in place 2 led to INS-0004')).toBeInTheDocument();
  });
});
