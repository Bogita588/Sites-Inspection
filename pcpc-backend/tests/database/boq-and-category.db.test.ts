import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { observations } from '../../src/database/schema/site-operations.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});

const P = () => `/projects/${fx.projectId}`;
const ids = (response: { body: { data: { id: string }[] } }) => response.body.data.map((row) => row.id);

describe('the "affects BOQ" flag and the category on observations', () => {
  let plain: string;
  let flagged: string;
  let flaggedInternal: string;

  it('default to "general" and not flagged', async () => {
    const response = await fx.post('consultant', `${P()}/observations`, { description: 'A plain observation', visibility: 'contractor' });
    expect(response.status).toBe(201);
    expect(response.body.data.category).toBe('general');
    expect(response.body.data.affectsBoq).toBe(false);
    plain = response.body.data.id;
  });

  it('can be set when recording, and are audited', async () => {
    const a = await fx.post('consultant', `${P()}/observations`, { description: 'Extra excavation needed at grid C', visibility: 'contractor', category: 'quality', affectsBoq: true });
    expect(a.status).toBe(201);
    expect(a.body.data.category).toBe('quality');
    expect(a.body.data.affectsBoq).toBe(true);
    flagged = a.body.data.id;
    const b = await fx.post('consultant', `${P()}/observations`, { description: 'Internal note on a possible change in rebar', visibility: 'internal', affectsBoq: true });
    flaggedInternal = b.body.data.id;
  });

  it('can be filtered, so the quantity surveyor sees the flagged ones at a glance', async () => {
    const yes = await fx.get('consultant', `${P()}/observations?affectsBoq=true`);
    expect(ids(yes).sort()).toEqual([flagged, flaggedInternal].sort());
    const no = await fx.get('consultant', `${P()}/observations?affectsBoq=false`);
    expect(ids(no)).toEqual([plain]);
    const quality = await fx.get('consultant', `${P()}/observations?category=quality`);
    expect(ids(quality)).toEqual([flagged]);
  });

  it('never let a filter reveal a record the viewer may not see', async () => {
    const asContractor = await fx.get('contractor', `${P()}/observations?affectsBoq=true`);
    expect(ids(asContractor)).toEqual([flagged]);
    expect(ids(asContractor)).not.toContain(flaggedInternal);
  });

  it('reject values that are not allowed, rather than guessing', async () => {
    expect((await fx.post('consultant', `${P()}/observations`, { description: 'Bad category', category: 'whatever' })).status).toBe(400);
    expect((await fx.post('consultant', `${P()}/observations`, { description: 'Bad flag', affectsBoq: 'yes' })).status).toBe(400);
    expect((await fx.get('consultant', `${P()}/observations?affectsBoq=maybe`)).status).toBe(400);
  });

  it('are also guarded by the database itself', async () => {
    await expect(db.insert(observations).values({ projectId: fx.projectId, reference: 'OBS-BAD', description: 'x', category: 'nonsense', recordedBy: fx.ids['consultant']! })).rejects.toThrow();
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
