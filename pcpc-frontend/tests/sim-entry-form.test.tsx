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
const disciplines = [
  { id: 'd-1', key: 'architecture', name: 'Architecture' },
  { id: 'd-2', key: 'civil_structural', name: 'Engineer (civil and structural)' },
] as never;

function setup(over: { kinds?: ItemKind[]; mayIssue?: boolean; defaultLocation?: string; onSave?: (drafts: Draft[]) => Promise<void> } = {}) {
  const onSave = over.onSave ?? vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(
    <SimEntryForm
      visitReference="SV-0004"
      {...(over.defaultLocation !== undefined ? { defaultLocation: over.defaultLocation } : {})}
      kinds={over.kinds ?? ['observation', 'instruction']}
      mayIssue={over.mayIssue ?? true}
      disciplines={disciplines}
      organisations={organisations}
      onSave={onSave}
      onClose={onClose}
    />,
  );
  return { onSave: onSave as ReturnType<typeof vi.fn>, onClose, user: userEvent.setup({ delay: null }) };
}

const save = () => screen.getByRole('button', { name: /save to the site instruction manual/i });
const another = () => screen.getByRole('button', { name: /save and add another/i });
const observationCard = () => screen.getByText(/observation o1/i).closest('div')!.parentElement!;
const instructionCard = () => screen.getByText(/instruction i1/i).closest('div')!.parentElement!;
const moreIn = (card: HTMLElement) => within(card).getByRole('button', { name: /more details/i });

describe('the entry form: an observation', () => {
  it('opens on the Site Instruction Manual page of this inspection, with one empty observation ready', () => {
    setup();
    expect(screen.getByText(/add to the site instruction manual: sv-0004/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/what did you see/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing to save yet/i)).toBeInTheDocument();
  });

  it('asks for what was seen, and for photos if there are any: nothing else is in the way', () => {
    setup({ kinds: ['observation'] });
    const card = observationCard();
    expect(within(card).getByLabelText(/what did you see/i)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /take photo/i })).toBeInTheDocument();
    expect(within(card).getByText(/a plain factual note/i)).toBeInTheDocument();
    for (const hidden of [/^location/i, /^who can see it/i, /^discipline$/i]) expect(within(card).queryByLabelText(hidden)).toBeNull();
    expect(within(card).queryByLabelText(/^category/i)).toBeNull();
    expect(within(card).queryByRole('checkbox', { name: /affects the boq/i })).toBeNull();
  });

  it('folds the location, the discipline and the audience away, and says on one line what they are', () => {
    setup({ kinds: ['observation'], defaultLocation: 'Level 3, grid B3' });
    expect(moreIn(observationCard())).toHaveTextContent('Shared with: All parties · Level 3, grid B3');
    expect(moreIn(observationCard())).toHaveAttribute('aria-expanded', 'false');
  });

  it('starts the location from the inspection\'s place, so it is not typed again for every note', async () => {
    const { user } = setup({ kinds: ['observation'], defaultLocation: 'Level 3' });
    await user.click(moreIn(observationCard()));
    expect(screen.getByLabelText(/^location/i)).toHaveValue('Level 3');
  });

  it('says "no location" when there is none, and follows what is typed', async () => {
    const { user } = setup({ kinds: ['observation'] });
    expect(moreIn(observationCard())).toHaveTextContent('no location');
    await user.click(moreIn(observationCard()));
    fill(screen.getByLabelText(/^location/i), 'East stair core');
    expect(moreIn(observationCard())).toHaveTextContent('East stair core');
  });

  it('tags the discipline with one tap, and takes it off with another', async () => {
    const { onSave, user } = setup({ kinds: ['observation'] });
    await user.click(moreIn(observationCard()));
    const chip = screen.getByRole('button', { name: 'Architecture' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await user.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(moreIn(observationCard())).toHaveTextContent('Architecture');
    await user.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'Engineer (civil and structural)' }));
    fill(screen.getByLabelText(/what did you see/i), 'Honeycombing at the base of column C4');
    await user.click(save());
    expect(buildPayload(onSave.mock.calls[0]![0] as Draft[]).observations[0]).toMatchObject({ disciplineKey: 'civil_structural' });
  });

  it('is shared with every party by default, and offers the other audiences when asked', async () => {
    const { user } = setup({ kinds: ['observation'] });
    await user.click(moreIn(observationCard()));
    const audience = screen.getByLabelText(/who can see it/i);
    expect(audience).toHaveDisplayValue(/all parties/i);
    expect(within(audience).getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual(['internal', 'contractor', 'client', 'all_parties']);
    await user.selectOptions(audience, 'internal');
    expect(moreIn(observationCard())).toHaveTextContent('Shared with: PLENG only');
  });

  it('is saved with just what was seen: the place is the inspection\'s and the audience everyone\'s', async () => {
    const { onSave, user } = setup({ kinds: ['observation'], defaultLocation: 'Level 3' });
    fill(screen.getByLabelText(/what did you see/i), 'Honeycombing at the base of column C4');
    await user.click(save());
    expect(buildPayload(onSave.mock.calls[0]![0] as Draft[]).observations).toEqual([{ ref: 'o1', description: 'Honeycombing at the base of column C4', locationText: 'Level 3', visibility: 'all_parties' }]);
  });

  it('does not count the pre-filled place as something written: nothing to save yet', () => {
    setup({ kinds: ['observation'], defaultLocation: 'Level 3' });
    expect(screen.getByText(/nothing to save yet/i)).toBeInTheDocument();
  });
});

describe('saving several in a row', () => {
  it('has Save and add another, which saves, stays open, and starts the next observation in the same place', async () => {
    const { onSave, onClose, user } = setup({ kinds: ['observation'], defaultLocation: 'Level 3' });
    fill(screen.getByLabelText(/what did you see/i), 'First note');
    await user.click(another());
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onClose).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(screen.getByLabelText(/what did you see/i)).toHaveValue(''));
    expect(moreIn(observationCard())).toHaveTextContent('Level 3');
    fill(screen.getByLabelText(/what did you see/i), 'Second note');
    await user.click(save());
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(buildPayload(onSave.mock.calls[1]![0] as Draft[]).observations[0]).toMatchObject({ description: 'Second note' });
  });

  it('keeps everything typed, and stays open, when saving and adding another fails', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('refused'));
    const { onClose, user } = setup({ kinds: ['observation'], onSave });
    fill(screen.getByLabelText(/what did you see/i), 'First note');
    await user.click(another());
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.getByLabelText(/what did you see/i)).toHaveValue('First note');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('the entry form: general', () => {
  it('offers observations and instructions, and no defects: a defect is an instruction now', () => {
    setup();
    expect(screen.getByRole('region', { name: /observations/i })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /instructions/i })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /defects/i })).toBeNull();
  });

  it('will not save when nothing has been written', async () => {
    const { onSave, user } = setup();
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/add at least one observation or instruction/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('counts what will be saved, as the cards are filled in', async () => {
    const { user } = setup();
    fill(screen.getByLabelText(/what did you see/i), 'Honeycombing at the base of column C4');
    expect(screen.getByText(/will save: 1 observation\./i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add observation/i }));
    expect(screen.getByText(/will save: 1 observation\./i)).toBeInTheDocument();
  });

  it('keeps the form open, with everything typed, when the save fails', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('The server refused it'));
    const { onClose, user } = setup({ onSave });
    fill(screen.getByLabelText(/what did you see/i), 'Honeycombing at the base of column C4');
    await user.click(save());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/what did you see/i)).toHaveValue('Honeycombing at the base of column C4');
    expect(save()).toBeEnabled();
  });

  it('offers only observations to the clerk of works and the contractor', () => {
    setup({ kinds: ['observation'] });
    expect(screen.queryByRole('region', { name: /instructions/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add instruction/i })).toBeNull();
  });

  it('lets a card be removed again', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: /add observation/i }));
    expect(screen.getAllByLabelText(/what did you see/i)).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /remove observation o2/i }));
    expect(screen.getAllByLabelText(/what did you see/i)).toHaveLength(1);
  });
});

describe('the entry form: an instruction', () => {
  it('asks for what it is for, what to do and when, and no priority, category or title', async () => {
    setup({ kinds: ['instruction'] });
    const card = instructionCard();
    expect(within(card).getByLabelText(/what is it for/i)).toBeInTheDocument();
    expect(within(card).getByLabelText(/what the contractor must do/i)).toBeInTheDocument();
    expect(within(card).getByLabelText(/deadline/i)).toBeInTheDocument();
    expect(within(card).queryByLabelText(/priority/i)).toBeNull();
    expect(within(card).queryByLabelText(/^category/i)).toBeNull();
    expect(within(card).queryByLabelText(/title/i)).toBeNull();
  });

  it('keeps the title, who it is for, the discipline and the audience under More details', async () => {
    const { user } = setup({ kinds: ['instruction'] });
    expect(moreIn(instructionCard())).toHaveTextContent('Shared with: All parties');
    await user.click(moreIn(instructionCard()));
    expect(screen.getByLabelText(/title \(optional\)/i)).not.toBeRequired();
    expect(screen.getByLabelText(/^for$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Architecture' })).toBeInTheDocument();
    expect(screen.getByLabelText(/who can see it/i)).toHaveDisplayValue(/all parties/i);
  });

  it('offers the nine types', () => {
    setup({ kinds: ['instruction'] });
    const options = within(screen.getByLabelText(/what is it for/i)).getAllByRole('option').map((option) => option.getAttribute('value'));
    expect(options).toEqual(['', 'defect_rectification', 'design_clarification', 'design_change', 'hse_compliance', 'quality_testing', 'work_sequence', 'suspension_hold', 'site_logistics', 'statutory_compliance']);
  });

  it('asks what the instruction is for and when it is due, and will not save without them', async () => {
    const { onSave, user } = setup({ kinds: ['instruction'] });
    fill(screen.getByLabelText(/what the contractor must do/i), 'Break out and repair the concrete');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/choose what the instruction is for/i);
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'defect_rectification');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/give the instruction a deadline/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('lets the type suggest the BOQ flag, which can still be changed', async () => {
    const { onSave, user } = setup({ kinds: ['instruction'] });
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'hse_compliance');
    expect(screen.getByRole('checkbox', { name: /affects the boq/i })).not.toBeChecked();
    await user.selectOptions(screen.getByLabelText(/what is it for/i), 'design_change');
    expect(screen.getByRole('checkbox', { name: /affects the boq/i })).toBeChecked();
    fill(screen.getByLabelText(/what the contractor must do/i), 'Increase the slab thickness to 200 mm');
    fill(screen.getByLabelText(/deadline/i), '2026-12-15');
    await user.click(save());
    const sent = buildPayload(onSave.mock.calls[0]![0] as Draft[]).instructions[0]!;
    expect(sent).toMatchObject({ instructionType: 'design_change', affectsBoq: true, dueDate: '2026-12-15' });
    expect(sent).not.toHaveProperty('title');
    expect(sent).not.toHaveProperty('priority');
  });

  it('saves an observation and an instruction answering it, linked, in one go', async () => {
    const { onSave, onClose, user } = setup();
    fill(screen.getByLabelText(/what did you see/i), 'Honeycombing at the base of column C4');
    await user.click(screen.getByRole('button', { name: /add instruction/i }));
    const card = instructionCard();
    fill(within(card).getByLabelText(/what the contractor must do/i), 'Break out and repair the concrete');
    await user.selectOptions(within(card).getByLabelText(/what is it for/i), 'defect_rectification');
    fill(within(card).getByLabelText(/deadline/i), '2026-12-01');
    await user.click(moreIn(card));
    await user.selectOptions(screen.getByLabelText(/arising from/i), 'o1');
    await user.selectOptions(screen.getByLabelText(/^for$/i), 'po-2');
    await user.click(within(card).getByRole('checkbox', { name: /issue to the contractor now/i }));
    expect(screen.getByText(/will save: 1 observation, 1 instruction\./i)).toBeInTheDocument();
    await user.click(save());

    expect(onSave).toHaveBeenCalledTimes(1);
    const payload = buildPayload(onSave.mock.calls[0]![0] as Draft[]);
    expect(payload.observations[0]).toMatchObject({ ref: 'o1', visibility: 'all_parties' });
    expect(payload.instructions[0]).toMatchObject({ ref: 'i1', observationRef: 'o1', issueNow: true, assignedProjectOrganisationId: 'po-2', visibility: 'all_parties', instructionType: 'defect_rectification', dueDate: '2026-12-01' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lets only those who may issue an instruction issue it; others save a draft', () => {
    setup({ mayIssue: false, kinds: ['instruction'] });
    expect(screen.queryByRole('checkbox', { name: /issue to the contractor now/i })).toBeNull();
    expect(screen.getByText(/saved as a draft/i)).toBeInTheDocument();
  });
});
