import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SimEntryForm } from '@/components/sim/SimEntryForm';
import { buildPayload, type Draft, type ItemKind } from '@/lib/sim';
import type { ProjectOrganisation } from '@/types/api';

// A slow computer (a dev server running in another window, say) must never turn into a false failure.
vi.setConfig({ testTimeout: 30_000 });
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const organisations = [
  { id: 'po-1', organisationId: 'o-1', organisationName: 'Plenge Consult', projectRole: 'consultant' },
  { id: 'po-2', organisationId: 'o-2', organisationName: 'Kijani Builders', projectRole: 'contractor' },
] as ProjectOrganisation[];

function setup(over: { kinds?: ItemKind[]; mayIssue?: boolean; onSave?: (drafts: Draft[]) => Promise<void> } = {}) {
  const onSave = over.onSave ?? vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(
    <SimEntryForm
      visitReference="SV-0004"
      kinds={over.kinds ?? ['observation', 'instruction']}
      mayIssue={over.mayIssue ?? true}
      disciplines={[{ id: 'd-1', key: 'architecture', name: 'Architecture' }] as never}
      organisations={organisations}
      onSave={onSave}
      onClose={onClose}
    />,
  );
  return { onSave: onSave as ReturnType<typeof vi.fn>, onClose, user: userEvent.setup({ delay: null }) };
}

const save = () => screen.getByRole('button', { name: /save to the sim page/i });

describe('the SIM entry form', () => {
  it('opens on a page for this inspection, with one empty observation ready to fill', () => {
    setup();
    expect(screen.getByText(/add to the sim page: sv-0004/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/what you saw/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing to save yet/i)).toBeInTheDocument();
  });

  it('offers observations and instructions, and no defects: a defect is an instruction now', () => {
    setup();
    expect(screen.getByRole('region', { name: /observations/i })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /instructions/i })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /defects/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add defect/i })).toBeNull();
  });

  it('asks for a plain factual note: no category and no BOQ flag on an observation', () => {
    setup();
    const card = screen.getByText(/observation o1/i).closest('div')!.parentElement!;
    expect(within(card).getByText(/a plain factual note/i)).toBeInTheDocument();
    expect(within(card).queryByLabelText(/^category/i)).toBeNull();
    expect(within(card).queryByRole('checkbox', { name: /affects the boq/i })).toBeNull();
  });

  it('will not save when nothing has been written', async () => {
    const { onSave, user } = setup();
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/add at least one observation or instruction/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('says what is wrong with an unfinished card and does not save', async () => {
    const { onSave, user } = setup();
    await user.click(screen.getByRole('button', { name: /add instruction/i }));
    fill(screen.getByPlaceholderText(/a short title/i), 'Repair column C4');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/what the contractor must do/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('counts what will be saved, as the cards are filled in', async () => {
    const { user } = setup();
    fill(screen.getByLabelText(/what you saw/i), 'Honeycombing at the base of column C4');
    expect(screen.getByText(/will save: 1 observation\./i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add observation/i }));
    expect(screen.getByText(/will save: 1 observation\./i)).toBeInTheDocument(); // the new card is still empty
  });

  it('saves an observation and an instruction answering it, linked, in one go', async () => {
    const { onSave, onClose, user } = setup();
    fill(screen.getByLabelText(/what you saw/i), 'Honeycombing at the base of column C4');
    await user.click(screen.getByRole('button', { name: /add instruction/i }));
    const card = screen.getByText(/instruction i1/i).closest('div')!.parentElement!;
    fill(within(card).getByPlaceholderText(/a short title/i), 'Repair column C4');
    fill(within(card).getByLabelText(/what the contractor must do/i), 'Break out and repair the concrete');
    await user.selectOptions(within(card).getByLabelText(/what is it for/i), 'defect_rectification');
    fill(within(card).getByLabelText(/deadline/i), '2026-12-01');
    await user.selectOptions(within(card).getByLabelText(/arising from/i), 'o1');
    await user.click(within(card).getByRole('checkbox', { name: /issue to the contractor now/i }));
    await user.selectOptions(within(card).getByLabelText(/^for$/i), 'po-2');
    expect(screen.getByText(/will save: 1 observation, 1 instruction\./i)).toBeInTheDocument();
    await user.click(save());

    expect(onSave).toHaveBeenCalledTimes(1);
    const payload = buildPayload(onSave.mock.calls[0]![0] as Draft[]);
    expect(payload.observations[0]).toMatchObject({ ref: 'o1', visibility: 'all_parties' });
    expect(payload.instructions[0]).toMatchObject({ ref: 'i1', observationRef: 'o1', issueNow: true, assignedProjectOrganisationId: 'po-2', visibility: 'all_parties', instructionType: 'defect_rectification', dueDate: '2026-12-01' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the form open, with everything typed, when the save fails', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('The server refused it'));
    const { onClose, user } = setup({ onSave });
    fill(screen.getByLabelText(/what you saw/i), 'Honeycombing at the base of column C4');
    await user.click(save());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/what you saw/i)).toHaveValue('Honeycombing at the base of column C4');
    expect(save()).toBeEnabled();
  });

  it('offers every audience, defaulting to all parties for both kinds of entry', async () => {
    const { user } = setup();
    const observationAudience = screen.getByLabelText(/who can see it/i);
    expect(observationAudience).toHaveDisplayValue(/all parties/i);
    expect(within(observationAudience).getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual(['internal', 'contractor', 'client', 'all_parties']);
    await user.click(screen.getByRole('button', { name: /add instruction/i }));
    const card = screen.getByText(/instruction i1/i).closest('div')!.parentElement!;
    expect(within(card).getByLabelText(/who can see it/i)).toHaveDisplayValue(/all parties/i);
  });

  it('lets only those who may issue an instruction issue it; others save a draft', () => {
    setup({ mayIssue: false, kinds: ['instruction'] });
    expect(screen.queryByRole('checkbox', { name: /issue to the contractor now/i })).toBeNull();
    expect(screen.getByText(/saved as a draft/i)).toBeInTheDocument();
  });

  it('offers only observations to the clerk of works and the contractor', () => {
    setup({ kinds: ['observation'] });
    expect(screen.getByRole('region', { name: /observations/i })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /instructions/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add instruction/i })).toBeNull();
  });

  it('lets a card be removed again', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: /add observation/i }));
    expect(screen.getAllByLabelText(/what you saw/i)).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /remove observation o2/i }));
    expect(screen.getAllByLabelText(/what you saw/i)).toHaveLength(1);
  });

  it('asks what the instruction is for and when it is due, and will not save without them', async () => {
    const { onSave, user } = setup({ kinds: ['instruction'] });
    fill(screen.getByPlaceholderText(/a short title/i), 'Repair column C4');
    fill(screen.getByLabelText(/what the contractor must do/i), 'Break out and repair the concrete');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/choose what the instruction is for/i);
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'defect_rectification');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/give the instruction a deadline/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('offers the nine types, with no category', () => {
    setup({ kinds: ['instruction'] });
    const options = within(screen.getByLabelText(/what is it for/i)).getAllByRole('option').map((option) => option.getAttribute('value'));
    expect(options).toEqual(['', 'defect_rectification', 'design_clarification', 'design_change', 'hse_compliance', 'quality_testing', 'work_sequence', 'suspension_hold', 'site_logistics', 'statutory_compliance']);
    expect(screen.queryByLabelText(/^category/i)).toBeNull();
  });

  it('lets the type suggest the priority and the BOQ flag, which can still be changed', async () => {
    const { onSave, user } = setup({ kinds: ['instruction'] });
    expect(screen.getByLabelText(/priority/i)).toHaveDisplayValue(/automatic \(medium\)/i);
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'hse_compliance');
    expect(screen.getByLabelText(/priority/i)).toHaveDisplayValue(/automatic \(high\)/i);
    expect(screen.getByRole('checkbox', { name: /affects the boq/i })).not.toBeChecked();
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'design_change');
    expect(screen.getByRole('checkbox', { name: /affects the boq/i })).toBeChecked();
    fill(screen.getByPlaceholderText(/a short title/i), 'Increase the slab thickness');
    fill(screen.getByLabelText(/what the contractor must do/i), 'Increase the slab thickness to 200 mm');
    fill(screen.getByLabelText(/deadline/i), '2026-12-15');
    await user.click(save());
    expect(buildPayload(onSave.mock.calls[0]![0] as Draft[]).instructions[0]).toMatchObject({ instructionType: 'design_change', affectsBoq: true, dueDate: '2026-12-15' });
  });

  it('lets the author switch the BOQ flag off again', async () => {
    const { onSave, user } = setup({ kinds: ['instruction'] });
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'design_change');
    await user.click(screen.getByRole('checkbox', { name: /affects the boq/i }));
    fill(screen.getByPlaceholderText(/a short title/i), 'Minor detail change');
    fill(screen.getByLabelText(/what the contractor must do/i), 'Use the revised detail');
    fill(screen.getByLabelText(/deadline/i), '2026-12-15');
    await user.click(save());
    expect(buildPayload(onSave.mock.calls[0]![0] as Draft[]).instructions[0]).toMatchObject({ affectsBoq: false });
  });
});
