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

  it('for an instruction, unless a priority is chosen', async () => {
    const safety = await fx.post('consultant', `${P()}/instructions`, { title: 'Install edge protection', body: 'Install edge protection on every open slab edge', category: 'health_safety' });
    expect(safety.status).toBe(201);
    expect(safety.body.data.priority).toBe('high');
    const chosen = await fx.post('consultant', `${P()}/instructions`, { title: 'Replace the signs', body: 'Replace the damaged safety signs', category: 'health_safety', priority: 'low' });
    expect(chosen.body.data.priority).toBe('low');
    const other = await fx.post('consultant', `${P()}/instructions`, { title: 'Repaint the wall', body: 'Repaint the east wall in the agreed colour' });
    expect(other.body.data.priority).toBe('medium');
  });
});

describe('the flag and category on defects and instructions', () => {
  it('can be set, filtered and edited on a draft instruction', async () => {
    const draft = await fx.post('consultant', `${P()}/instructions`, { title: 'Change the slab thickness', body: 'Increase the slab thickness to 200 mm', affectsBoq: true, category: 'design' });
    expect(draft.body.data.affectsBoq).toBe(true);
    const list = await fx.get('consultant', `${P()}/instructions?affectsBoq=true`);
    expect(ids(list)).toContain(draft.body.data.id);

    const edited = await fx.patch('consultant', `${P()}/instructions/${draft.body.data.id}`, { expectedVersion: draft.body.data.version, affectsBoq: false, category: 'quality' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.affectsBoq).toBe(false);
    expect(edited.body.data.category).toBe('quality');
  });

  it('can be set and filtered on defects', async () => {
    const defect = await fx.post('consultant', `${P()}/defects`, { title: 'Wrong block size', description: 'Blocks are 150 mm instead of 200 mm', affectsBoq: true, category: 'quality' });
    expect(defect.body.data.affectsBoq).toBe(true);
    const flaggedOnly = await fx.get('consultant', `${P()}/defects?affectsBoq=true`);
    expect(ids(flaggedOnly)).toEqual([defect.body.data.id]);
    const byCategory = await fx.get('consultant', `${P()}/defects?category=quality&affectsBoq=true`);
    expect(ids(byCategory)).toEqual([defect.body.data.id]);
  });
});
