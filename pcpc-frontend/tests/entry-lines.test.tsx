import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EntryLines, type EntryActions } from '@/components/sim/EntryLines';
import { newLine, type LineRules } from '@/lib/sim-lines';
import { createMemoryStore, toStoredFiles, toStoredMeta } from '@/lib/sim-lines-store';
import type { ProjectOrganisation } from '@/types/api';
import type { Discipline } from '@/types/view';

vi.setConfig({ testTimeout: 30_000 });
vi.mock('@/components/ui/SketchPad', () => ({
  SketchPad: ({ onDone, onCancel }: { onDone: (file: File) => void; onCancel: () => void }) => (
    <div role="dialog" aria-label="Sketch">
      <button type="button" onClick={() => onDone(new File(['png'], 'sketch-1.png', { type: 'image/png' }))}>Finish sketch</button>
      <button type="button" onClick={onCancel}>Cancel sketch</button>
    </div>
  ),
}));

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});

const ALL: LineRules = { allowed: ['observation', 'instruction', 'suggestion'], defaultDisciplineId: 'd1', onBehalf: true };
const DISCIPLINES = [{ id: 'd1', code: 'ARC', name: 'Architecture' }] as Discipline[];
const ONE = [{ id: 'po1', organisationName: 'Kijani Builders', projectRole: 'contractor' }] as ProjectOrganisation[];
const TWO = [...ONE, { id: 'po2', organisationName: 'Mwangi Civil', projectRole: 'contractor' }] as ProjectOrganisation[];

function setup(over: Partial<React.ComponentProps<typeof EntryLines>> = {}, actionOver: Partial<EntryActions> = {}) {
  const actions: EntryActions = {
    observation: vi.fn().mockResolvedValue(undefined),
    suggestion: vi.fn().mockResolvedValue(undefined),
    instruction: vi.fn().mockResolvedValue(undefined),
    ...actionOver,
  };
  const onIssued = vi.fn();
  const store = createMemoryStore();
  render(
    <EntryLines pageKey="u1:v1" visitId="v1" rules={ALL} disciplines={DISCIPLINES} observations={[]} contractors={ONE} savedCount={2} canIssue actions={actions} onIssued={onIssued} store={store} {...over} />,
  );
  return { actions, onIssued, store, user: userEvent.setup({ delay: null }) };
}

const lines = () => screen.getAllByTestId('entry-line');
const text = (n: number) => screen.getByLabelText(`Text of entry ${n}`);

describe('the lines', () => {
  it('always has an empty line waiting, numbered after what is already saved, and adds the next as soon as one is typed in', async () => {
    const { user } = setup();
    expect(lines()).toHaveLength(1);
    expect(screen.getByText('3.')).toBeInTheDocument();
    await user.type(text(3), 'Honeycombing at C4');
    expect(lines()).toHaveLength(2);
    expect(screen.getByText('4.')).toBeInTheDocument();
  });

  it('offers every kind to someone who may write them all, and only a suggestion to a client', () => {
    setup();
    const options = within(screen.getByLabelText('Kind of entry 3')).getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(expect.arrayContaining(['Observation', 'Suggestion', 'Defect rectification', 'Design change']));
  });

  it('offers a client only Suggestion, and a closed inspection the same', () => {
    setup({ rules: { ...ALL, allowed: ['suggestion'], onBehalf: false } });
    expect(within(screen.getByLabelText('Kind of entry 3')).getAllByRole('option').map((option) => option.textContent)).toEqual(['Suggestion']);
  });

  it('shows nothing at all to someone who may write nothing', () => {
    setup({ rules: { ...ALL, allowed: [] } });
    expect(screen.queryByTestId('entry-line')).toBeNull();
  });

  it('shows the deadline only for an instruction, and whose suggestion it is only for PLENG writing a suggestion', async () => {
    const { user } = setup();
    expect(screen.queryByLabelText('Deadline')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Kind of entry 3'), 'instruction:design_change');
    expect(screen.getByLabelText('Deadline')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Kind of entry 3'), 'suggestion');
    expect(screen.queryByLabelText('Deadline')).toBeNull();
    expect(screen.getByLabelText('For')).toBeInTheDocument();
  });

  it('keeps an attached sketch on its line, and takes it off again', async () => {
    const { user } = setup();
    await user.type(text(3), 'Crack in the wall');
    await user.click(screen.getAllByRole('button', { name: 'Add sketch' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Finish sketch' }));
    expect(screen.getByAltText('Attached: sketch-1.png')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove sketch-1.png' }));
    expect(screen.queryByAltText('Attached: sketch-1.png')).toBeNull();
  });

  it('keeps the rarely used parts under More', async () => {
    const { user } = setup();
    await user.type(text(3), 'Crack in the wall');
    expect(screen.queryByLabelText('Discipline')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^more/i }));
    expect(screen.getByLabelText('Discipline')).toHaveValue('d1');
  });
});

describe('saving', () => {
  it('saves an observation with its visit and the writer\'s discipline, and the line goes', async () => {
    const { user, actions } = setup();
    await user.type(text(3), 'Honeycombing at C4');
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    await waitFor(() => expect(actions.observation).toHaveBeenCalledTimes(1));
    expect(actions.observation).toHaveBeenCalledWith(expect.objectContaining({ description: 'Honeycombing at C4', disciplineId: 'd1', siteVisitId: 'v1' }));
    expect(await screen.findByText('1 entry saved.')).toBeInTheDocument();
    expect(text(3)).toHaveValue('');
  });

  it('saves every line in the order written, an instruction as a draft with the page\'s contractor and no email window', async () => {
    const order: string[] = [];
    const { user, actions } = setup({}, {
      observation: vi.fn(async () => void order.push('observation')),
      instruction: vi.fn(async () => void order.push('instruction')),
    });
    await user.type(text(3), 'Honeycombing at C4');
    await user.selectOptions(screen.getByLabelText('Kind of entry 4'), 'instruction:defect_rectification');
    await user.type(text(4), 'Repair column C4');
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    await waitFor(() => expect(order).toEqual(['observation', 'instruction']));
    expect(actions.instruction).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'Repair column C4', instructionType: 'defect_rectification', assignedProjectOrganisationId: 'po1', issueImmediately: false }),
      expect.objectContaining({ announce: false }),
    );
    expect(await screen.findByText('2 entries saved.')).toBeInTheDocument();
  });

  it('offers Save and issue only to those who issue, and only with an instruction on the page', async () => {
    const issuer = setup();
    await issuer.user.type(text(3), 'Honeycombing at C4');
    expect(screen.queryByRole('button', { name: 'Save and issue instructions' })).toBeNull();
    await issuer.user.selectOptions(screen.getByLabelText('Kind of entry 3'), 'instruction:design_change');
    expect(screen.getByRole('button', { name: 'Save and issue instructions' })).toBeInTheDocument();
  });

  it('does not offer Save and issue to someone who may not issue', async () => {
    const { user } = setup({ canIssue: false });
    await user.selectOptions(screen.getByLabelText('Kind of entry 3'), 'instruction:design_change');
    await user.type(text(3), 'Revise the slab');
    expect(screen.queryByRole('button', { name: 'Save and issue instructions' })).toBeNull();
  });

  it('issues the instructions when asked, and passes on which were issued', async () => {
    const { user, actions, onIssued } = setup({}, {
      instruction: vi.fn(async (_form, options) => options.onIssued({ id: 'i9', reference: 'INS-0009' })),
    });
    await user.selectOptions(screen.getByLabelText('Kind of entry 3'), 'instruction:design_change');
    await user.type(text(3), 'Revise the slab');
    await user.click(screen.getByRole('button', { name: 'Save and issue instructions' }));
    await waitFor(() => expect(onIssued).toHaveBeenCalledWith({ id: 'i9', reference: 'INS-0009' }));
    expect(actions.instruction).toHaveBeenCalledWith(expect.objectContaining({ issueImmediately: true }), expect.anything());
  });

  it('keeps a line that fails, with the reason, and goes on with the others', async () => {
    const { user, actions } = setup({}, { observation: vi.fn().mockRejectedValueOnce(new Error('The server is busy')).mockResolvedValue(undefined) });
    await user.type(text(3), 'First finding');
    await user.type(text(4), 'Second finding');
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    expect(await screen.findByText(/1 saved, 1 not saved/)).toBeInTheDocument();
    expect(actions.observation).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('alert')).toHaveTextContent(/^Not saved: /);
    expect(text(3)).toHaveValue('First finding');
  });

  it('says what is missing instead of saving an instruction without a kind', async () => {
    const { user, actions } = setup();
    await user.selectOptions(screen.getByLabelText('Kind of entry 3'), 'instruction:');
    await user.type(text(3), 'Do something about it');
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved: Choose what the instruction is for.');
    expect(actions.instruction).not.toHaveBeenCalled();
  });

  it('sends a sketch with its line', async () => {
    const { user, actions } = setup();
    await user.type(text(3), 'Crack in the wall');
    await user.click(screen.getAllByRole('button', { name: 'Add sketch' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Finish sketch' }));
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    await waitFor(() => expect(actions.observation).toHaveBeenCalled());
    expect((actions.observation as ReturnType<typeof vi.fn>).mock.calls[0]![0].photos.map((file: File) => file.name)).toEqual(['sketch-1.png']);
  });

  it('asks PLENG for whose suggestion it is before saving one', async () => {
    const { user, actions } = setup();
    await user.selectOptions(screen.getByLabelText('Kind of entry 3'), 'suggestion');
    await user.type(text(3), 'Move the ramp');
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved: Say whose suggestion this is.');
    await user.type(screen.getByLabelText('For'), 'Mrs Kamau');
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    await waitFor(() => expect(actions.suggestion).toHaveBeenCalledWith(expect.objectContaining({ description: 'Move the ramp', onBehalfOfName: 'Mrs Kamau', siteVisitId: 'v1' })));
  });
});

describe('several contractors', () => {
  it('asks once, above the lines, which contractor the instructions go to, and sends that choice', async () => {
    const { user, actions } = setup({ contractors: TWO });
    await user.selectOptions(screen.getByLabelText('Instructions on this page go to'), 'po2');
    await user.selectOptions(screen.getByLabelText('Kind of entry 3'), 'instruction:design_change');
    await user.type(text(3), 'Revise the slab');
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    await waitFor(() => expect(actions.instruction).toHaveBeenCalledWith(expect.objectContaining({ assignedProjectOrganisationId: 'po2' }), expect.anything()));
  });

  it('does not ask when there is one contractor', () => {
    setup();
    expect(screen.queryByLabelText('Instructions on this page go to')).toBeNull();
  });
});

describe('keeping what is typed', () => {
  it('writes the line to the browser\'s storage, and removes it once it is saved', async () => {
    const { user, store } = setup();
    await user.type(text(3), 'Honeycombing at C4');
    await waitFor(async () => expect((await store.list('u1:v1'))[0]?.meta.text).toBe('Honeycombing at C4'));
    await user.click(screen.getByRole('button', { name: /^save( instructions as drafts)?$/i }));
    await waitFor(async () => expect(await store.list('u1:v1')).toEqual([]));
  });

  it('gives back what was typed before the page was left, with its files, and says so', async () => {
    const store = createMemoryStore();
    const line = { ...newLine(ALL), text: 'From last time', sketches: [new File(['x'], 'old-sketch.png', { type: 'image/png' })] };
    await store.putMeta('u1:v1', toStoredMeta(line, 0));
    await store.putFiles('u1:v1', line.id, toStoredFiles(line));
    render(<EntryLines pageKey="u1:v1" visitId="v1" rules={ALL} disciplines={DISCIPLINES} observations={[]} contractors={ONE} savedCount={0} canIssue actions={{ observation: vi.fn(), suggestion: vi.fn(), instruction: vi.fn() }} onIssued={vi.fn()} store={store} />);
    expect(await screen.findByDisplayValue('From last time')).toBeInTheDocument();
    expect(screen.getByAltText('Attached: old-sketch.png')).toBeInTheDocument();
    expect(screen.getByText(/1 unsaved entry was kept/)).toBeInTheDocument();
  });

  it('keeps one person\'s page apart from another\'s', async () => {
    const store = createMemoryStore();
    await store.putMeta('someone-else:v1', toStoredMeta({ ...newLine(ALL), text: 'Not yours' }, 0));
    render(<EntryLines pageKey="u1:v1" visitId="v1" rules={ALL} disciplines={DISCIPLINES} observations={[]} contractors={ONE} savedCount={0} canIssue actions={{ observation: vi.fn(), suggestion: vi.fn(), instruction: vi.fn() }} onIssued={vi.fn()} store={store} />);
    await waitFor(() => expect(lines()).toHaveLength(1));
    expect(screen.queryByDisplayValue('Not yours')).toBeNull();
  });
});
