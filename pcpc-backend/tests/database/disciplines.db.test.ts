import { eq, inArray, notInArray } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { disciplines } from '../../src/database/schema/disciplines.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { users } from '../../src/database/schema/users.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { withTransaction } from '../../src/database/transaction.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
// Disciplines are reference data, which tests do not reset, and a database starts with only the four the seed creates. So each test
// that needs another discipline creates it itself and removes it again, and none relies on rows left behind by an older database.
const DEFAULTS = ['architecture', 'civil_structural', 'services_engineering', 'quantity_surveying'];
const RETIRED = ['project_management', 'main_consultant_engineering', 'ict'];
const tidy = async () => {
  await db.delete(disciplines).where(notInArray(disciplines.key, DEFAULTS));
  await db.update(disciplines).set({ mayBePm: true }).where(eq(disciplines.isActive, true));
};

beforeAll(async () => {
  await tidy();
  f = await buildFixture();
});

type Entry = { id: string; key: string; name: string; shortCode: string | null; mayBePm: boolean; isActive?: boolean };

/** A new person at PLENG, who is not yet on the project. */
async function newPlengPerson(name: string): Promise<string> {
  const [pleng] = await db.select({ id: organisations.id }).from(organisations).where(eq(organisations.type, 'pleng'));
  const [row] = await db.insert(users).values({ organisationId: pleng!.id, email: `${name}@test.local`, passwordHash: 'x', fullName: name, status: 'active' }).returning({ id: users.id });
  return row!.id;
}

describe('the disciplines that are offered', () => {
  it('are the four that were decided, with their short codes, for any signed-in user, including contractors', async () => {
    for (const who of ['consultant', 'contractor', 'client']) {
      const response = await f.get(who, '/disciplines');
      expect(response.status, who).toBe(200);
      expect((response.body.data as Entry[]).map((d) => [d.key, d.shortCode]).sort()).toEqual([
        ['architecture', 'ARCH'],
        ['civil_structural', 'ENG'],
        ['quantity_surveying', 'QS'],
        ['services_engineering', 'SERV'],
      ]);
    }
    const names = (await f.get('consultant', '/disciplines')).body.data.map((d: Entry) => d.name);
    expect(names).toEqual(expect.arrayContaining(['Engineer (civil and structural)', 'Services (plumbing and electrical)']));
    expect((await f.get('consultant', '/disciplines')).body.data[0]).toEqual({ id: expect.any(String), key: expect.any(String), name: expect.any(String), shortCode: expect.any(String), mayBePm: true });
  });

  it('retire the ones that are no longer used: an older database still has them, so the seed makes them inactive rather than deleting them', async () => {
    // What a database from before the list was decided looks like: the three old disciplines, active.
    await db.insert(disciplines).values(RETIRED.map((key) => ({ key, name: key }))).onConflictDoNothing();
    await withTransaction((tx) => seedReferenceData(tx));
    try {
      const keys = (await f.get('consultant', '/disciplines')).body.data.map((d: Entry) => d.key);
      for (const retired of RETIRED) expect(keys).not.toContain(retired);
      const all = (await f.get('ict', '/admin/disciplines')).body.data as Entry[];
      for (const retired of RETIRED) expect(all.find((d) => d.key === retired), retired).toMatchObject({ isActive: false });
    } finally {
      await db.delete(disciplines).where(inArray(disciplines.key, RETIRED));
    }
  });

  it('require authentication', async () => {
    expect((await request(f.app).get('/api/v1/disciplines')).status).toBe(401);
  });
});

describe('the administrator managing the list', () => {
  it('is the only one who sees every discipline, including those no longer offered', async () => {
    const created = await f.post('ict', '/admin/disciplines', { name: 'No longer offered example' });
    const id = created.body.data.id as string;
    await f.patch('ict', `/admin/disciplines/${id}`, { isActive: false });
    const all = await f.get('ict', '/admin/disciplines');
    expect(all.status).toBe(200);
    expect((all.body.data as Entry[]).length).toBeGreaterThan(4);
    expect((all.body.data as Entry[]).find((d) => d.id === id)).toMatchObject({ isActive: false });
    expect(((await f.get('consultant', '/disciplines')).body.data as Entry[]).map((d) => d.id)).not.toContain(id);
    await db.delete(disciplines).where(eq(disciplines.id, id));
    for (const who of ['consultant', 'pm', 'contractor', 'client', 'cow']) expect((await f.get(who, '/admin/disciplines')).status, who).toBe(403);
  });

  it('adds a discipline: its key comes from its name, its code is upper-cased, and it is offered at once', async () => {
    const created = await f.post('ict', '/admin/disciplines', { name: 'Landscape architecture', shortCode: 'land' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ key: 'landscape_architecture', name: 'Landscape architecture', shortCode: 'LAND', mayBePm: true, isActive: true });
    expect((await f.get('contractor', '/disciplines')).body.data.map((d: Entry) => d.key)).toContain('landscape_architecture');
    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, created.body.data.id));
    expect(entry).toMatchObject({ action: 'discipline.created', actorUserId: f.ids['ict'] });
  });

  it('refuses a name that is taken, a code that is not a code, and anyone but the administrator', async () => {
    expect((await f.post('ict', '/admin/disciplines', { name: 'Architecture' })).status).toBe(409);
    expect((await f.post('ict', '/admin/disciplines', { name: 'Surveying', shortCode: 'not a code!' })).status).toBe(400);
    expect((await f.post('ict', '/admin/disciplines', { name: 'x' })).status).toBe(400);
    expect((await f.post('consultant', '/admin/disciplines', { name: 'Interiors' })).status).toBe(403);
    expect((await f.post('pm', '/admin/disciplines', { name: 'Interiors' })).status).toBe(403);
  });

  it('renames one, changes its code, and says whether it may lead a project; each change is audited', async () => {
    const id = ((await f.get('ict', '/admin/disciplines')).body.data as Entry[]).find((d) => d.key === 'quantity_surveying')!.id;
    const changed = await f.patch('ict', `/admin/disciplines/${id}`, { name: 'Quantity surveying and costing', shortCode: 'QSC', mayBePm: false });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ name: 'Quantity surveying and costing', shortCode: 'QSC', mayBePm: false });
    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
    expect(entry).toMatchObject({ action: 'discipline.updated', previousValue: { mayBePm: true, shortCode: 'QS' }, newValue: { mayBePm: false, shortCode: 'QSC' } });
    // put it back for the rest of the file
    await f.patch('ict', `/admin/disciplines/${id}`, { name: 'Quantity surveying', shortCode: 'QS', mayBePm: true });
  });

  it('makes one inactive instead of deleting it, and brings it back', async () => {
    const created = await f.post('ict', '/admin/disciplines', { name: 'Acoustics' });
    const id = created.body.data.id as string;
    expect((await f.patch('ict', `/admin/disciplines/${id}`, { isActive: false })).body.data.isActive).toBe(false);
    expect((await f.get('consultant', '/disciplines')).body.data.map((d: Entry) => d.key)).not.toContain('acoustics');
    expect(((await f.get('ict', '/admin/disciplines')).body.data as Entry[]).map((d) => d.key)).toContain('acoustics');
    expect((await f.patch('ict', `/admin/disciplines/${id}`, { isActive: true })).body.data.isActive).toBe(true);
    expect((await f.get('consultant', '/disciplines')).body.data.map((d: Entry) => d.key)).toContain('acoustics');
  });

  it('refuses an empty change, an unknown discipline, and a field that does not exist', async () => {
    const id = ((await f.get('ict', '/admin/disciplines')).body.data as Entry[])[0]!.id;
    expect((await f.patch('ict', `/admin/disciplines/${id}`, {})).status).toBe(400);
    expect((await f.patch('ict', `/admin/disciplines/${id}`, { key: 'renamed' })).status).toBe(400);
    expect((await f.patch('ict', '/admin/disciplines/00000000-0000-4000-8000-000000000000', { name: 'Ghost' })).status).toBe(404);
  });
});

describe('which disciplines may lead a project', () => {
  const addAsPm = async (userId: string, disciplineKey: string) => {
    const org = (await f.get('ict', `/projects/${f.projectId}`)).body.data.organisations.find((o: { projectRole: string }) => o.projectRole === 'consultant');
    return f.post('ict', `/projects/${f.projectId}/members`, { userId, roleKey: 'project_manager', projectOrganisationId: org.id, disciplineKey });
  };

  it('refuses a project manager whose discipline may not lead, and accepts one whose may', async () => {
    const id = ((await f.get('ict', '/admin/disciplines')).body.data as Entry[]).find((d) => d.key === 'services_engineering')!.id;
    await f.patch('ict', `/admin/disciplines/${id}`, { mayBePm: false });
    const person = await newPlengPerson('services-person');
    const refused = await addAsPm(person, 'services_engineering');
    expect(refused.status).toBe(400);
    expect(refused.body.error.message).toMatch(/cannot be a project manager/i);
    await f.patch('ict', `/admin/disciplines/${id}`, { mayBePm: true });
    expect((await addAsPm(person, 'services_engineering')).status).toBe(201);
  });

  it('still lets the same discipline be an ordinary consultant when it may not lead', async () => {
    const id = ((await f.get('ict', '/admin/disciplines')).body.data as Entry[]).find((d) => d.key === 'architecture')!.id;
    await f.patch('ict', `/admin/disciplines/${id}`, { mayBePm: false });
    const person = await newPlengPerson('architect-person');
    const org = (await f.get('ict', `/projects/${f.projectId}`)).body.data.organisations.find((o: { projectRole: string }) => o.projectRole === 'consultant');
    const added = await f.post('ict', `/projects/${f.projectId}/members`, { userId: person, roleKey: 'consultant', projectOrganisationId: org.id, disciplineKey: 'architecture' });
    expect(added.status).toBe(201);
    await f.patch('ict', `/admin/disciplines/${id}`, { mayBePm: true });
  });

  it('refuses a discipline that is no longer offered', async () => {
    const created = await f.post('ict', '/admin/disciplines', { name: 'Old discipline' });
    const id = created.body.data.id as string;
    await f.patch('ict', `/admin/disciplines/${id}`, { isActive: false });
    try {
      const person = await newPlengPerson('old-discipline-person');
      const org = (await f.get('ict', `/projects/${f.projectId}`)).body.data.organisations.find((o: { projectRole: string }) => o.projectRole === 'consultant');
      const refused = await f.post('ict', `/projects/${f.projectId}/members`, { userId: person, roleKey: 'consultant', projectOrganisationId: org.id, disciplineKey: 'old_discipline' });
      expect(refused.status).toBe(400);
      expect(refused.body.error.message).toMatch(/no longer used/i);
    } finally {
      await db.delete(disciplines).where(eq(disciplines.id, id));
    }
  });
});

describe('the test itself', () => {
  it('leaves no discipline of its own behind', async () => {
    await tidy();
    const keys = (await db.select({ key: disciplines.key }).from(disciplines)).map((row) => row.key).sort();
    expect(keys).toEqual([...DEFAULTS].sort());
  });
});
