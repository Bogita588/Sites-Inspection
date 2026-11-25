import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FollowUpView } from '@/components/sim/FollowUpView';
import { buildFollowUp, filterFollowUp, followUpHref } from '@/lib/follow-up';
import type { InstructionStatus } from '@/types/api';
import type { Observation, SiteInstruction, Suggestion } from '@/types/view';

const replies = vi.hoisted(() => ({ data: [] as unknown[] }));
vi.mock('@/lib/queries', () => ({
  useReplies: () => ({ data: replies.data, isPending: false }),
  useReplyActions: () => ({ decide: { mutateAsync: vi.fn(), isPending: false }, add: { mutateAsync: vi.fn(), isPending: false } }),
}));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<void>) => work() }));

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
    waitingFor: () => 'Acknowledge it',
    canDecide: over.canDecide ?? false,
  });

describe('grouping what the inspections produced', () => {
  it('puts what the server says waits on the person under "you", with what to do', () => {
    const row = build().find((entry) => entry.id === '1' && entry.kind === 'instruction')!;
    expect(row).toMatchObject({ group: 'you', waiting: 'Acknowledge it', action: 'Acknowledge it' });
  });

  it('puts open work that waits on someone else under "others", saying who', () => {
    const rows = build();
    expect(rows.find((entry) => entry.reference === 'INS-0002')).toMatchObject({ group: 'others', waiting: 'Waiting for the clerk of works to check the work' });
    expect(rows.find((entry) => entry.reference === 'INS-0004')).toMatchObject({ group: 'others', waiting: 'Waiting for the clerk of works to check the work' });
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
    expect(build().find((entry) => entry.reference === 'SUG-0002')).toMatchObject({ group: 'done', statusLabel: 'Approved' });
  });

  it('narrows by inspection and by kind, and links each entry to the screen that shows it', () => {
    const rows = build();
    expect(filterFollowUp(rows, 'v2', 'all').map((row) => row.reference).sort()).toEqual(['SUG-0001', 'SUG-0002']);
    expect(filterFollowUp(rows, 'all', 'observation')).toHaveLength(2);
    expect(followUpHref(rows.find((row) => row.reference === 'INS-0001')!)).toBe('/sim/instructions?open=1');
    expect(followUpHref(rows.find((row) => row.reference === 'SUG-0001')!)).toBe('/sim/suggestions?open=1');
    expect(followUpHref(rows.find((row) => row.reference === 'OBS-0001')!)).toBe('/sim/v1');
  });
});

describe('the Follow-up page', () => {
  const visits = [{ id: 'v1', reference: 'SV-0001', purpose: 'Slab check' }, { id: 'v2', reference: 'SV-0002', purpose: 'Client walk' }];

  it('shows the three groups with their counts, and the action on each row', () => {
    render(<FollowUpView projectId="p" rows={build()} visits={visits} />);
    expect(within(screen.getByRole('region', { name: 'Waiting on you' })).getByRole('link', { name: 'Acknowledge it' })).toHaveAttribute('href', '/projects/p/sim/instructions?open=1');
    expect(within(screen.getByRole('region', { name: 'Waiting on others' })).getByText('INS-0002')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Done' })).getByText('INS-0003')).toBeInTheDocument();
  });

  it('filters by kind, and by one inspection', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FollowUpView projectId="p" rows={build()} visits={visits} />);
    await user.click(screen.getByRole('button', { name: 'Suggestions (2)' }));
    expect(screen.queryByText('INS-0001')).toBeNull();
    expect(screen.getByText('SUG-0001')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /All \(/ }));
    await user.selectOptions(screen.getByLabelText('Show'), 'v2');
    expect(screen.queryByText('INS-0001')).toBeNull();
    expect(screen.getByText('SUG-0002')).toBeInTheDocument();
  });

  it('says so when nothing was written yet', () => {
    render(<FollowUpView projectId="p" rows={[]} visits={[]} />);
    expect(screen.getByText('Nothing to follow up yet')).toBeInTheDocument();
  });
});

describe('a Follow-up row opened in place', () => {
  const visits = [{ id: 'v1', reference: 'SV-0001', purpose: 'Slab check' }];

  it('shows the contractor reply and who must answer it, without leaving the list', async () => {
    replies.data = [
      {
        id: 'r1', type: 'cost_change', amount: '184000', newDueDate: null, body: 'Hail damage to the north slope', status: 'pending', authorName: 'Mwangi Builders', createdAt: '2026-11-24T16:20:00Z', canDecide: true,
        reviewers: [
          { userId: 'u1', fullName: 'Samuel Mwenda', required: true, decision: null, note: null },
          { userId: 'u2', fullName: 'Eng. Otieno', required: false, decision: 'accepted', note: 'looks fair' },
        ],
      },
    ];
    const user = userEvent.setup({ delay: null });
    render(<FollowUpView projectId="p" rows={build()} visits={visits} canReply={false} />);
    expect(screen.queryByText('Hail damage to the north slope')).toBeNull();
    const toggle = screen.getAllByRole('button', { name: /show replies of INS-/i })[0]!;
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Hail damage to the north slope')).toBeInTheDocument();
    expect(screen.getByText(/Samuel Mwenda/)).toBeInTheDocument();
    expect(screen.getByText(/\(must agree\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument();
    await user.click(toggle);
    expect(screen.queryByText('Hail damage to the north slope')).toBeNull();
  });

  it('offers no replies button on an observation or a suggestion', () => {
    render(<FollowUpView projectId="p" rows={build().filter((row) => row.kind !== 'instruction')} visits={visits} />);
    expect(screen.queryByRole('button', { name: /replies of/i })).toBeNull();
  });
});
