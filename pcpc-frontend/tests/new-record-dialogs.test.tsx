import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EditInstructionDialog } from '@/components/inspection/EditInstructionDialog';
import { NewInstructionDialog } from '@/components/inspection/NewInstructionDialog';
import { NewObservationDialog } from '@/components/inspection/NewObservationDialog';
import type { ProjectOrganisation } from '@/types/api';
import type { Discipline, Observation, SiteInstruction, SiteVisit } from '@/types/view';

vi.setConfig({ testTimeout: 30_000 });
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const user = () => userEvent.setup({ delay: null });

const DISCIPLINES = [
  { id: 'd1', key: 'architecture', code: 'ARC', name: 'Architecture' },
  { id: 'd2', key: 'civil_structural', code: 'C/S', name: 'Engineer (civil and structural)' },
] as Discipline[];
const VISITS = [
  { id: 'v1', reference: 'SV-0001', purpose: 'Pre-pour inspection of the Level 3 slab', status: 'open' },
  { id: 'v2', reference: 'SV-0002', purpose: 'Walk-round of the east side', status: 'open' },
] as SiteVisit[];
const ORGS_ONE = [{ id: 'po1', organisationName: 'Demo Builders Ltd', projectRole: 'contractor' }, { id: 'po2', organisationName: 'Plenge Consult', projectRole: 'consultant' }] as ProjectOrganisation[];
const ORGS_TWO = [...ORGS_ONE, { id: 'po3', organisationName: 'Mwangi Civil', projectRole: 'contractor' }] as ProjectOrganisation[];
const OBSERVATIONS = [{ id: 'o1', reference: 'OBS-0001', description: 'Honeycombing at column C4, level three', disciplineId: 'd1', siteVisitId: 'v1' }] as Observation[];

describe('the Log Site Observation dialog', () => {
  const open = (over: Partial<React.ComponentProps<typeof NewObservationDialog>> = {}) => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<NewObservationDialog disciplines={DISCIPLINES} siteVisits={VISITS} onSave={onSave} onClose={onClose} {...over} />);
    return { onSave, onClose };
  };

  it('has the fields of the observations page: discipline, finding, location, link to the visit and a photo', () => {
    open();
    expect(screen.getByRole('dialog', { name: /log site observation/i })).toBeInTheDocument();
    expect(screen.getByText('ARC')).toBeInTheDocument();
    expect(screen.getByText('Engineer (civil and structural)')).toBeInTheDocument();
    expect(screen.getByLabelText(/finding description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/location on site/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/link to site visit/i)).toBeInTheDocument();
    expect(screen.getByText(/photo evidence \(optional\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /take photo/i })).toBeInTheDocument();
  });

  it('has no audience to choose: every party reads it, all the time', () => {
    open();
    expect(screen.queryByLabelText(/visibility/i)).toBeNull();
    expect(screen.queryByText(/pleng internal|contractor & pleng|all parties/i)).toBeNull();
  });

  it('leaves the link to the visit open to choose on the Observations page, starting from "not on a visit"', async () => {
    open();
    const link = screen.getByLabelText(/link to site visit/i);
    expect(link).toBeEnabled();
    expect(link).toHaveValue('');
    expect(within(link).getByRole('option', { name: /standalone/i })).toBeInTheDocument();
    expect(within(link).getAllByRole('option')).toHaveLength(3);
    await user().selectOptions(link, 'v2');
    fill(screen.getByLabelText(/finding description/i), 'Cover blocks missing');
    await user().click(screen.getByRole('button', { name: /save observation/i }));
    expect(screen.queryByText('This observation goes on this page.')).toBeNull();
  });

  it('has the link to the visit already chosen, and fixed, when opened from a Site Instruction Manual page', async () => {
    const { onSave } = open({ fixedVisitId: 'v1', siteVisits: [VISITS[0]!] });
    const link = screen.getByLabelText(/link to site visit/i);
    expect(link).toHaveValue('v1');
    expect(link).toBeDisabled();
    expect(screen.getByText('This observation goes on this page.')).toBeInTheDocument();
    fill(screen.getByLabelText(/finding description/i), 'Cover blocks missing');
    await user().click(screen.getByRole('button', { name: /save observation/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0]).toMatchObject({ siteVisitId: 'v1' });
  });

  it('taps a discipline on, and off again, and sends it with the observation and without any audience', async () => {
    const { onSave, onClose } = open();
    const chip = screen.getByRole('button', { name: /arc architecture/i });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await user().click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await user().click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await user().click(chip);
    fill(screen.getByLabelText(/finding description/i), '  Cover blocks missing at grid B3  ');
    fill(screen.getByLabelText(/location on site/i), 'Level 3, grid B3');
    await user().click(screen.getByRole('button', { name: /save observation/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    const sent = onSave.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toMatchObject({ description: 'Cover blocks missing at grid B3', disciplineId: 'd1', locationText: 'Level 3, grid B3' });
    expect(sent).not.toHaveProperty('visibility');
    expect(sent).not.toHaveProperty('siteVisitId');
  });

  it('sends every photo chosen with the observation, and each can be taken out first', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    const { onSave } = open();
    const input = document.querySelectorAll<HTMLInputElement>('input[type=file]')[1]!;
    const [one, two, three] = ['one.jpg', 'two.jpg', 'three.jpg'].map((name) => new File(['x'], name, { type: 'image/jpeg' }));
    await user().upload(input, [one!, two!, three!]);
    await user().click(screen.getByRole('button', { name: 'Remove two.jpg' }));
    fill(screen.getByLabelText(/finding description/i), 'Cover blocks missing');
    await user().click(screen.getByRole('button', { name: /save observation/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0].photos).toEqual([one, three]);
  });

  it('asks for the finding before it saves', async () => {
    const { onSave } = open();
    await user().click(screen.getByRole('button', { name: /save observation/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/describe what you saw/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('stays open with everything typed when the save fails, and closes when it works', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('refused'));
    const { onClose } = open({ onSave });
    fill(screen.getByLabelText(/finding description/i), 'Cover blocks missing');
    await user().click(screen.getByRole('button', { name: /save observation/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/finding description/i)).toHaveValue('Cover blocks missing');
    expect(screen.getByRole('button', { name: /save observation/i })).toBeEnabled();
  });

  it('is the same dialog for editing: filled in, with no link and no photo, and marked as edited', async () => {
    const observation = { ...OBSERVATIONS[0]!, locationText: 'Column C4', version: 2 } as Observation;
    const { onSave } = open({ mode: 'edit', observation });
    expect(screen.getByRole('dialog', { name: /edit site observation/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/finding description/i)).toHaveValue('Honeycombing at column C4, level three');
    expect(screen.getByLabelText(/location on site/i)).toHaveValue('Column C4');
    expect(screen.getByRole('button', { name: /arc architecture/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByLabelText(/link to site visit/i)).toBeNull();
    expect(screen.queryByText(/photo evidence/i)).toBeNull();
    expect(screen.getByText(/marked as edited/i)).toBeInTheDocument();
    fill(screen.getByLabelText(/finding description/i), 'Honeycombing at column C4, level three, 40 mm deep');
    await user().click(screen.getByRole('button', { name: /save changes/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0]).toMatchObject({ description: 'Honeycombing at column C4, level three, 40 mm deep', disciplineId: 'd1' });
  });

  it('asks why when a record of a closed inspection is edited', async () => {
    const { onSave } = open({ mode: 'edit', observation: OBSERVATIONS[0]!, requireReason: true });
    await user().click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/inspection is closed/i);
    expect(onSave).not.toHaveBeenCalled();
    fill(screen.getByLabelText(/why are you changing it/i), 'The depth was measured later');
    await user().click(screen.getByRole('button', { name: /save changes/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0]).toMatchObject({ reason: 'The depth was measured later' });
  });
});

describe('the Issue Site Instruction dialog', () => {
  const open = (over: Partial<React.ComponentProps<typeof NewInstructionDialog>> = {}) => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<NewInstructionDialog disciplines={DISCIPLINES} organisations={ORGS_ONE} siteVisits={VISITS} observations={OBSERVATIONS} onSave={onSave} onClose={onClose} {...over} />);
    return { onSave, onClose };
  };

  it('has the fields of the instructions page, and nothing about the BOQ or a financial impact', () => {
    open();
    expect(screen.getByRole('dialog', { name: /issue site instruction/i })).toBeInTheDocument();
    for (const label of [/what is it for/i, /detailed technical directive/i, /title \(optional\)/i, /deadline/i, /engineering discipline/i, /assigned contractor/i, /link to site visit/i, /link to observation/i]) expect(screen.getByLabelText(label)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /issue immediately to contractor/i })).toBeChecked();
    expect(screen.queryByText(/boq|financial/i)).toBeNull();
    expect(screen.queryByLabelText(/visibility/i)).toBeNull();
  });

  it('offers the nine types and Other, and a deadline five days ahead', () => {
    open();
    expect(within(screen.getByLabelText(/what is it for/i)).getAllByRole('option')).toHaveLength(11);
    const inFive = new Date();
    inFive.setDate(inFive.getDate() + 5);
    expect(screen.getByLabelText(/deadline/i)).toHaveValue(inFive.toISOString().slice(0, 10));
  });

  it('offers only the contractors, and chooses the contractor when there is only one', async () => {
    const first = open();
    expect(screen.getByLabelText(/assigned contractor/i)).toHaveValue('po1');
    expect(within(screen.getByLabelText(/assigned contractor/i)).queryByRole('option', { name: 'Plenge Consult' })).toBeNull();
    first.onClose();
    document.body.innerHTML = '';
    open({ organisations: ORGS_TWO });
    expect(screen.getByLabelText(/assigned contractor/i)).toHaveValue('');
  });

  it('leaves the link to the visit open to choose on the Instructions page, and fixed on a Site Instruction Manual page', () => {
    open();
    expect(screen.getByLabelText(/link to site visit/i)).toBeEnabled();
    expect(screen.getByLabelText(/link to site visit/i)).toHaveValue('');
    document.body.innerHTML = '';
    open({ fixedVisitId: 'v2', siteVisits: [VISITS[1]!] });
    expect(screen.getByLabelText(/link to site visit/i)).toBeDisabled();
    expect(screen.getByLabelText(/link to site visit/i)).toHaveValue('v2');
    expect(screen.getByText('This instruction goes on this page.')).toBeInTheDocument();
  });

  it('can start from an inspection and an observation, and from wording prepared for it', () => {
    open({ initialVisitId: 'v1', initialObservationId: 'o1', initial: { title: 'Rectify condition: honeycombing', body: 'Following site observation OBS-0001', disciplineId: 'd1' } });
    expect(screen.getByLabelText(/link to site visit/i)).toBeEnabled();
    expect(screen.getByLabelText(/link to site visit/i)).toHaveValue('v1');
    expect(screen.getByLabelText(/link to observation/i)).toHaveValue('o1');
    expect(screen.getByLabelText(/title \(optional\)/i)).toHaveValue('Rectify condition: honeycombing');
    expect(screen.getByLabelText(/detailed technical directive/i)).toHaveValue('Following site observation OBS-0001');
    expect(screen.getByLabelText(/engineering discipline/i)).toHaveValue('d1');
  });

  it('says it is a follow-up, and starts from the same type', () => {
    const followed = { id: 'i1', reference: 'INS-0001', instructionType: 'quality_testing' } as SiteInstruction;
    open({ followsInstructionId: 'i1', instructions: [followed] });
    expect(screen.getByText(/this is a follow-up to ins-0001/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/what is it for/i)).toHaveValue('quality_testing');
  });

  it('asks for the type, the directive and the deadline, in that order, before it saves', async () => {
    const { onSave } = open();
    await user().click(screen.getByRole('button', { name: /^issue instruction$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/choose what the instruction is for/i);
    await user().selectOptions(screen.getByLabelText(/what is it for/i), 'defect_rectification');
    await user().click(screen.getByRole('button', { name: /^issue instruction$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/write the instruction/i);
    fill(screen.getByLabelText(/detailed technical directive/i), 'Break out and repair');
    fill(screen.getByLabelText(/deadline/i), '');
    await user().click(screen.getByRole('button', { name: /^issue instruction$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/deadline/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('sends what was filled in, and no title, BOQ flag or audience that was not', async () => {
    const { onSave, onClose } = open();
    await user().selectOptions(screen.getByLabelText(/what is it for/i), 'design_change');
    fill(screen.getByLabelText(/detailed technical directive/i), '  Increase the slab thickness to 200 mm  ');
    fill(screen.getByLabelText(/deadline/i), '2026-12-15');
    await user().click(screen.getByRole('button', { name: /^issue instruction$/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    const sent = onSave.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toEqual({ body: 'Increase the slab thickness to 200 mm', instructionType: 'design_change', dueDate: '2026-12-15', assignedProjectOrganisationId: 'po1', issueImmediately: true });
  });

  it('can be saved as a draft instead of issued', async () => {
    const { onSave } = open();
    await user().click(screen.getByRole('checkbox', { name: /issue immediately/i }));
    expect(screen.getByRole('button', { name: /save as draft/i })).toBeInTheDocument();
    await user().selectOptions(screen.getByLabelText(/what is it for/i), 'work_sequence');
    fill(screen.getByLabelText(/detailed technical directive/i), 'Pour the east bay first');
    await user().click(screen.getByRole('button', { name: /save as draft/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0]).toMatchObject({ issueImmediately: false });
  });

  it('stays open with everything typed when the save fails', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('refused'));
    const { onClose } = open({ onSave });
    await user().selectOptions(screen.getByLabelText(/what is it for/i), 'work_sequence');
    fill(screen.getByLabelText(/detailed technical directive/i), 'Pour the east bay first');
    await user().click(screen.getByRole('button', { name: /^issue instruction$/i }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/detailed technical directive/i)).toHaveValue('Pour the east bay first');
  });
});

describe('editing an instruction', () => {
  const instruction = (status: SiteInstruction['status']) => ({ id: 'i1', reference: 'INS-0001', title: 'Repair column C4', body: 'Break out and repair', status, instructionType: 'defect_rectification', dueDate: '2026-12-01', version: 4 }) as SiteInstruction;

  it('edits a draft directly: no reason is asked for, and none is sent', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<EditInstructionDialog instruction={instruction('draft')} onConfirm={onConfirm} onClose={() => {}} />);
    expect(screen.getByText(/edit draft ins-0001/i)).toBeInTheDocument();
    expect(screen.getByText(/has not been issued, so it is edited directly/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/why is it being changed/i)).toBeNull();
    fill(screen.getByLabelText(/what the contractor must do/i), 'Break out, repair and cure for seven days');
    await user().click(screen.getByRole('button', { name: /save the edit/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ expectedVersion: 4, reason: '', body: 'Break out, repair and cure for seven days' });
  });

  it('asks why when the instruction has been issued, because the contractor reads it', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<EditInstructionDialog instruction={instruction('issued')} onConfirm={onConfirm} onClose={() => {}} />);
    fill(screen.getByLabelText(/what the contractor must do/i), 'Break out, repair and cure for seven days');
    await user().click(screen.getByRole('button', { name: /save the edit/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/say why it is being changed/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('has no BOQ or financial line', () => {
    render(<EditInstructionDialog instruction={instruction('issued')} onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.queryByText(/boq|financial/i)).toBeNull();
  });
});
