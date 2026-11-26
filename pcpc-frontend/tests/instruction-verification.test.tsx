import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { InstructionsView } from '@/components/inspection/InstructionsView';
import { buildPersona } from '@/lib/persona';
import type { InstructionStatus, Membership, ProjectDetail, Session } from '@/types/api';
import type { SiteInstruction } from '@/types/view';

const toastError = vi.fn();
vi.mock('@/lib/toast', () => ({ useToast: () => ({ error: toastError, success: vi.fn(), info: vi.fn() }) }));
// The evidence section fetches files; here it only needs to say whether the person may attach.
vi.mock('@/components/inspection/InstructionEvidence', () => ({
  InstructionEvidence: ({ canAttach }: { canAttach: boolean }) => <div data-testid="evidence" data-can-attach={String(canAttach)} />,
}));
// The replies fetch their own data and have tests of their own.
vi.mock('@/components/inspection/InstructionReplies', () => ({ InstructionReplies: () => <div data-testid="replies" /> }));
// The email panels fetch their own data and have tests of their own.
vi.mock('@/components/inspection/InstructionEmailPanel', () => ({
  InstructionEmailPanel: () => <div data-testid="email-panel" />,
  EmailContractorDialog: () => null,
}));
vi.setConfig({ testTimeout: 30_000 });

const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const project = { id: 'p', reference: 'PRJ-1', name: 'Office block', organisations: [{ id: 'po-c', organisationId: 'o-c', organisationName: 'BuildCo', projectRole: 'contractor' }] } as unknown as ProjectDetail;

const session = (permissions: string[]): Session => ({
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A Person' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p', role: 'x', organisationRole: 'consultant', permissions } as Membership] },
});

const instruction = (status: InstructionStatus, over: Partial<SiteInstruction> = {}): SiteInstruction =>
  ({
    id: 'i1', projectId: 'p', reference: 'INS-0001', title: 'Repair column C4', body: 'Break out and repair the honeycombed concrete', status,
    dueDate: '2026-12-01', visibility: 'all_parties', instructionType: 'defect_rectification', affectsBoq: false,
    createdBy: { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' }, createdAt: '2026-11-01T08:00:00Z', version: 1, ...over,
  }) as SiteInstruction;

function setup(permissions: string[], selected: SiteInstruction | null, extra: SiteInstruction[] = [], mode: 'authoring' | 'progress' = 'authoring') {
  const onTransition = vi.fn().mockResolvedValue(undefined);
  const onAmend = vi.fn().mockResolvedValue(undefined);
  const onCreate = vi.fn().mockResolvedValue(undefined);
  render(
    <InstructionsView
      mode={mode}
      project={project}
      instructions={selected ? [selected, ...extra] : extra}
      siteVisits={[]}
      observations={[]}
      disciplines={[]}
      activePersona={buildPersona(session(permissions), 'p')}
      selectedInstruction={selected}
      onCreateInstruction={onCreate}
      onAmendInstruction={onAmend}
      onTransitionInstruction={onTransition}
      onAddResponse={vi.fn()}
    />,
  );
  return { onTransition, onCreate, onAmend, user: userEvent.setup({ delay: null }) };
}

const COW = ['instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend', 'instruction:verify_site'];
// The project manager reads what the consultants and the clerk of works write, and verifies and closes the work.
const PM = ['instruction:view', 'instruction:verify'];
const CONTRACTOR = ['instruction:view', 'instruction:acknowledge', 'instruction:respond'];
const CONSULTANT = ['instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend'];

beforeEach(() => toastError.mockClear());

const progress = (permissions: string[], selected: SiteInstruction | null, extra: SiteInstruction[] = []) => setup(permissions, selected, extra, 'progress');

describe('step 1: the clerk of works verifies on site', () => {
  it('is offered to the clerk of works on finished work, with what to do first', () => {
    progress(COW, instruction('submitted_for_verification'));
    expect(screen.getByText('Verify on site', { selector: 'div' })).toBeInTheDocument();
    expect(screen.getByText(/attach your own photograph of it in the evidence section just above/i)).toBeInTheDocument();
    expect(screen.getByTestId('evidence')).toHaveAttribute('data-can-attach', 'true');
  });

  it('sends what was checked with the verification', async () => {
    const { onTransition, user } = progress(COW, instruction('submitted_for_verification'));
    fill(screen.getByPlaceholderText(/what you checked on site/i), 'Repair is flush, sound and cured');
    await user.click(screen.getByRole('button', { name: 'Verify on site' }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'site_verified', 'Repair is flush, sound and cured');
  });

  it('sends the work back only with a reason, and says so when there is none', async () => {
    const { onTransition, user } = progress(COW, instruction('submitted_for_verification'));
    await user.click(screen.getByRole('button', { name: /send back to the contractor/i }));
    expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/say what is wrong/i));
    expect(onTransition).not.toHaveBeenCalled();
    fill(screen.getByPlaceholderText(/what you checked on site/i), 'The east face is still rough');
    await user.click(screen.getByRole('button', { name: /send back to the contractor/i }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'issued', 'The east face is still rough');
  });

  it('is not offered to the clerk of works once it is verified, and it cannot close anything', () => {
    progress(COW, instruction('site_verified'));
    expect(screen.queryByRole('button', { name: 'Verify on site' })).toBeNull();
    expect(screen.queryByRole('button', { name: /verify and close/i })).toBeNull();
  });
});

describe('step 2: the project manager verifies and closes', () => {
  it('lets the consultant who wrote it close it', async () => {
    const own = progress([...CONSULTANT, 'instruction:close_own'], instruction('site_verified', { createdBy: { userId: 'u', fullName: 'A Person', role: 'consultant' } }));
    await own.user.click(screen.getByRole('button', { name: /verify and close/i }));
    expect(own.onTransition).toHaveBeenCalledWith('i1', 'completed', '');
  });

  it('does not offer closing to a consultant who did not write it', () => {
    progress([...CONSULTANT, 'instruction:close_own'], instruction('site_verified'));
    expect(screen.queryByRole('button', { name: /verify and close/i })).toBeNull();
  });

  it('closes work the clerk of works verified, with notes if they like', async () => {
    const { onTransition, user } = progress(PM, instruction('site_verified'));
    expect(screen.getByText('Verified on site: verify and close')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /verify and close/i }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'completed', '');
  });

  it('sends it back from here too, with a reason', async () => {
    const { onTransition, user } = progress(PM, instruction('site_verified'));
    await user.click(screen.getByRole('button', { name: /send back to the contractor/i }));
    expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/say why it goes back/i));
    fill(screen.getByPlaceholderText(/notes \(optional\), or why it goes back/i), 'The test results are missing');
    await user.click(screen.getByRole('button', { name: /send back to the contractor/i }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'issued', 'The test results are missing');
  });

  it('can also close work the clerk of works has not verified, and is asked why', async () => {
    const { onTransition, user } = progress(PM, instruction('submitted_for_verification'));
    expect(screen.getByText('Waiting for the clerk of works to check it')).toBeInTheDocument();
    fill(screen.getByPlaceholderText(/why you are closing it without the clerk of works/i), 'Verified in person at the pour');
    await user.click(screen.getByRole('button', { name: /verify and close/i }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'completed', 'Verified in person at the pour');
  });

  it('may reopen what was closed', () => {
    progress(PM, instruction('completed'));
    expect(screen.getByRole('button', { name: /reopen instruction/i })).toBeInTheDocument();
  });
});

describe('nobody else verifies', () => {
  it.each([
    ['the contractor', CONTRACTOR],
    ['a consultant', CONSULTANT],
  ])('offers %s no verification, at either step, or a way to reopen', (_who, permissions) => {
    for (const status of ['submitted_for_verification', 'site_verified', 'completed'] as const) {
      const { unmount } = render(<></>);
      unmount();
      document.body.innerHTML = '';
      progress(permissions, instruction(status));
      expect(screen.queryByRole('button', { name: /verify on site|verify and close|reopen instruction/i }), `${status}`).toBeNull();
      document.body.innerHTML = '';
    }
  });

  it('lets the contractor attach proof but not the client, who only reads', () => {
    progress(CONTRACTOR, instruction('in_progress'));
    expect(screen.getByTestId('evidence')).toHaveAttribute('data-can-attach', 'true');
    document.body.innerHTML = '';
    progress(['instruction:view'], instruction('in_progress'));
    expect(screen.getByTestId('evidence')).toHaveAttribute('data-can-attach', 'false');
  });
});

describe('the new statuses and the type', () => {
  it('names the stages in words people use, and "paused" instead of "on hold"', () => {
    setup(COW, instruction('submitted_for_verification'));
    const header = screen.getAllByText(/awaiting the clerk of works/i);
    expect(header.length).toBeGreaterThan(0);
    document.body.innerHTML = '';
    setup(CONSULTANT, instruction('paused'));
    expect(screen.getAllByText('Paused').length).toBeGreaterThan(0);
    expect(screen.queryByText(/on hold/i)).toBeNull();
  });

  it('shows the type next to the reference, and nothing about the BOQ or a financial impact', () => {
    setup(PM, instruction('issued', { instructionType: 'design_change' }));
    expect(screen.getByText('Design change')).toBeInTheDocument();
    expect(screen.queryByText(/boq|financial/i)).toBeNull();
  });
});

describe('writing an instruction', () => {
  async function openDialog() {
    const view = setup(CONSULTANT, null);
    await view.user.click(screen.getAllByRole('button', { name: /issue (site instruction|first instruction)/i })[0]!);
    return view;
  }

  it('asks what it is for and when it is due, and offers the nine types and Other', async () => {
    await openDialog();
    const type = screen.getByLabelText(/what is it for/i);
    expect(within(type).getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual(['', 'defect_rectification', 'design_clarification', 'design_change', 'hse_compliance', 'quality_testing', 'work_sequence', 'suspension_hold', 'site_logistics', 'statutory_compliance', '__other__']);
    expect(screen.getByLabelText(/deadline/i)).toBeInTheDocument();
    expect(screen.getByText(/fixed once the instruction is issued/i)).toBeInTheDocument();
  });

  it('is the shared dialog, the same as the one on a Site Instruction Manual page', async () => {
    await openDialog();
    expect(screen.getByRole('dialog', { name: /issue site instruction/i })).toBeInTheDocument();
  });

  it('has no priority and no BOQ or financial line: variations are settled before an instruction is given', async () => {
    await openDialog();
    expect(screen.queryByText('Contractual Priority')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /boq|financial/i })).toBeNull();
    expect(screen.queryByText(/boq|financial/i)).toBeNull();
  });

  it('needs no title, and sends the type and the deadline with the directive', async () => {
    const { onCreate, user } = await openDialog();
    expect(screen.getByLabelText(/title \(optional\)/i)).not.toBeRequired();
    fill(screen.getByPlaceholderText(/specify exact contractual instructions/i), 'Increase the slab thickness to 200 mm');
    await user.click(screen.getByRole('button', { name: /^issue instruction$/i }));
    expect(onCreate).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'design_change');
    await user.click(screen.getByRole('button', { name: /^issue instruction$/i }));
    const sent = onCreate.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toMatchObject({ body: 'Increase the slab thickness to 200 mm', instructionType: 'design_change', dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), issueImmediately: true });
    expect(sent).not.toHaveProperty('title');
    expect(sent).not.toHaveProperty('priority');
  });
});

describe('editing an instruction, and following it up', () => {
  const MINE = [...CONSULTANT];
  const mine = (status: InstructionStatus, over: Partial<SiteInstruction> = {}) => instruction(status, { createdBy: { userId: 'u', fullName: 'A Person', role: 'consultant' }, ...over });

  it('can be corrected while it is issued, by the person who wrote it', () => {
    setup(MINE, mine('issued'));
    expect(screen.getByRole('button', { name: /edit instruction/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /issue a follow-up/i })).toBeNull();
  });

  it('can be edited by anyone who writes instructions, not only the one who wrote it: a consultant or the clerk of works', () => {
    for (const permissions of [CONSULTANT, COW]) {
      document.body.innerHTML = '';
      setup(permissions, instruction('issued'));
      expect(screen.getByRole('button', { name: /edit instruction/i })).toBeInTheDocument();
    }
  });

  it('is never offered to the project manager, the contractor or the client, who only read', () => {
    for (const permissions of [PM, CONTRACTOR, ['instruction:view']]) {
      document.body.innerHTML = '';
      setup(permissions, instruction('issued'));
      expect(screen.queryByRole('button', { name: /edit instruction|issue a follow-up/i })).toBeNull();
    }
  });

  it('needs a reason and a change, and sends only what changed', async () => {
    const { onAmend, user } = setup(MINE, mine('issued', { version: 3 }));
    await user.click(screen.getByRole('button', { name: /edit instruction/i }));
    await user.click(screen.getByRole('button', { name: /save the edit/i }));
    expect(await screen.findByText(/change something first/i)).toBeInTheDocument();
    fill(screen.getByLabelText(/what the contractor must do/i), 'Break out and repair, then cure for seven days');
    await user.click(screen.getByRole('button', { name: /save the edit/i }));
    expect(await screen.findByText(/say why it is being changed/i)).toBeInTheDocument();
    expect(onAmend).not.toHaveBeenCalled();
    fill(screen.getByLabelText(/why is it being changed/i), 'Curing time was missing');
    await user.click(screen.getByRole('button', { name: /save the edit/i }));
    await vi.waitFor(() => expect(onAmend).toHaveBeenCalled());
    expect(onAmend).toHaveBeenCalledWith('i1', { expectedVersion: 3, reason: 'Curing time was missing', body: 'Break out and repair, then cure for seven days' });
  });

  it('shows that it was edited', () => {
    setup(PM, instruction('issued', { amendmentCount: 2 }));
    expect(screen.getByText(/edited \u00d72/i)).toBeInTheDocument();
  });

  it('cannot be edited once the contractor has acknowledged it: a follow-up is offered instead', async () => {
    for (const status of ['acknowledged', 'in_progress'] as const) {
      document.body.innerHTML = '';
      const { onCreate, user } = setup(MINE, mine(status, { instructionType: 'quality_testing' }));
      expect(screen.queryByRole('button', { name: /edit instruction/i }), status).toBeNull();
      await user.click(screen.getByRole('button', { name: /issue a follow-up instruction/i }));
      expect(screen.getByText(/this is a follow-up to ins-0001/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/what is it for/i)).toHaveValue('quality_testing');
      fill(screen.getByPlaceholderText(/specify exact contractual instructions/i), 'Test the grout cube strength as well');
      await user.click(screen.getByRole('button', { name: /^issue instruction$/i }));
      expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ followsInstructionId: 'i1', instructionType: 'quality_testing' }));
    }
  });

  it('shows which instruction a follow-up follows, and the follow-ups of an instruction', () => {
    const followUp = instruction('issued', { id: 'i2', reference: 'INS-0002', followsInstructionId: 'i1' });
    setup(PM, instruction('acknowledged'), [followUp]);
    expect(screen.getByText(/follow-ups: ins-0002/i)).toBeInTheDocument();
  });
});

describe('instructions are written in Site inspection and acted on in Progress', () => {
  it('lets the contractor only view an instruction in Site inspection: no acknowledging, working or submitting there', () => {
    setup(CONTRACTOR, instruction('issued'));
    expect(screen.queryByRole('button', { name: /acknowledge instruction receipt/i })).toBeNull();
    document.body.innerHTML = '';
    setup(CONTRACTOR, instruction('in_progress'));
    expect(screen.queryByRole('button', { name: /submit rectification|mark remediation/i })).toBeNull();
    expect(screen.getAllByText('Repair column C4').length).toBeGreaterThan(0);
  });

  it('gives the contractor nothing to acknowledge in Progress: an issued instruction is already in force', () => {
    progress(CONTRACTOR, instruction('issued'));
    expect(screen.queryByRole('button', { name: /acknowledge instruction receipt/i })).toBeNull();
  });

  it('offers the verification step in Site inspection too, to whoever holds it: the clerk of works verifies on site, the project manager closes', () => {
    setup(COW, instruction('submitted_for_verification'));
    expect(screen.getByRole('button', { name: /^verify on site$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /verify and close/i })).toBeNull();
    expect(screen.getByTestId('evidence').getAttribute('data-can-attach')).toBe('true');
    document.body.innerHTML = '';
    setup(PM, instruction('site_verified'));
    expect(screen.getByRole('button', { name: /verify and close/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^verify on site$/i })).toBeNull();
  });

  it('offers no writing, editing or following up in Progress: that is Site inspection', () => {
    progress(PM, instruction('issued'));
    expect(screen.queryByRole('button', { name: /edit instruction/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /issue (site instruction|first instruction)/i })).toBeNull();
    document.body.innerHTML = '';
    progress(PM, instruction('acknowledged'));
    expect(screen.queryByRole('button', { name: /issue a follow-up/i })).toBeNull();
  });

  it('lets those who write instructions write in Site inspection, where an issued instruction can be edited', () => {
    setup(CONSULTANT, instruction('issued'));
    // An opened instruction is the whole page: the list gives way to it, with a Back button.
    expect(screen.getByRole('button', { name: /edit instruction/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^back$/i }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /issue (site instruction|first instruction)/i })).toBeNull();
  });

  it('says in its heading which of the two it is', () => {
    setup(PM, null, [instruction('issued')]);
    expect(screen.getByRole('heading', { name: /site instructions/i })).toBeInTheDocument();
    document.body.innerHTML = '';
    progress(PM, null, [instruction('issued')]);
    expect(screen.getByRole('heading', { name: /instructions to act on/i })).toBeInTheDocument();
  });

  it('keeps drafts out of Progress: nothing is acted on until it is issued', () => {
    progress(PM, null, [instruction('draft', { id: 'd1', reference: 'INS-0009', title: 'A draft not yet issued' }), instruction('issued', { id: 'i2', reference: 'INS-0002', title: 'Issued one' })]);
    expect(screen.queryAllByText('INS-0009')).toHaveLength(0);
    expect(screen.getAllByText('INS-0002').length).toBeGreaterThan(0);
  });

  it('shows drafts to those who write them, in Site inspection', () => {
    setup(PM, null, [instruction('draft', { id: 'd1', reference: 'INS-0009', title: 'A draft not yet issued' })]);
    expect(screen.getAllByText('INS-0009').length).toBeGreaterThan(0);
  });
});

// On an inspection's page the instruction is opened without a list, and each person acts by their own permission.
describe('an instruction opened on its inspection page', () => {
  const onPage = (permissions: string[], selected: SiteInstruction, onAddResponse = vi.fn().mockResolvedValue(undefined)) => {
    const onTransition = vi.fn().mockResolvedValue(undefined);
    render(
      <InstructionsView
        mode="inspection"
        detailOnly
        project={project}
        instructions={[selected]}
        siteVisits={[]}
        observations={[]}
        disciplines={[]}
        activePersona={buildPersona(session(permissions), 'p')}
        selectedInstruction={selected}
        onCreateInstruction={vi.fn()}
        onAmendInstruction={vi.fn()}
        onTransitionInstruction={onTransition}
        onAddResponse={onAddResponse}
      />,
    );
    return { onTransition, onAddResponse, user: userEvent.setup({ delay: null }) };
  };

  it('shows the instruction only, with no list of instructions beside it', () => {
    onPage(CONTRACTOR, instruction('issued'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/search instructions/i)).toBeNull();
  });

  it('gives the contractor nothing to acknowledge there either', () => {
    const { onTransition } = onPage(CONTRACTOR, instruction('issued'));
    expect(screen.queryByRole('button', { name: /acknowledge instruction receipt/i })).toBeNull();
    expect(onTransition).not.toHaveBeenCalled();
  });

  it('lets the contractor send a progress update or ask a question, and no one else\'s kind of reply', async () => {
    const { onAddResponse, user } = onPage(CONTRACTOR, instruction('in_progress'));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Progress update', 'Clarification request']);
    fill(screen.getByPlaceholderText(/progress update, photo notes/i), 'Formwork is up');
    await user.click(screen.getByRole('button', { name: /post response/i }));
    expect(onAddResponse).toHaveBeenCalledWith('i1', 'response', 'Formwork is up');
  });

  it('lets the clerk of works and the consultants answer a question, and the clerk of works verify on site', async () => {
    const { onAddResponse, user } = onPage(COW, instruction('submitted_for_verification'));
    expect(screen.getByText('Clarification', { selector: 'span' })).toBeInTheDocument();
    fill(screen.getByPlaceholderText(/progress update, photo notes/i), 'Use the 20 mm bars as drawn');
    await user.click(screen.getByRole('button', { name: /post response/i }));
    expect(onAddResponse).toHaveBeenCalledWith('i1', 'clarification_reply', 'Use the 20 mm bars as drawn');
    expect(screen.getByRole('button', { name: 'Verify on site' })).toBeInTheDocument();
  });

  it('lets the project manager verify and close the work that was verified on site', () => {
    onPage(PM, instruction('site_verified'));
    expect(screen.getByRole('button', { name: /verify and close/i })).toBeInTheDocument();
  });

  it('gives someone who only reads it no way to act or reply', () => {
    onPage(['instruction:view'], instruction('in_progress'));
    expect(screen.queryByPlaceholderText(/progress update, photo notes/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /acknowledge|verify|submit/i })).toBeNull();
  });

  it('can show only the instructions waiting for this person, with how many', async () => {
    const onTransition = vi.fn();
    render(
      <InstructionsView
        mode="inspection"
        startOnWaiting
        project={project}
        instructions={[instruction('issued', { awaitingYou: true }), instruction('completed', { id: 'i2', reference: 'INS-0002' })]}
        siteVisits={[]}
        observations={[]}
        disciplines={[]}
        activePersona={buildPersona(session(CONTRACTOR), 'p')}
        selectedInstruction={null}
        onCreateInstruction={vi.fn()}
        onAmendInstruction={vi.fn()}
        onTransitionInstruction={onTransition}
        onAddResponse={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Waiting for you (1)' })).toBeInTheDocument();
    expect(screen.getAllByText('INS-0001').length).toBeGreaterThan(0);
    expect(screen.queryByText('INS-0002')).toBeNull();
  });

  it('marks, in the list, each instruction that waits on this person, in words', () => {
    render(
      <InstructionsView
        mode="inspection"
        project={project}
        instructions={[instruction('issued', { awaitingYou: true }), instruction('issued', { id: 'i2', reference: 'INS-0002' })]}
        siteVisits={[]}
        observations={[]}
        disciplines={[]}
        activePersona={buildPersona(session(CONTRACTOR), 'p')}
        selectedInstruction={null}
        onCreateInstruction={vi.fn()}
        onAmendInstruction={vi.fn()}
        onTransitionInstruction={vi.fn()}
        onAddResponse={vi.fn()}
      />,
    );
    expect(screen.getAllByText('Waiting for you').length).toBeGreaterThan(0);
  });
});

describe('after the contractor acknowledges the set', () => {
  it('lets the clerk of works verify on site straight away, with no send-back on work that was never submitted', () => {
    progress(COW, instruction('acknowledged'));
    expect(screen.getByText('Verify on site', { selector: 'div' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^verify on site$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /send back to the contractor/i })).toBeNull();
  });

  it('gives the contractor nothing to press, only a note that the work is checked on site', () => {
    progress(CONTRACTOR, instruction('acknowledged'));
    expect(screen.queryByRole('button', { name: /in-progress|submit rectification/i })).toBeNull();
    expect(screen.getByText(/the clerk of works checks the work on site at the next visit/i)).toBeInTheDocument();
  });

  it('lets the project manager close it directly, saying why while the clerk of works has not checked it', () => {
    progress(PM, instruction('acknowledged'));
    expect(screen.getByText('Waiting for the clerk of works to check it')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /verify and close/i })).toBeInTheDocument();
  });
});

describe('what happens next, on the instruction itself', () => {
  it('tells the clerk of works it is their turn to check the work, and the contractor that there is nothing to press', () => {
    progress(COW, instruction('acknowledged'));
    expect(within(screen.getByRole('region', { name: 'What happens next' })).getByText('Your turn: check the work on site')).toBeInTheDocument();
  });

  it('tells the contractor whose turn it is after acknowledging', () => {
    progress(CONTRACTOR, instruction('acknowledged'));
    expect(within(screen.getByRole('region', { name: 'What happens next' })).getByText('Your turn: do the work and report it')).toBeInTheDocument();
  });

  it('puts the photographs above the buttons that need them', () => {
    progress(COW, instruction('acknowledged'));
    const evidence = screen.getByTestId('evidence');
    const verify = screen.getByRole('button', { name: /^verify on site$/i });
    expect(evidence.compareDocumentPosition(verify) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('the opened instruction as a page', () => {
  it('shows "No contractor assigned" when no contractor is set, never a demo name', () => {
    setup(PM, instruction('issued', { assignedOrganisation: undefined }));
    expect(screen.getByText('No contractor assigned')).toBeInTheDocument();
    expect(screen.queryByText(/Apex/i)).toBeNull();
  });

  it('returns to the list with Back', async () => {
    const onClear = vi.fn();
    render(
      <InstructionsView
        mode="authoring"
        project={project}
        instructions={[instruction('issued')]}
        siteVisits={[]}
        observations={[]}
        disciplines={[]}
        activePersona={buildPersona(session(PM), 'p')}
        selectedInstruction={instruction('issued')}
        onClearSelectedInstruction={onClear}
        onCreateInstruction={vi.fn()}
        onAmendInstruction={vi.fn()}
        onTransitionInstruction={vi.fn()}
        onAddResponse={vi.fn()}
      />,
    );
    await userEvent.setup({ delay: null }).click(screen.getAllByRole('button', { name: /^back$/i })[0]!);
    expect(onClear).toHaveBeenCalled();
  });
});

describe('the opened instruction keeps the extra information folded, with the history last', () => {
  it('folds the conversation and the history, in that order, after the things to do', () => {
    progress(PM, instruction('submitted_for_verification', { history: [{ id: 'h1', action: 'instruction.issued', createdAt: '2026-11-02T08:00:00Z', actorName: 'Consultant Otieno' }] as SiteInstruction['history'] }));
    const folds = Array.from(document.querySelectorAll('details'));
    const titles = folds.map((fold) => fold.querySelector('summary')?.textContent ?? '');
    expect(titles.some((title) => /Conversation and questions/.test(title))).toBe(true);
    expect(titles.findIndex((title) => /Conversation/.test(title))).toBeLessThan(titles.findIndex((title) => /What happened/.test(title)));
    expect(titles[titles.length - 1]).toMatch(/What happened/);
    for (const fold of folds) expect(fold.open, fold.querySelector('summary')?.textContent ?? '').toBe(false);
    const next = screen.getByRole('region', { name: 'What happens next' });
    expect(next.compareDocumentPosition(folds[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opens the conversation at once when the contractor has asked or declined something', () => {
    progress(PM, instruction('issued', { openAsk: { kind: 'decline', body: 'Cannot supply it' } }));
    const conversation = Array.from(document.querySelectorAll('details')).find((fold) => /Conversation/.test(fold.textContent ?? ''));
    expect(conversation?.open).toBe(true);
  });
});
