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
  it('carries no category and no flag: it records reality and orders nothing', async () => {
    const response = await fx.post('consultant', `${P()}/observations`, { description: 'Concrete pour completed for column grid B4' });
    expect(response.status).toBe(201);
    expect(response.body.data).not.toHaveProperty('category');
    expect(response.body.data).not.toHaveProperty('affectsBoq');
  });

  it('is read by every party, all the time: there is no audience to choose, and one that a device sends is ignored', async () => {
    const response = await fx.post('consultant', `${P()}/observations`, { description: 'Reinforcing steel delivered to site' });
    expect(response.body.data.visibility).toBe('all_parties');
    const sentAsInternal = await fx.post('consultant', `${P()}/observations`, { description: 'Sent as PLENG only by an older app', visibility: 'internal' });
    expect(sentAsInternal.status).toBe(201);
    expect(sentAsInternal.body.data.visibility).toBe('all_parties');
    for (const who of ['contractor', 'client', 'cow', 'pm', 'mce']) {
      const seen = ids(await fx.get(who, `${P()}/observations`));
      expect(seen, who).toContain(response.body.data.id);
      expect(seen, who).toContain(sentAsInternal.body.data.id);
    }
  });

  it('does not keep the old fields if a device still sends them', async () => {
    const response = await fx.post('consultant', `${P()}/observations`, { description: 'An older app sent these', category: 'quality', affectsBoq: true });
    expect(response.status).toBe(201);
    expect(response.body.data).not.toHaveProperty('category');
    expect(response.body.data).not.toHaveProperty('affectsBoq');
    expect((await fx.post('consultant', `${P()}/observations`, { description: 'Too short', locationText: 'x'.repeat(501) })).status).toBe(400);
  });

  it('is no longer in the database as a category or a flag', async () => {
    const columns = await db.execute(sql`select column_name from information_schema.columns where table_name = 'observations'`);
    const names = (columns.rows as { column_name: string }[]).map((row) => row.column_name);
    expect(names).not.toContain('category');
    expect(names).not.toContain('affects_boq');
    expect(names).toContain('source_key');
  });
});

describe('there is no BOQ or financial flag anywhere', () => {
  const columnsOf = async (table: string) => ((await db.execute(sql`select column_name from information_schema.columns where table_name = ${table}`)).rows as { column_name: string }[]).map((row) => row.column_name);

  it('is not a column on instructions, observations or defects: variations are settled before an instruction is given', async () => {
    for (const table of ['instructions', 'observations', 'defects']) expect(await columnsOf(table), table).not.toContain('affects_boq');
  });

  it('is not part of an instruction, whatever an older device sends', async () => {
    const created = await fx.post('consultant', `${P()}/instructions`, { instructionType: 'design_change', dueDate: '2027-02-01', body: 'Increase the slab thickness to 200 mm', affectsBoq: true });
    expect(created.status).toBe(201);
    expect(created.body.data).not.toHaveProperty('affectsBoq');
    expect(created.body.data.instructionType).toBe('design_change');
  });

  it('is not something a list of instructions or defects can be filtered by', async () => {
    const instructions = await fx.get('consultant', `${P()}/instructions?affectsBoq=true`);
    expect(instructions.status).toBeLessThan(500);
    expect(((instructions.body.data ?? []) as { affectsBoq?: boolean }[]).every((row) => row.affectsBoq === undefined)).toBe(true);
  });

  it('is not a kind of document either', async () => {
    const refused = await fx.post('consultant', `${P()}/documents`, { title: 'Bill of quantities', category: 'boq', disciplineKey: 'quantity_surveying' });
    expect(refused.status).toBe(400);
  });
});

describe('the category on defects', () => {
  it('can be set and filtered', async () => {
    const defect = await fx.post('consultant', `${P()}/defects`, { title: 'Wrong block size', description: 'Blocks are 150 mm instead of 200 mm', category: 'quality' });
    expect(defect.status).toBe(201);
    expect(defect.body.data).not.toHaveProperty('affectsBoq');
    const byCategory = await fx.get('consultant', `${P()}/defects?category=quality`);
    expect(ids(byCategory)).toContain(defect.body.data.id);
  });
});
