import { describe, expect, it } from 'vitest';

import {
  allowedKinds,
  applyTypeValue,
  defaultDeadline,
  filledLines,
  hasOwnType,
  isBlank,
  lineProblem,
  mergeEntries,
  newLine,
  toInstructionForm,
  toObservationForm,
  toSuggestionForm,
  typeValueOf,
  withTrailingBlank,
  withoutMiddleBlanks,
  type LineRules,
  type SaveContext,
} from '@/lib/sim-lines';
import type { Observation, SiteInstruction, Suggestion } from '@/types/view';

const rules: LineRules = { allowed: ['observation', 'instruction', 'suggestion'], defaultDisciplineId: 'd-arch', onBehalf: false };
const context: SaveContext = { visitId: 'v1', onBehalf: false, contractorId: 'po1' };
const file = (name: string) => new File(['x'], name, { type: 'image/png' });

describe('a new line', () => {
  it('starts as an observation, with the writer\'s own discipline and a deadline five days on', () => {
    const line = newLine(rules);
    expect(line).toMatchObject({ kind: 'observation', disciplineId: 'd-arch', text: '', instructionType: '' });
    expect(isBlank(line)).toBe(true);
  });

  it('starts as a suggestion for someone who may write nothing else', () => {
    expect(newLine({ ...rules, allowed: ['suggestion'] }).kind).toBe('suggestion');
  });

  it('gives each line its own id', () => {
    expect(newLine(rules).id).not.toBe(newLine(rules).id);
  });

  it('puts the deadline five days after the given day, across a month end', () => {
    expect(defaultDeadline(new Date(2026, 10, 28))).toBe('2026-12-03');
  });

  it('is not blank once there is text or a file', () => {
    expect(isBlank({ ...newLine(rules), text: '  ' })).toBe(true);
    expect(isBlank({ ...newLine(rules), text: 'x' })).toBe(false);
    expect(isBlank({ ...newLine(rules), sketches: [file('a.png')] })).toBe(false);
    expect(isBlank({ ...newLine(rules), photos: [file('a.png')] })).toBe(false);
  });
});

describe('the one dropdown', () => {
  it('reads an observation, a suggestion and each kind of instruction', () => {
    expect(typeValueOf({ kind: 'observation', instructionType: '' })).toBe('observation');
    expect(typeValueOf({ kind: 'suggestion', instructionType: '' })).toBe('suggestion');
    expect(typeValueOf({ kind: 'instruction', instructionType: 'design_change' })).toBe('instruction:design_change');
    expect(typeValueOf({ kind: 'instruction', instructionType: '' })).toBe('instruction:');
  });

  it('turns a chosen value into a kind, and a kind of instruction into its type', () => {
    expect(applyTypeValue('observation')).toEqual({ kind: 'observation', instructionType: '', typeOther: false });
    expect(applyTypeValue('instruction:hse_compliance')).toEqual({ kind: 'instruction', instructionType: 'hse_compliance', typeOther: false });
    expect(applyTypeValue('instruction:')).toEqual({ kind: 'instruction', instructionType: '', typeOther: false });
    // "Other": the person writes what it is for.
    expect(applyTypeValue('instruction:__other__')).toEqual({ kind: 'instruction', instructionType: '', typeOther: true });
  });

  it('changes nothing for a value it does not know', () => {
    expect(applyTypeValue('instruction:made_up')).toBeNull();
    expect(applyTypeValue('whatever')).toBeNull();
  });
});

describe('a type of the person\'s own', () => {
  it('shows as Other while it is empty or not one of the known types, and as the type once it is known', () => {
    expect(typeValueOf({ kind: 'instruction', instructionType: '', typeOther: true })).toBe('instruction:__other__');
    expect(typeValueOf({ kind: 'instruction', instructionType: 'Procurement of materials' })).toBe('instruction:__other__');
    expect(typeValueOf({ kind: 'instruction', instructionType: 'design_change' })).toBe('instruction:design_change');
    expect(hasOwnType({ instructionType: '', typeOther: false })).toBe(false);
  });

  it('must be written, and be at least two letters', () => {
    const rules = { allowed: ['observation', 'suggestion', 'instruction'] as ('observation' | 'suggestion' | 'instruction')[], onBehalf: false, defaultDisciplineId: '' };
    const base = { ...newLine(rules), kind: 'instruction' as const, text: 'Replace the cracked lintel', typeOther: true };
    expect(lineProblem({ ...base, instructionType: '' }, rules)).toBe('Write what the instruction is for.');
    expect(lineProblem({ ...base, instructionType: 'x' }, rules)).toMatch(/at least two letters/);
    expect(lineProblem({ ...base, instructionType: 'Procurement' }, rules)).toBeNull();
  });
});

describe('what stops a line being saved', () => {
  const line = (over = {}) => ({ ...newLine(rules), text: 'Honeycombing at C4', ...over });

  it('is nothing for a good observation', () => {
    expect(lineProblem(line(), rules)).toBeNull();
  });

  it('asks for the words, in the words of the kind', () => {
    expect(lineProblem(line({ text: 'ab' }), rules)).toBe('Describe what you saw.');
    expect(lineProblem(line({ kind: 'suggestion', text: 'ab' }), rules)).toBe('Describe your suggestion.');
    expect(lineProblem(line({ kind: 'instruction', text: 'ab' }), rules)).toBe('Write the instruction.');
  });

  it('asks an instruction for what it is for, and for a deadline', () => {
    expect(lineProblem(line({ kind: 'instruction' }), rules)).toBe('Choose what the instruction is for.');
    expect(lineProblem(line({ kind: 'instruction', instructionType: 'design_change', deadline: '' }), rules)).toBe('Choose a deadline.');
    expect(lineProblem(line({ kind: 'instruction', instructionType: 'design_change', deadline: '2026-12-01' }), rules)).toBeNull();
  });

  it('asks PLENG for whose suggestion it is, and a client for nothing of the kind', () => {
    const pleng = { ...rules, onBehalf: true };
    expect(lineProblem(line({ kind: 'suggestion' }), pleng)).toBe('Say whose suggestion this is.');
    expect(lineProblem(line({ kind: 'suggestion', onBehalfOfName: 'Mrs Kamau' }), pleng)).toBeNull();
    expect(lineProblem(line({ kind: 'suggestion' }), rules)).toBeNull();
  });

  it('refuses a kind the person may not write', () => {
    expect(lineProblem(line(), { allowed: ['suggestion'], onBehalf: false })).toBe('You cannot write this kind of entry here.');
  });
});

describe('the empty line at the end', () => {
  it('is added when the last line has something on it, and not when it is already empty', () => {
    const typed = [{ ...newLine(rules), text: 'one' }];
    const grown = withTrailingBlank(typed, rules);
    expect(grown).toHaveLength(2);
    expect(isBlank(grown[1]!)).toBe(true);
    expect(withTrailingBlank(grown, rules)).toBe(grown);
  });

  it('removes emptied lines from the middle but keeps the last', () => {
    const [a, b, c] = [{ ...newLine(rules), text: 'a' }, newLine(rules), { ...newLine(rules), text: 'c' }];
    const last = newLine(rules);
    const tidy = withoutMiddleBlanks([a, b, c, last]);
    expect(tidy.map((line) => line.id)).toEqual([a.id, c.id, last.id]);
  });

  it('lists only the lines that have something on them', () => {
    expect(filledLines([{ ...newLine(rules), text: 'a' }, newLine(rules)])).toHaveLength(1);
  });
});

describe('turning a line into what is saved', () => {
  it('makes an observation from the text, the discipline, the place, the visit, and its photos and sketches together', () => {
    const line = { ...newLine(rules), text: '  Honeycombing  ', locationText: 'Column C4', photos: [file('p.png')], sketches: [file('s.png')] };
    const form = toObservationForm(line, context);
    expect(form).toMatchObject({ description: 'Honeycombing', disciplineId: 'd-arch', locationText: 'Column C4', siteVisitId: 'v1' });
    expect(form.photos?.map((f) => f.name)).toEqual(['p.png', 's.png']);
  });

  it('leaves out what is empty', () => {
    const form = toObservationForm({ ...newLine(rules), text: 'x y z' }, context);
    expect(form).not.toHaveProperty('locationText');
    expect(form).not.toHaveProperty('photos');
  });

  it('makes a suggestion for the client only when PLENG writes it', () => {
    const line = { ...newLine(rules), kind: 'suggestion' as const, text: 'Move the ramp', onBehalfOfName: ' Mrs Kamau ' };
    expect(toSuggestionForm(line, { ...context, onBehalf: true })).toMatchObject({ siteVisitId: 'v1', onBehalfOfName: 'Mrs Kamau' });
    expect(toSuggestionForm(line, context)).not.toHaveProperty('onBehalfOfName');
  });

  it('makes an instruction with its kind, deadline, the page\'s contractor and its sketches, as a draft or issued', () => {
    const line = { ...newLine(rules), kind: 'instruction' as const, instructionType: 'defect_rectification' as const, text: 'Repair C4', deadline: '2026-12-01', sketches: [file('s.png')], photos: [file('p.png')] };
    const draft = toInstructionForm(line, context, false);
    expect(draft).toMatchObject({ body: 'Repair C4', instructionType: 'defect_rectification', dueDate: '2026-12-01', siteVisitId: 'v1', assignedProjectOrganisationId: 'po1', issueImmediately: false });
    expect(draft.sketches?.map((f) => f.name)).toEqual(['s.png', 'p.png']);
    expect(toInstructionForm(line, context, true).issueImmediately).toBe(true);
    expect(draft).not.toHaveProperty('title');
  });

  it('lets a line name another contractor than the page\'s, and an observation it answers', () => {
    const line = { ...newLine(rules), kind: 'instruction' as const, instructionType: 'design_change' as const, text: 'Revise', organisationId: 'po2', observationId: 'o9', title: ' Revise slab ' };
    expect(toInstructionForm(line, context, false)).toMatchObject({ assignedProjectOrganisationId: 'po2', observationId: 'o9', title: 'Revise slab' });
  });
});

describe('who may write what', () => {
  it('offers all three to someone who may, while the inspection is open', () => {
    expect(allowedKinds({ observation: true, instruction: true, suggestion: true }, true)).toEqual(['observation', 'instruction', 'suggestion']);
  });

  it('offers only a suggestion once the inspection is closed', () => {
    expect(allowedKinds({ observation: true, instruction: true, suggestion: true }, false)).toEqual(['suggestion']);
  });

  it('offers a client a suggestion and a contractor nothing', () => {
    expect(allowedKinds({ observation: false, instruction: false, suggestion: true }, true)).toEqual(['suggestion']);
    expect(allowedKinds({ observation: false, instruction: false, suggestion: false }, true)).toEqual([]);
  });
});

describe('the saved entries as one list', () => {
  const person = { userId: 'u', fullName: 'A', role: 'consultant' };
  it('orders observations, instructions and suggestions by when they were written', () => {
    const obs = [{ id: 'o1', recordedAt: '2026-11-12T10:00:00Z', recordedBy: person }] as unknown as Observation[];
    const ins = [{ id: 'i1', createdAt: '2026-11-12T09:00:00Z', createdBy: person }] as unknown as SiteInstruction[];
    const sug = [{ id: 's1', recordedAt: '2026-11-12T11:00:00Z', recordedBy: person }] as unknown as Suggestion[];
    expect(mergeEntries(obs, ins, sug).map((item) => `${item.kind}:${item.id}`)).toEqual(['instruction:i1', 'observation:o1', 'suggestion:s1']);
  });

  it('keeps a stable order for entries written in the same instant', () => {
    const at = '2026-11-12T09:00:00Z';
    const obs = [{ id: 'b', recordedAt: at }, { id: 'a', recordedAt: at }] as unknown as Observation[];
    expect(mergeEntries(obs, [], []).map((item) => item.id)).toEqual(['a', 'b']);
  });
});
