import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SimEntryForm } from '@/components/sim/SimEntryForm';
import { buildPayload, type Draft, type ItemKind } from '@/lib/sim';
import type { ProjectOrganisation } from '@/types/api';

// A slow computer (a dev server running in another window, say) must never turn into a false failure.
vi.setConfig({ testTimeout: 30_000 });

/** Sets a field in one step. Typing a sentence key by key re-renders the whole form for every key, which is slow when the machine is busy. */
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
      kinds={over.kinds ?? ['observation', 'defect', 'instruction']}
      mayIssue={over.mayIssue ?? true}
      disciplines={[{ id: 'd-1', key: 'civil_structural', name: 'Civil / Structural' }] as never}
      organisations={organisations}
      onSave={onSave}
      onClose={onClose}
    />,
  );
  return { onSave: onSave as ReturnType<typeof vi.fn>, onClose, user: userEvent.setup({ delay: null }) };
}

const save = () => screen.getByRole('button', { name: /save to the sim page/i });

describe('the SIM entry form', () => {
  it('opens on a page for this visit, with one empty observation ready to fill', () => {
    setup();
    expect(screen.getByText(/add to the sim page: sv-0004/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/what you saw/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing to save yet/i)).toBeInTheDocument();
  });

  it('will not save when nothing has been written', async () => {
    const { onSave, user } = setup();
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/add at least one observation, defect or instruction/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('says what is wrong with an unfinished card and keeps the others out of it', async () => {
    const { onSave, user } = setup();
    await user.click(screen.getByRole('button', { name: /add defect/i }));
    fill(screen.getByPlaceholderText(/a short title/i), 'Cracked slab');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/describe the defect/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('counts what will be saved, as the cards are filled in', async () => {
    const { user } = setup();
    fill(screen.getByLabelText(/what you saw/i), 'Honeycombing at the base of column C4');
    expect(screen.getByText(/will save: 1 observation\./i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add observation/i }));
    expect(screen.getByText(/will save: 1 observation\./i)).toBeInTheDocument(); // the new card is still empty
  });

  it('saves an observation, a defect raised from it and an instruction answering it, linked, in one go', async () => {
    const { onSave, onClose, user } = setup();
    fill(screen.getByLabelText(/what you saw/i), 'Honeycombing at the base of column C4');

    await user.click(screen.getByRole('button', { name: /add defect/i }));
    fill(screen.getByPlaceholderText(/a short title/i), 'Honeycombing on C4');
    const defectCard = screen.getByText(/defect d1/i).closest('div')!.parentElement!;
    fill(within(defectCard).getByLabelText(/^description/i), 'Voids at the base of the column');
    await user.selectOptions(within(defectCard).getByLabelText(/arising from/i), 'o1');

    await user.click(screen.getByRole('button', { name: /add instruction/i }));
    const instructionCard = screen.getByText(/instruction i1/i).closest('div')!.parentElement!;
    fill(within(instructionCard).getByPlaceholderText(/a short title/i), 'Repair column C4');
    fill(within(instructionCard).getByLabelText(/what the contractor must do/i), 'Break out and repair the concrete');
    await user.selectOptions(within(instructionCard).getByLabelText(/arising from/i), 'o1');
    await user.click(within(instructionCard).getByRole('checkbox', { name: /d1: honeycombing on c4/i }));
    await user.click(within(instructionCard).getByRole('checkbox', { name: /issue to the contractor now/i }));
    await user.selectOptions(within(instructionCard).getByLabelText(/^for$/i), 'po-2');

    expect(screen.getByText(/will save: 1 observation, 1 defect, 1 instruction\./i)).toBeInTheDocument();
    await user.click(save());

    expect(onSave).toHaveBeenCalledTimes(1);
    const payload = buildPayload(onSave.mock.calls[0]![0] as Draft[]);
    expect(payload.observations[0]).toMatchObject({ ref: 'o1', visibility: 'all_parties' });
    expect(payload.defects[0]).toMatchObject({ ref: 'd1', observationRef: 'o1', visibility: 'all_parties' });
    expect(payload.instructions[0]).toMatchObject({ ref: 'i1', observationRef: 'o1', defectRefs: ['d1'], issueNow: true, assignedProjectOrganisationId: 'po-2', visibility: 'contractor' });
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
    expect(save()).toBeEnabled(); // and it can be tried again
  });

  it('starts a health and safety defect as high priority unless a severity is chosen', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: /add defect/i }));
    const card = screen.getByText(/defect d1/i).closest('div')!.parentElement!;
    expect(within(card).getByLabelText(/severity/i)).toHaveDisplayValue('Automatic (Medium)');
    await user.selectOptions(within(card).getByLabelText(/^category/i), 'health_safety');
    expect(within(card).getByLabelText(/severity/i)).toHaveDisplayValue('Automatic (High)');
  });

  it('offers every audience, defaulting to all parties for what was seen and the contractor for an instruction', async () => {
    const { user } = setup();
    const observationAudience = screen.getByLabelText(/who can see it/i);
    expect(observationAudience).toHaveDisplayValue(/all parties/i);
    expect(within(observationAudience).getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual(['internal', 'contractor', 'client', 'all_parties']);
    await user.click(screen.getByRole('button', { name: /add instruction/i }));
    const card = screen.getByText(/instruction i1/i).closest('div')!.parentElement!;
    expect(within(card).getByLabelText(/who can see it/i)).toHaveDisplayValue(/contractor & plenG/i);
  });

  it('lets only those who may issue an instruction issue it; others save a draft', async () => {
    setup({ mayIssue: false, kinds: ['instruction'] });
    expect(screen.queryByRole('checkbox', { name: /issue to the contractor now/i })).toBeNull();
    expect(screen.getByText(/saved as a draft/i)).toBeInTheDocument();
    fill(screen.getByPlaceholderText(/a short title/i), 'Repair column C4');
    expect(screen.getByText(/saved as a draft/i)).toBeInTheDocument();
  });

  it('offers only the kinds of entry this role may write', () => {
    setup({ kinds: ['observation', 'defect'] });
    expect(screen.getByRole('region', { name: /observations/i })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /defects/i })).toBeInTheDocument();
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

  it('flags a card as affecting the BOQ', async () => {
    const { onSave, user } = setup();
    fill(screen.getByLabelText(/what you saw/i), 'Extra excavation needed at grid C');
    await user.click(screen.getByRole('checkbox', { name: /affects the boq/i }));
    await user.click(save());
    expect(buildPayload(onSave.mock.calls[0]![0] as Draft[]).observations[0]).toMatchObject({ affectsBoq: true });
  });
});
