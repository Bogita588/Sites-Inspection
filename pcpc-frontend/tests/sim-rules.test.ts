import { describe, expect, it } from 'vitest';

import {
  buildPayload,
  defaultAffectsBoq,
  describeSaved,
  draftProblem,
  draftProblems,
  draftsToSave,
  isEmptyDraft,
  newDraft,
  orderPageFiles,
  uploadsFor,
  writableKinds,
  type Draft,
  type InstructionDraft,
  type ObservationDraft,
} from '@/lib/sim';
import type { ApiAttachment, Membership, Session, SimSaveResult } from '@/types/api';

const observation = (over: Partial<ObservationDraft> = {}): ObservationDraft => ({ ...(newDraft('observation') as ObservationDraft), key: 'o1', ...over });
const instruction = (over: Partial<InstructionDraft> = {}): InstructionDraft => ({ ...(newDraft('instruction') as InstructionDraft), key: 'i1', ...over });
/** A finished instruction: it has its type and its deadline. */
const complete = (over: Partial<InstructionDraft> = {}): InstructionDraft => instruction({ instructionType: 'defect_rectification', dueDate: '2026-12-01', ...over });
const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('a new draft', () => {
  it('is for every party by default, whether it is an observation or an instruction', () => {
    expect(newDraft('observation').visibility).toBe('all_parties');
    expect(newDraft('instruction').visibility).toBe('all_parties');
  });

  it('does not issue an instruction until asked, and has no BOQ flag set', () => {
    expect((newDraft('instruction') as InstructionDraft).issueNow).toBe(false);
    expect((newDraft('instruction') as InstructionDraft).affectsBoq).toBe(false);
  });

  it('is a plain factual note when it is an observation: no category, no BOQ flag', () => {
    const draft = newDraft('observation');
    expect(draft).not.toHaveProperty('category');
    expect(draft).not.toHaveProperty('affectsBoq');
  });

  it('gets a name that no other draft on the form has, and reuses one that was removed', () => {
    const first = newDraft('observation');
    const second = newDraft('observation', [first]);
    expect([first.key, second.key, newDraft('observation', [first, second]).key]).toEqual(['o1', 'o2', 'o3']);
    expect(newDraft('instruction', [first, second]).key).toBe('i1');
    expect(newDraft('observation', [second]).key).toBe('o1');
  });
});

describe('what the type suggests', () => {
  it('flags a design change for the BOQ, and nothing else', () => {
    expect(defaultAffectsBoq('design_change')).toBe(true);
    for (const type of ['defect_rectification', 'hse_compliance', 'work_sequence', 'site_logistics', ''] as const) expect(defaultAffectsBoq(type), type).toBe(false);
  });
});

describe('what is wrong with a draft', () => {
  it('treats a card with nothing in it as empty, not as an error', () => {
    expect(isEmptyDraft(observation())).toBe(true);
    expect(isEmptyDraft(instruction())).toBe(true);
    expect(draftProblems([observation(), instruction()])).toEqual({});
  });

  it('is no longer empty once there is text or a file', () => {
    expect(isEmptyDraft(observation({ description: 'x' }))).toBe(false);
    expect(isEmptyDraft(observation({ files: [file('a.jpg')] }))).toBe(false);
  });

  it('is still empty when only the place is filled in, because the place is pre-filled from the inspection', () => {
    expect(isEmptyDraft(observation({ locationText: 'Level 3' }))).toBe(true);
    expect(isEmptyDraft(newDraft('observation', [], { locationText: 'Level 3, grid B3' }))).toBe(true);
  });

  it('starts a new observation with the inspection\'s place, and an instruction without one', () => {
    expect((newDraft('observation', [], { locationText: 'Level 3' }) as ObservationDraft).locationText).toBe('Level 3');
    expect(newDraft('instruction', [], { locationText: 'Level 3' })).toMatchObject({ locationText: '' });
  });

  it('asks for the missing words, in plain language', () => {
    expect(draftProblem(observation({ description: 'ab' }))).toMatch(/describe what you saw/i);
    expect(draftProblem(instruction({ title: 'Repair it' }))).toMatch(/what the contractor must do/i);
  });

  it('accepts a complete draft, and rejects a deadline that is not a date', () => {
    expect(draftProblem(observation({ description: 'Honeycombing at C4' }))).toBeNull();
    expect(draftProblem(complete({ title: 'Repair it', body: 'Break out and repair' }))).toBeNull();
    expect(draftProblem(complete({ title: 'Repair it', body: 'Break out and repair', dueDate: '01/12/2026' }))).toMatch(/not a valid date/i);
  });

  it('needs no title: the words of the instruction are enough', () => {
    expect(draftProblem(complete({ title: '', body: 'Break out and repair the honeycombed concrete' }))).toBeNull();
  });

  it('will not accept an instruction without its type or its deadline', () => {
    expect(draftProblem(instruction({ body: 'Break out and repair', dueDate: '2026-12-01' }))).toMatch(/choose what the instruction is for/i);
    expect(draftProblem(instruction({ title: 'Repair it', body: 'Break out and repair', instructionType: 'defect_rectification' }))).toMatch(/give the instruction a deadline/i);
  });

  it('reports each problem under the draft it belongs to, and leaves the empty ones alone', () => {
    expect(Object.keys(draftProblems([observation({ description: 'ok text' }), instruction({ title: 'Repair it' }), observation({ key: 'o2' })]))).toEqual(['i1']);
  });
});

describe('the request the form becomes', () => {
  it('leaves out empty cards and trims what was typed', () => {
    const payload = buildPayload([observation({ description: '  Honeycombing at the base of C4  ' }), observation({ key: 'o2' }), instruction()]);
    expect(payload.observations).toEqual([{ ref: 'o1', description: 'Honeycombing at the base of C4', visibility: 'all_parties' }]);
    expect(payload.instructions).toEqual([]);
  });

  it('sends an observation as a plain note: its words, its place, its discipline and its audience, and nothing about categories or the BOQ', () => {
    const [sent] = buildPayload([observation({ description: 'Seen on site', locationText: ' Level 3 ', disciplineKey: 'architecture', visibility: 'internal' })]).observations;
    expect(sent).toEqual({ ref: 'o1', description: 'Seen on site', locationText: 'Level 3', disciplineKey: 'architecture', visibility: 'internal' });
    expect(sent).not.toHaveProperty('category');
    expect(sent).not.toHaveProperty('affectsBoq');
  });

  it('sends an instruction with its type and deadline, and only the other choices that were made', () => {
    const [bare] = buildPayload([complete({ title: 'Repair it', body: 'Break out and repair' })]).instructions;
    expect(bare).toEqual({ ref: 'i1', title: 'Repair it', body: 'Break out and repair', visibility: 'all_parties', instructionType: 'defect_rectification', affectsBoq: false, dueDate: '2026-12-01', issueNow: false });
    expect(bare).not.toHaveProperty('category');
    expect(bare).not.toHaveProperty('priority');
    expect(buildPayload([complete({ title: '', body: 'Repair column C4 now' })]).instructions[0]).not.toHaveProperty('title');
    const [full] = buildPayload([complete({ title: 'Repair it', body: 'Break out and repair', dueDate: '2027-01-05', assignedOrganisationId: 'po-1', affectsBoq: true, instructionType: 'design_change', issueNow: true, disciplineKey: 'civil_structural' })]).instructions;
    expect(full).toMatchObject({ dueDate: '2027-01-05', assignedProjectOrganisationId: 'po-1', affectsBoq: true, instructionType: 'design_change', issueNow: true, disciplineKey: 'civil_structural' });
  });

  it('links an instruction to the observation it arose from', () => {
    const payload = buildPayload([observation({ description: 'Honeycombing at C4' }), instruction({ title: 'Repair C4', body: 'Break out and repair', observationKey: 'o1' })]);
    expect(payload.instructions[0]).toMatchObject({ observationRef: 'o1' });
  });

  it('drops a link to an observation that was left empty or removed, instead of failing the whole save', () => {
    const payload = buildPayload([observation(), instruction({ title: 'Repair C4', body: 'Break out and repair', observationKey: 'o1' }), instruction({ key: 'i2', title: 'Another', body: 'Do it now', observationKey: 'o9' })]);
    for (const sent of payload.instructions) expect(sent).not.toHaveProperty('observationRef');
  });

  it('has no defects in it: they are instructions now', () => {
    expect(Object.keys(buildPayload([observation({ description: 'x text' })]))).toEqual(['observations', 'instructions']);
  });

  it('counts only the drafts with something in them', () => {
    const drafts: Draft[] = [observation({ description: 'x' }), observation({ key: 'o2' }), instruction()];
    expect(draftsToSave(drafts).map((draft) => draft.key)).toEqual(['o1']);
  });
});

describe('what a person may add to a page', () => {
  const session = (...permissions: string[]): Session => ({
    user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A' },
    access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p', role: 'x', organisationRole: 'consultant', permissions } as Membership] },
  });

  it('is both kinds for a consultant, and issuing only for those who may issue', () => {
    expect(writableKinds(session('observation:create', 'instruction:create', 'instruction:issue'), 'p')).toEqual({ kinds: ['observation', 'instruction'], mayIssue: true });
    expect(writableKinds(session('observation:create', 'instruction:create'), 'p')).toEqual({ kinds: ['observation', 'instruction'], mayIssue: false });
  });

  it('is observations only for the clerk of works and the contractor, and nothing for someone who may only read', () => {
    expect(writableKinds(session('observation:create'), 'p').kinds).toEqual(['observation']);
    expect(writableKinds(session('sim_page:view', 'site_visit:view'), 'p').kinds).toEqual([]);
    expect(writableKinds(null, 'p')).toEqual({ kinds: [], mayIssue: false });
  });
});

describe('files after a save', () => {
  const result = {
    siteVisitId: 'v',
    created: {
      observations: [{ id: 'obs-id', ref: 'o1', reference: 'OBS-0001' }],
      instructions: [{ id: 'ins-id', ref: 'i1', reference: 'INS-0001', status: 'issued' }],
    },
  } as unknown as SimSaveResult;

  it('go on the record that was created from the card they were attached to', () => {
    const a = file('a.jpg');
    const b = file('b.jpg');
    const plan = uploadsFor([observation({ description: 'x', files: [a, b] }), instruction({ title: 'Repair', body: 'Do it now', files: [file('c.jpg')] })], result);
    expect(plan.map((upload) => [upload.entityType, upload.entityId, upload.file.name, upload.reference])).toEqual([
      ['observation', 'obs-id', 'a.jpg', 'OBS-0001'],
      ['observation', 'obs-id', 'b.jpg', 'OBS-0001'],
      ['instruction', 'ins-id', 'c.jpg', 'INS-0001'],
    ]);
  });

  it('are none when no card had a file', () => {
    expect(uploadsFor([observation({ description: 'x' })], result)).toEqual([]);
  });
});

describe('saying what was saved', () => {
  const made = (observations: number, instructions: number, issued = 0) =>
    ({
      siteVisitId: 'v',
      created: {
        observations: Array.from({ length: observations }, () => ({})),
        instructions: Array.from({ length: instructions }, (_, index) => ({ status: index < issued ? 'issued' : 'draft' })),
      },
    }) as unknown as SimSaveResult;

  it('lists each kind with the right plural', () => {
    expect(describeSaved(made(1, 0))).toBe('Saved 1 observation.');
    expect(describeSaved(made(2, 1))).toBe('Saved 2 observations and 1 instruction.');
    expect(describeSaved(made(0, 3))).toBe('Saved 3 instructions.');
  });

  it('says how many instructions reached the contractor', () => {
    expect(describeSaved(made(1, 2, 1))).toBe('Saved 1 observation and 2 instructions (1 issued to the contractor).');
  });
});

describe('the files shown on a page', () => {
  const f = (id: string, kind: ApiAttachment['kind'], page?: number) => ({ id, kind, simPageNumber: page ?? null }) as unknown as ApiAttachment;

  it('put the photos of the paper SIM first, in page order', () => {
    expect(orderPageFiles([f('photo', 'evidence'), f('p3', 'sim_page', 3), f('p1', 'sim_page', 1), f('video', 'evidence')]).map((entry) => entry.id)).toEqual(['p1', 'p3', 'photo', 'video']);
  });
});
