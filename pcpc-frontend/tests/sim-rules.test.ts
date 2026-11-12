import { describe, expect, it } from 'vitest';

import {
  buildPayload,
  defaultPriority,
  defaultSeverity,
  describeSaved,
  draftProblem,
  draftProblems,
  draftsToSave,
  isEmptyDraft,
  newDraft,
  orderPageFiles,
  uploadsFor,
  writableKinds,
  type DefectDraft,
  type Draft,
  type InstructionDraft,
  type ObservationDraft,
} from '@/lib/sim';
import type { ApiAttachment, Membership, Session, SimSaveResult } from '@/types/api';

const observation = (over: Partial<ObservationDraft> = {}): ObservationDraft => ({ ...(newDraft('observation') as ObservationDraft), key: 'o1', ...over });
const defect = (over: Partial<DefectDraft> = {}): DefectDraft => ({ ...(newDraft('defect') as DefectDraft), key: 'd1', ...over });
const instruction = (over: Partial<InstructionDraft> = {}): InstructionDraft => ({ ...(newDraft('instruction') as InstructionDraft), key: 'i1', ...over });
const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('a new draft', () => {
  it('starts with the right audience: all parties for what was seen, the contractor for an instruction', () => {
    expect(newDraft('observation').visibility).toBe('all_parties');
    expect(newDraft('defect').visibility).toBe('all_parties');
    expect(newDraft('instruction').visibility).toBe('contractor');
  });

  it('is not flagged for the BOQ, and does not issue an instruction until asked', () => {
    expect(newDraft('observation').affectsBoq).toBe(false);
    expect((newDraft('instruction') as InstructionDraft).issueNow).toBe(false);
  });

  it('gets a name that no other draft on the form has', () => {
    const first = newDraft('observation');
    const second = newDraft('observation', [first]);
    const third = newDraft('observation', [first, second]);
    expect([first.key, second.key, third.key]).toEqual(['o1', 'o2', 'o3']);
    expect(newDraft('defect', [first, second]).key).toBe('d1');
    expect(newDraft('instruction').key).toBe('i1');
  });

  it('reuses a name once its draft has been removed', () => {
    const a = newDraft('observation');
    const b = newDraft('observation', [a]);
    expect(newDraft('observation', [b]).key).toBe('o1');
  });
});

describe('health and safety', () => {
  it('starts as high priority, everything else as medium', () => {
    expect(defaultSeverity('health_safety')).toBe('high');
    expect(defaultPriority('health_safety')).toBe('high');
    for (const category of ['general', 'quality', 'design', 'progress', 'other'] as const) {
      expect(defaultSeverity(category)).toBe('medium');
      expect(defaultPriority(category)).toBe('medium');
    }
  });
});

describe('what is wrong with a draft', () => {
  it('treats a card with nothing in it as empty, not as an error', () => {
    expect(isEmptyDraft(observation())).toBe(true);
    expect(isEmptyDraft(defect())).toBe(true);
    expect(isEmptyDraft(instruction())).toBe(true);
    expect(draftProblems([observation(), defect(), instruction()])).toEqual({});
  });

  it('is no longer empty once there is text, a location or a file', () => {
    expect(isEmptyDraft(observation({ description: 'x' }))).toBe(false);
    expect(isEmptyDraft(observation({ locationText: 'Level 3' }))).toBe(false);
    expect(isEmptyDraft(observation({ files: [file('a.jpg')] }))).toBe(false);
  });

  it('asks for the missing words, in plain language', () => {
    expect(draftProblem(observation({ description: 'ab' }))).toMatch(/describe what you saw/i);
    expect(draftProblem(defect({ title: 'Cracked slab' }))).toMatch(/describe the defect/i);
    expect(draftProblem(defect({ description: 'A long crack' }))).toMatch(/short title/i);
    expect(draftProblem(instruction({ title: 'Repair it' }))).toMatch(/what the contractor must do/i);
    expect(draftProblem(instruction({ body: 'Break out and repair' }))).toMatch(/short title/i);
  });

  it('accepts a complete draft, and rejects a deadline that is not a date', () => {
    expect(draftProblem(observation({ description: 'Honeycombing at C4' }))).toBeNull();
    expect(draftProblem(defect({ title: 'Cracked slab', description: 'A long crack', dueDate: '2026-12-01' }))).toBeNull();
    expect(draftProblem(defect({ title: 'Cracked slab', description: 'A long crack', dueDate: 'next week' }))).toMatch(/not a valid date/i);
    expect(draftProblem(instruction({ title: 'Repair it', body: 'Break out and repair', dueDate: '01/12/2026' }))).toMatch(/not a valid date/i);
  });

  it('reports each problem under the draft it belongs to, and leaves the empty ones alone', () => {
    const problems = draftProblems([observation({ description: 'ok text' }), defect({ title: 'Cracked slab' }), instruction()]);
    expect(Object.keys(problems)).toEqual(['d1']);
  });
});

describe('the request the form becomes', () => {
  it('leaves out empty cards and trims what was typed', () => {
    const payload = buildPayload([observation({ description: '  Honeycombing at C4  ' }), observation({ key: 'o2' }), defect()]);
    expect(payload.observations).toHaveLength(1);
    expect(payload.observations[0]).toMatchObject({ ref: 'o1', description: 'Honeycombing at C4', visibility: 'all_parties', category: 'general', affectsBoq: false });
    expect(payload.defects).toEqual([]);
    expect(payload.instructions).toEqual([]);
  });

  it('sends only what was filled in, so the server can apply its own defaults', () => {
    const [sent] = buildPayload([defect({ title: 'Cracked slab', description: 'A long crack', category: 'health_safety' })]).defects;
    expect(sent).not.toHaveProperty('severity');
    expect(sent).not.toHaveProperty('dueDate');
    expect(sent).not.toHaveProperty('locationText');
    expect(sent).not.toHaveProperty('disciplineKey');
    expect(sent).toMatchObject({ category: 'health_safety' });
  });

  it('sends the choices that were made', () => {
    const [sent] = buildPayload([
      defect({ title: 'Cracked slab', description: 'A long crack', severity: 'critical', dueDate: '2026-12-01', locationText: ' Level 3 ', disciplineKey: 'civil_structural', affectsBoq: true, visibility: 'internal' }),
    ]).defects;
    expect(sent).toMatchObject({ severity: 'critical', dueDate: '2026-12-01', locationText: 'Level 3', disciplineKey: 'civil_structural', affectsBoq: true, visibility: 'internal' });
  });

  it('links a defect and an instruction to the observation and defects they come from', () => {
    const payload = buildPayload([
      observation({ description: 'Honeycombing at C4' }),
      defect({ title: 'Honeycombing', description: 'Voids at the base', observationKey: 'o1' }),
      instruction({ title: 'Repair C4', body: 'Break out and repair', observationKey: 'o1', defectKeys: ['d1'], issueNow: true, assignedOrganisationId: 'org-1' }),
    ]);
    expect(payload.defects[0]).toMatchObject({ observationRef: 'o1' });
    expect(payload.instructions[0]).toMatchObject({ observationRef: 'o1', defectRefs: ['d1'], issueNow: true, assignedProjectOrganisationId: 'org-1' });
  });

  it('drops a link to something that was left empty or removed, instead of failing the whole save', () => {
    const payload = buildPayload([
      observation(), // empty: will not be sent
      defect({ title: 'Honeycombing', description: 'Voids at the base', observationKey: 'o1' }),
      instruction({ title: 'Repair C4', body: 'Break out and repair', observationKey: 'o9', defectKeys: ['d1', 'd7'] }),
    ]);
    expect(payload.defects[0]).not.toHaveProperty('observationRef');
    expect(payload.instructions[0]).not.toHaveProperty('observationRef');
    expect(payload.instructions[0]!.defectRefs).toEqual(['d1']);
  });

  it('keeps instructions as drafts unless "issue now" was chosen', () => {
    const [sent] = buildPayload([instruction({ title: 'Repair C4', body: 'Break out and repair' })]).instructions;
    expect(sent!.issueNow).toBe(false);
  });

  it('counts only the drafts with something in them', () => {
    const drafts: Draft[] = [observation({ description: 'x' }), observation({ key: 'o2' }), defect()];
    expect(draftsToSave(drafts).map((draft) => draft.key)).toEqual(['o1']);
  });
});

describe('what a person may add to a page', () => {
  const session = (...permissions: string[]): Session => ({
    user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A' },
    access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p', role: 'x', organisationRole: 'consultant', permissions } as Membership] },
  });

  it('is everything for someone who may record, raise and write, and issuing only for those who may issue', () => {
    expect(writableKinds(session('site_visit:record', 'defect:create', 'instruction:create', 'instruction:issue'), 'p')).toEqual({ kinds: ['observation', 'defect', 'instruction'], mayIssue: true });
    expect(writableKinds(session('site_visit:record', 'defect:create', 'instruction:create'), 'p')).toEqual({ kinds: ['observation', 'defect', 'instruction'], mayIssue: false });
  });

  it('is observations and defects for the clerk of works, and nothing for people who may only read', () => {
    expect(writableKinds(session('site_visit:record', 'defect:create'), 'p').kinds).toEqual(['observation', 'defect']);
    expect(writableKinds(session('site_visit:view', 'sim_page:view'), 'p').kinds).toEqual([]);
    expect(writableKinds(null, 'p')).toEqual({ kinds: [], mayIssue: false });
  });
});

describe('files after a save', () => {
  const result = {
    siteVisitId: 'v',
    created: {
      observations: [{ id: 'obs-id', ref: 'o1', reference: 'OBS-0001' }],
      defects: [{ id: 'def-id', ref: 'd1', reference: 'DEF-0001' }],
      instructions: [{ id: 'ins-id', ref: 'i1', reference: 'INS-0001', status: 'issued' }],
    },
  } as unknown as SimSaveResult;

  it('go on the record that was created from the card they were attached to', () => {
    const a = file('a.jpg');
    const b = file('b.jpg');
    const c = file('c.jpg');
    const plan = uploadsFor([observation({ description: 'x', files: [a, b] }), defect({ title: 'Cracked', description: 'A long crack', files: [c] }), instruction({ title: 'Repair', body: 'Do it now' })], result);
    expect(plan.map((upload) => [upload.entityType, upload.entityId, upload.file.name, upload.reference])).toEqual([
      ['observation', 'obs-id', 'a.jpg', 'OBS-0001'],
      ['observation', 'obs-id', 'b.jpg', 'OBS-0001'],
      ['defect', 'def-id', 'c.jpg', 'DEF-0001'],
    ]);
  });

  it('are none when no card had a file', () => {
    expect(uploadsFor([observation({ description: 'x' })], result)).toEqual([]);
  });
});

describe('saying what was saved', () => {
  const made = (observations: number, defects: number, instructions: number, issued = 0) =>
    ({
      siteVisitId: 'v',
      created: {
        observations: Array.from({ length: observations }, () => ({})),
        defects: Array.from({ length: defects }, () => ({})),
        instructions: Array.from({ length: instructions }, (_, index) => ({ status: index < issued ? 'issued' : 'draft' })),
      },
    }) as unknown as SimSaveResult;

  it('lists each kind with the right plural', () => {
    expect(describeSaved(made(1, 0, 0))).toBe('Saved 1 observation.');
    expect(describeSaved(made(2, 1, 0))).toBe('Saved 2 observations and 1 defect.');
    expect(describeSaved(made(2, 1, 3))).toBe('Saved 2 observations, 1 defect and 3 instructions.');
  });

  it('says how many instructions reached the contractor', () => {
    expect(describeSaved(made(0, 0, 2, 1))).toBe('Saved 2 instructions (1 issued to the contractor).');
  });
});

describe('the files shown on a page', () => {
  const f = (id: string, kind: ApiAttachment['kind'], page?: number) => ({ id, kind, simPageNumber: page ?? null }) as unknown as ApiAttachment;

  it('put the photos of the paper SIM first, in page order', () => {
    const ordered = orderPageFiles([f('photo', 'evidence'), f('p3', 'sim_page', 3), f('p1', 'sim_page', 1), f('video', 'evidence')]);
    expect(ordered.map((entry) => entry.id)).toEqual(['p1', 'p3', 'photo', 'video']);
  });
});
