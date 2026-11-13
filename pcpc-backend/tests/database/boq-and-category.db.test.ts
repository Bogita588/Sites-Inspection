import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { db } from '../../src/database/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});

const P = () => `/projects/${fx.projectId}`;
const ids = (response: { body: { data: { id: string }[] } }) => response.body.data.map((row) => row.id);

describe('an observation is a plain factual note', () => {
  it('carries no category and no BOQ flag: it records reality and orders nothing', async () => {
    const response = await fx.post('consultant', `${P()}/observations`, { description: 'Concrete pour completed for column grid B4' });
    expect(response.status).toBe(201);
    expect(response.body.data).not.toHaveProperty('category');
    expect(response.body.data).not.toHaveProperty('affectsBoq');
  });

  it('is readable by every party unless it is marked internal', async () => {
    const response = await fx.post('consultant', `${P()}/observations`, { description: 'Reinforcing steel delivered to site' });
    expect(response.body.data.visibility).toBe('all_parties');
    for (const who of ['contractor', 'client', 'cow']) expect(ids(await fx.get(who, `${P()}/observations`)), who).toContain(response.body.data.id);
    const internal = await fx.post('consultant', `${P()}/observations`, { description: 'A note for PLENG only', visibility: 'internal' });
    for (const who of ['contractor', 'client', 'cow']) expect(ids(await fx.get(who, `${P()}/observations`)), who).not.toContain(internal.body.data.id);
    expect(ids(await fx.get('pm', `${P()}/observations`))).toContain(internal.body.data.id);
  });

  it('does not keep the old fields if a device still sends them, and does not guess at bad values', async () => {
    const response = await fx.post('consultant', `${P()}/observations`, { description: 'An older app sent these', category: 'quality', affectsBoq: true });
    expect(response.status).toBe(201);
    expect(response.body.data).not.toHaveProperty('category');
    expect(response.body.data).not.toHaveProperty('affectsBoq');
    expect((await fx.post('consultant', `${P()}/observations`, { description: 'Bad audience', visibility: 'everyone' })).status).toBe(400);
  });

  it('is no longer in the database as a category or a flag', async () => {
    const columns = await db.execute(sql`select column_name from information_schema.columns where table_name = 'observations'`);
    const names = (columns.rows as { column_name: string }[]).map((row) => row.column_name);
    expect(names).not.toContain('category');
    expect(names).not.toContain('affects_boq');
    expect(names).toContain('source_key');
  });
});

describe('health and safety matters start as high priority', () => {
  it('for a defect, unless a severity is chosen', async () => {
    const safety = await fx.post('consultant', `${P()}/defects`, { title: 'Open edge on Level 4', description: 'No guard rail at the slab edge', category: 'health_safety' });
    expect(safety.status).toBe(201);
    expect(safety.body.data.severity).toBe('high');
    const chosen = await fx.post('consultant', `${P()}/defects`, { title: 'Loose scaffold board', description: 'One board is loose', category: 'health_safety', severity: 'critical' });
    expect(chosen.body.data.severity).toBe('critical');
    const lowered = await fx.post('consultant', `${P()}/defects`, { title: 'Missing sign', description: 'Hard hat sign missing', category: 'health_safety', severity: 'low' });
    expect(lowered.body.data.severity).toBe('low');
    const other = await fx.post('consultant', `${P()}/defects`, { title: 'Uneven plaster', description: 'Plaster is uneven', category: 'quality' });
    expect(other.body.data.severity).toBe('medium');
    const none = await fx.post('consultant', `${P()}/defects`, { title: 'No category given', description: 'Nothing set' });
    expect(none.body.data.severity).toBe('medium');
    expect(none.body.data.category).toBe('general');
  });

  it('for an instruction, decided by its TYPE, unless a priority is chosen', async () => {
    const make = (instructionType: string, over: object = {}) => fx.post('consultant', `${P()}/instructions`, { instructionType, dueDate: '2027-01-15', title: `A ${instructionType} instruction`, body: 'Do what is described here', ...over });
    for (const type of ['hse_compliance', 'suspension_hold', 'statutory_compliance']) expect((await make(type)).body.data.priority, type).toBe('high');
    expect((await make('site_logistics')).body.data.priority).toBe('low');
    for (const type of ['defect_rectification', 'design_clarification', 'design_change', 'quality_testing', 'work_sequence']) expect((await make(type)).body.data.priority, type).toBe('medium');
    expect((await make('hse_compliance', { priority: 'low' })).body.data.priority).toBe('low');
  });
});

describe('the BOQ flag on instructions', () => {
  const make = (over: object = {}) => fx.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Change the slab thickness', body: 'Increase the slab thickness to 200 mm', ...over });

  it('is on for a design change unless the author says otherwise, and off for everything else', async () => {
    expect((await make({ instructionType: 'design_change' })).body.data.affectsBoq).toBe(true);
    expect((await make({ instructionType: 'design_change', affectsBoq: false })).body.data.affectsBoq).toBe(false);
    expect((await make({ instructionType: 'work_sequence' })).body.data.affectsBoq).toBe(false);
    expect((await make({ instructionType: 'work_sequence', affectsBoq: true })).body.data.affectsBoq).toBe(true);
  });

  it('can be filtered, together with the type, and edited on a draft instruction', async () => {
    const draft = await make({ instructionType: 'design_change' });
    expect(ids(await fx.get('consultant', `${P()}/instructions?affectsBoq=true`))).toContain(draft.body.data.id);
    expect(ids(await fx.get('consultant', `${P()}/instructions?instructionType=design_change&affectsBoq=true`))).toContain(draft.body.data.id);
    expect(ids(await fx.get('consultant', `${P()}/instructions?instructionType=hse_compliance`))).not.toContain(draft.body.data.id);

    const edited = await fx.patch('consultant', `${P()}/instructions/${draft.body.data.id}`, { expectedVersion: draft.body.data.version, affectsBoq: false, instructionType: 'quality_testing' });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ affectsBoq: false, instructionType: 'quality_testing' });
  });

  it('is set by those who write instructions, never by the clerk of works or the contractor, who cannot write them', async () => {
    for (const who of ['cow', 'contractor', 'client']) expect((await fx.post(who, `${P()}/instructions`, { instructionType: 'design_change', dueDate: '2027-01-15', title: 'Not for them', body: 'They may not write this', affectsBoq: true })).status, who).toBe(403);
  });
});

describe('the flag and category on defects', () => {
  it('can be set and filtered on defects', async () => {
    const defect = await fx.post('consultant', `${P()}/defects`, { title: 'Wrong block size', description: 'Blocks are 150 mm instead of 200 mm', affectsBoq: true, category: 'quality' });
    expect(defect.body.data.affectsBoq).toBe(true);
    const flaggedOnly = await fx.get('consultant', `${P()}/defects?affectsBoq=true`);
    expect(ids(flaggedOnly)).toEqual([defect.body.data.id]);
    const byCategory = await fx.get('consultant', `${P()}/defects?category=quality&affectsBoq=true`);
    expect(ids(byCategory)).toEqual([defect.body.data.id]);
  });
});
