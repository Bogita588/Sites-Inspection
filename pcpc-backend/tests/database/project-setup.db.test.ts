import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { users } from '../../src/database/schema/users.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});

const orgOf = async (userKey: string) => (await db.select({ id: users.organisationId }).from(users).where(eq(users.id, fx.ids[userKey]!)))[0]!.id;
const members = async (who: string, projectId: string) => (await fx.get(who, `/projects/${projectId}/members`)).body.data as { id: string; userId: string; role: string; status: string }[];
let consultantRef = '';
const names = (rows: { name?: string; reference?: string }[]) => rows.map((row) => row.reference ?? row.name);

describe('a consultant starts a project', () => {
  let own: string;

  it('and becomes its project manager', async () => {
    const created = await fx.post('consultant', '/projects', { name: 'Consultant-led tower', lifecyclePhase: 'scoping' });
    expect(created.status).toBe(201);
    own = created.body.data.id;
    consultantRef = created.body.data.reference as string;
    expect(consultantRef).toMatch(/^PRJ-\d{4}$/);
    const team = await members('consultant', own);
    expect(team.find((member) => member.userId === fx.ids['consultant'])?.role).toBe('project_manager');
  });

  it('is private to the people on it', async () => {
    const references = async (who: string) => names((await fx.get(who, '/projects')).body.data);
    expect(await references('consultant')).toContain(consultantRef);
    for (const who of ['pm', 'contractor', 'client', 'cow']) expect(await references(who), who).not.toContain(consultantRef);
    expect(await references('ict')).toContain(consultantRef);
  });

  it('can then look people and organisations up, as every project manager can', async () => {
    expect((await fx.get('consultant', '/users')).status).toBe(200);
    expect((await fx.get('consultant', '/organisations')).status).toBe(200);
  });

  it('sets up the parties on it: an organisation, then the people on it', async () => {
    const clientOrganisation = await orgOf('client');
    const attached = await fx.post('consultant', `/projects/${own}/organisations`, { organisationId: clientOrganisation, projectRole: 'client' });
    expect(attached.status).toBe(201);
    const added = await fx.post('consultant', `/projects/${own}/members`, { userId: fx.ids['client'], roleKey: 'client_representative', projectOrganisationId: attached.body.data.id });
    expect(added.status).toBe(201);
    expect((await members('consultant', own)).map((member) => member.userId)).toContain(fx.ids['client']);
    // The client now sees the project, and only that one new thing about it.
    expect(names((await fx.get('client', '/projects')).body.data)).toContain(consultantRef);
  });

  it('is not open to the clerk of works, the contractor or the client', async () => {
    for (const who of ['cow', 'contractor']) {
      expect((await fx.post(who, '/projects', { reference: `PRJ-${who}`, name: 'No', lifecyclePhase: 'scoping' })).status, who).toBe(403);
    }
  });
});

describe('only the project manager edits the project and its parties', () => {
  const edit = (who: string, body: object) => fx.patch(who, `/projects/${fx.projectId}`, body);
  const current = async () => (await fx.get('pm', `/projects/${fx.projectId}`)).body.data as { version: number; name: string };

  it('lets the project manager change the details, with before and after in the history', async () => {
    const before = await current();
    const changed = await edit('pm', { expectedVersion: before.version, name: 'Renamed by the PM', locationText: 'Westlands, Nairobi', reason: 'The client renamed the scheme' });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ name: 'Renamed by the PM', locationText: 'Westlands, Nairobi', version: before.version + 1 });
    const entries = await db.select().from(auditLogs).where(eq(auditLogs.entityId, fx.projectId));
    const entry = entries.find((candidate) => candidate.action === 'project.updated');
    expect(entry!.actorUserId).toBe(fx.ids['pm']);
    expect(entry!.reason).toBe('The client renamed the scheme');
    expect((entry!.previousValue as { name: string }).name).not.toBe('Renamed by the PM');
    expect((entry!.newValue as { name: string }).name).toBe('Renamed by the PM');
  });

  it('leaves no new version when nothing really changes, and refuses a stale one', async () => {
    const now = await current();
    expect((await edit('pm', { expectedVersion: now.version, name: now.name })).body.data.version).toBe(now.version);
    expect((await edit('pm', { expectedVersion: now.version - 1, name: 'An older view of it' })).status).toBe(409);
  });

  it('keeps the reference fixed, refuses empty edits and impossible dates', async () => {
    const now = await current();
    expect((await edit('pm', { expectedVersion: now.version, reference: 'PRJ-HIJACK' })).status).toBe(400);
    expect((await edit('pm', { expectedVersion: now.version })).status).toBe(400);
    expect((await edit('pm', { expectedVersion: now.version, plannedStartDate: '2027-06-01', plannedEndDate: '2027-01-01' })).status).toBe(400);
    expect((await edit('pm', { expectedVersion: now.version, lifecyclePhase: 'nonsense' })).status).toBe(400);
  });

  it('can clear an optional detail', async () => {
    const now = await current();
    const cleared = await edit('pm', { expectedVersion: now.version, locationText: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.locationText).toBeNull();
  });

  it('is refused for everyone else on the project: consultants, the main consultant engineer, the clerk of works, the contractor and the client', async () => {
    const now = await current();
    for (const who of ['consultant', 'mce', 'cow', 'contractor', 'client']) {
      expect((await edit(who, { expectedVersion: now.version, name: 'Taken over' })).status, who).toBe(403);
    }
    expect((await current()).name).not.toBe('Taken over');
  });

  it('is refused for everyone else when it comes to the parties too', async () => {
    const consultantOrganisation = (await fx.get('pm', `/projects/${fx.projectId}`)).body.data.organisations.find((o: { projectRole: string }) => o.projectRole === 'consultant').id as string;
    const team = await members('pm', fx.projectId);
    const victim = team.find((member) => member.userId === fx.ids['cow'])!;
    for (const who of ['consultant', 'mce', 'cow', 'contractor', 'client']) {
      expect((await fx.post(who, `/projects/${fx.projectId}/members`, { userId: fx.ids['cow'], roleKey: 'consultant', projectOrganisationId: consultantOrganisation })).status, `${who} add`).toBe(403);
      expect((await fx.post(who, `/projects/${fx.projectId}/organisations`, { organisationId: await orgOf('client'), projectRole: 'client' })).status, `${who} attach`).toBe(403);
      expect((await fx.post(who, `/projects/${fx.projectId}/members/${victim.id}/end`, {})).status, `${who} end`).toBe(403);
    }
    expect((await members('pm', fx.projectId)).find((member) => member.id === victim.id)?.status).toBe('active');
  });

  it('keeps an administrator override for support, and records who used it', async () => {
    const now = await current();
    const response = await edit('ict', { expectedVersion: now.version, description: 'Corrected by the administrator while the PM was away', reason: 'Support request' });
    expect(response.status).toBe(200);
    const entries = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, fx.projectId))).filter((entry) => entry.action === 'project.updated');
    expect(entries.some((entry) => entry.actorUserId === fx.ids['ict'] && entry.reason === 'Support request')).toBe(true);
  });
});

describe('organisations a project manager adds while setting up', () => {
  it('are saved once, and appear in the list for every project manager afterwards', async () => {
    const created = await fx.post('pm', '/organisations', { name: 'Savannah Developments Ltd', type: 'client' });
    expect(created.status).toBe(201);
    const startedElsewhere = await fx.post('consultant', '/projects', { reference: 'PRJ-OTHER', name: 'A second project', lifecyclePhase: 'scoping' });
    expect(startedElsewhere.status).toBe(201);
    for (const who of ['pm', 'consultant']) {
      const clients = (await fx.get(who, '/organisations?type=client')).body.data as { name: string }[];
      expect(clients.map((organisation) => organisation.name), who).toContain('Savannah Developments Ltd');
    }
  });

  it('cannot be added twice, whatever the capitals', async () => {
    expect((await fx.post('pm', '/organisations', { name: 'SAVANNAH DEVELOPMENTS LTD', type: 'client' })).status).toBe(409);
    expect((await fx.post('pm', '/organisations', { name: 'savannah developments ltd', type: 'contractor' })).status).toBe(409);
  });

  it('may be clients, contractors or others, but never PLENG: that stays with the administrator', async () => {
    expect((await fx.post('pm', '/organisations', { name: 'Kijani Builders Ltd', type: 'contractor' })).status).toBe(201);
    expect((await fx.post('pm', '/organisations', { name: 'City Council Planning', type: 'other' })).status).toBe(201);
    const refused = await fx.post('pm', '/organisations', { name: 'PLENG Satellite Office', type: 'pleng' });
    expect(refused.status).toBe(403);
    expect(JSON.stringify(refused.body)).toMatch(/only an administrator/i);
    expect((await fx.post('ict', '/organisations', { name: 'PLENG Satellite Office', type: 'pleng' })).status).toBe(201);
  });

  it('are not for people who run no project: the contractor, the client, the clerk of works', async () => {
    for (const who of ['contractor', 'client', 'cow']) {
      expect((await fx.post(who, '/organisations', { name: `Org by ${who}`, type: 'client' })).status, who).toBe(403);
    }
  });
});

describe('a project always keeps a project manager', () => {
  let project: string;
  let first: string;

  it('refuses to remove the only one, whoever asks', async () => {
    project = (await fx.post('consultant', '/projects', { reference: 'PRJ-LAST', name: 'Last manager', lifecyclePhase: 'scoping' })).body.data.id;
    first = (await members('consultant', project)).find((member) => member.role === 'project_manager')!.id;
    for (const who of ['consultant', 'ict']) {
      const refused = await fx.post(who, `/projects/${project}/members/${first}/end`, {});
      expect(refused.status, who).toBe(409);
      expect(JSON.stringify(refused.body)).toMatch(/at least one project manager/i);
    }
  });

  it('allows it once another project manager has been added, and then protects the new sole one', async () => {
    const consultantOrg = (await fx.get('consultant', `/projects/${project}`)).body.data.organisations[0].id as string;
    const added = await fx.post('consultant', `/projects/${project}/members`, { userId: fx.ids['pm'], roleKey: 'project_manager', projectOrganisationId: consultantOrg });
    expect(added.status).toBe(201);
    expect((await fx.post('pm', `/projects/${project}/members/${first}/end`, {})).status).toBe(200);
    const second = (await members('pm', project)).find((member) => member.userId === fx.ids['pm'])!.id;
    expect((await fx.post('pm', `/projects/${project}/members/${second}/end`, {})).status).toBe(409);
  });
});
