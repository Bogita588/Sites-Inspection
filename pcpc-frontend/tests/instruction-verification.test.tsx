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
vi.setConfig({ testTimeout: 30_000 });

const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const project = { id: 'p', reference: 'PRJ-1', name: 'Office block', organisations: [{ id: 'po-c', organisationId: 'o-c', organisationName: 'BuildCo', projectRole: 'contractor' }] } as unknown as ProjectDetail;

const session = (permissions: string[]): Session => ({
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A Person' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p', role: 'x', organisationRole: 'consultant', permissions } as Membership] },
});

const instruction = (status: InstructionStatus, over: Partial<SiteInstruction> = {}): SiteInstruction =>
  ({
    id: 'i1', projectId: 'p', reference: 'INS-0001', title: 'Repair column C4', body: 'Break out and repair the honeycombed concrete', priority: 'high', status,
    dueDate: '2026-12-01', visibility: 'all_parties', instructionType: 'defect_rectification', affectsBoq: false,
    createdBy: { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' }, createdAt: '2026-11-01T08:00:00Z', version: 1, ...over,
  }) as SiteInstruction;

function setup(permissions: string[], selected: SiteInstruction | null) {
  const onTransition = vi.fn().mockResolvedValue(undefined);
  const onCreate = vi.fn().mockResolvedValue(undefined);
  render(
    <InstructionsView
      project={project}
      instructions={selected ? [selected] : []}
      siteVisits={[]}
      observations={[]}
      disciplines={[]}
      activePersona={buildPersona(session(permissions), 'p')}
      selectedInstruction={selected}
      onCreateInstruction={onCreate}
      onTransitionInstruction={onTransition}
      onAddResponse={vi.fn()}
    />,
  );
  return { onTransition, onCreate, user: userEvent.setup({ delay: null }) };
}

const COW = ['instruction:view', 'instruction:verify_site'];
const PM = ['instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend', 'instruction:verify'];
const CONTRACTOR = ['instruction:view', 'instruction:acknowledge', 'instruction:respond'];
const CONSULTANT = ['instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend'];

beforeEach(() => toastError.mockClear());

describe('step 1: the clerk of works verifies on site', () => {
  it('is offered to the clerk of works on finished work, with what to do first', () => {
    setup(COW, instruction('submitted_for_verification'));
    expect(screen.getByText('Verify on site', { selector: 'div' })).toBeInTheDocument();
    expect(screen.getByText(/attach your own photograph of it under evidence first/i)).toBeInTheDocument();
    expect(screen.getByTestId('evidence')).toHaveAttribute('data-can-attach', 'true');
  });

  it('sends what was checked with the verification', async () => {
    const { onTransition, user } = setup(COW, instruction('submitted_for_verification'));
    fill(screen.getByPlaceholderText(/what you checked on site/i), 'Repair is flush, sound and cured');
    await user.click(screen.getByRole('button', { name: 'Verify on site' }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'site_verified', 'Repair is flush, sound and cured');
  });

  it('sends the work back only with a reason, and says so when there is none', async () => {
    const { onTransition, user } = setup(COW, instruction('submitted_for_verification'));
    await user.click(screen.getByRole('button', { name: /send back to the contractor/i }));
    expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/say what is wrong/i));
    expect(onTransition).not.toHaveBeenCalled();
    fill(screen.getByPlaceholderText(/what you checked on site/i), 'The east face is still rough');
    await user.click(screen.getByRole('button', { name: /send back to the contractor/i }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'in_progress', 'The east face is still rough');
  });

  it('is not offered to the clerk of works once it is verified, and it cannot close anything', () => {
    setup(COW, instruction('site_verified'));
    expect(screen.queryByRole('button', { name: 'Verify on site' })).toBeNull();
    expect(screen.queryByRole('button', { name: /verify and close/i })).toBeNull();
  });
});

describe('step 2: the project manager verifies and closes', () => {
  it('closes work the clerk of works verified, with notes if they like', async () => {
    const { onTransition, user } = setup(PM, instruction('site_verified'));
    expect(screen.getByText('Verified on site: verify and close')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /verify and close/i }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'completed', '');
  });

  it('sends it back from here too, with a reason', async () => {
    const { onTransition, user } = setup(PM, instruction('site_verified'));
    await user.click(screen.getByRole('button', { name: /send back to the contractor/i }));
    expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/say why it goes back/i));
    fill(screen.getByPlaceholderText(/notes \(optional\), or why it goes back/i), 'The test results are missing');
    await user.click(screen.getByRole('button', { name: /send back to the contractor/i }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'in_progress', 'The test results are missing');
  });

  it('can also close work the clerk of works has not verified, and is asked why', async () => {
    const { onTransition, user } = setup(PM, instruction('submitted_for_verification'));
    expect(screen.getByText('Waiting for the clerk of works')).toBeInTheDocument();
    fill(screen.getByPlaceholderText(/why you are closing it without the clerk of works/i), 'Verified in person at the pour');
    await user.click(screen.getByRole('button', { name: /verify and close/i }));
    expect(onTransition).toHaveBeenCalledWith('i1', 'completed', 'Verified in person at the pour');
  });

  it('may reopen what was closed', () => {
    setup(PM, instruction('completed'));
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
      setup(permissions, instruction(status));
      expect(screen.queryByRole('button', { name: /verify on site|verify and close|reopen instruction/i }), `${status}`).toBeNull();
      document.body.innerHTML = '';
    }
  });

  it('lets the contractor attach proof but not the client, who only reads', () => {
    setup(CONTRACTOR, instruction('in_progress'));
    expect(screen.getByTestId('evidence')).toHaveAttribute('data-can-attach', 'true');
    document.body.innerHTML = '';
    setup(['instruction:view'], instruction('in_progress'));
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

  it('shows the type and the BOQ flag next to the reference', () => {
    setup(PM, instruction('issued', { instructionType: 'design_change', affectsBoq: true }));
    expect(screen.getByText('Design change / variation')).toBeInTheDocument();
    expect(screen.getByText('Affects BOQ')).toBeInTheDocument();
  });
});

describe('writing an instruction', () => {
  async function openDialog() {
    const view = setup(CONSULTANT, null);
    await view.user.click(screen.getAllByRole('button', { name: /issue (site instruction|first instruction)/i })[0]!);
    return view;
  }
  const select = (label: string) => screen.getByText(label).parentElement!.querySelector('select')!;

  it('asks what it is for and when it is due, and offers the nine types', async () => {
    await openDialog();
    const type = screen.getByLabelText(/what is it for/i);
    expect(within(type).getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual(['', 'defect_rectification', 'design_clarification', 'design_change', 'hse_compliance', 'quality_testing', 'work_sequence', 'suspension_hold', 'site_logistics', 'statutory_compliance']);
    expect(type).toBeRequired();
    expect(screen.getByLabelText(/deadline/i)).toBeRequired();
    expect(screen.getByText(/fixed once the instruction is issued/i)).toBeInTheDocument();
  });

  it('lets the type suggest the priority and the BOQ flag', async () => {
    const { user } = await openDialog();
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'hse_compliance');
    expect(select('Contractual Priority')).toHaveValue('high');
    expect(screen.getByRole('checkbox', { name: /affects the boq/i })).not.toBeChecked();
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'site_logistics');
    expect(select('Contractual Priority')).toHaveValue('low');
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'design_change');
    expect(select('Contractual Priority')).toHaveValue('medium');
    expect(screen.getByRole('checkbox', { name: /affects the boq/i })).toBeChecked();
  });

  it('will not send an instruction without a type, and sends the type, the deadline and the flag with one', async () => {
    const { onCreate, user } = await openDialog();
    fill(screen.getByPlaceholderText(/mandatory rebar cover/i), 'Increase the slab thickness');
    fill(screen.getByPlaceholderText(/specify exact contractual instructions/i), 'Increase the slab thickness to 200 mm');
    await user.click(screen.getByRole('button', { name: /^issue instruction$/i }));
    expect(onCreate).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'design_change');
    await user.click(screen.getByRole('button', { name: /^issue instruction$/i }));
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ title: 'Increase the slab thickness', instructionType: 'design_change', affectsBoq: true, priority: 'medium', dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), issueImmediately: true }));
  });
});
