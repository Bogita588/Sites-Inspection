import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { roles, userSystemRoles } from '../../src/database/schema/access-control.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { users } from '../../src/database/schema/users.js';
import { hashPassword } from '../../src/features/auth/index.js';
import { buildFixture, CSRF, PASSWORD, type Fixture } from '../setup/fixture.js';

let fx: Fixture;

/** A main consultant holds a SYSTEM role: no membership on any project. */
async function addSystemMainConsultant(): Promise<void> {
  const [pleng] = await db.select({ id: organisations.id }).from(organisations).where(eq(organisations.type, 'pleng')).limit(1);
  const [row] = await db
    .insert(users)
    .values({ organisationId: pleng!.id, email: 'smce@test.local', passwordHash: await hashPassword(PASSWORD), fullName: 'smce', status: 'active' })
    .returning({ id: users.id });
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, 'main_consultant'));
  await db.insert(userSystemRoles).values({ userId: row!.id, roleId: role!.id });
  const login = await request(fx.app).post('/api/v1/auth/login').set(CSRF).send({ email: 'smce@test.local', password: PASSWORD });
  expect(login.status).toBe(200);
  const header = login.headers['set-cookie'] as unknown as string[];
  fx.jar['smce'] = header.map((cookie) => cookie.split(';')[0] ?? '');
  fx.ids['smce'] = row!.id;
}

beforeAll(async () => {
  fx = await buildFixture();
  await addSystemMainConsultant();
});

describe('a project manager creates and runs projects', () => {
  let newProjectId: string;

  it('may create a project, and is placed on it as its project manager', async () => {
    const created = await fx.post('pm', '/projects', { reference: 'PRJ-PM-1', name: 'Built by the PM', lifecyclePhase: 'implementation' });
    expect(created.status).toBe(201);
    newProjectId = created.body.data.id as string;
    // Nobody types a reference: the system generates it, and ignores one that is sent.
    expect(created.body.data.reference).toMatch(/^PRJ-\d{4}$/);
    expect(created.body.data.reference).not.toBe('PRJ-PM-1');

    const members = await fx.get('pm', `/projects/${newProjectId}/members`);
    expect(members.status).toBe(200);
    const me = (members.body.data as { userId: string; roleKey?: string; role?: string }[]).find((m) => m.userId === fx.ids['pm']);
    expect(me, 'the creator is a member').toBeTruthy();
    expect(me!.roleKey ?? me!.role).toBe('project_manager');
  });

  it('puts the PM\'s own organisation on the project as the consultant', async () => {
    const project = await fx.get('pm', `/projects/${newProjectId}`);
    const organisationsOnProject = project.body.data.organisations as { projectRole: string; organisationName?: string }[];
    expect(organisationsOnProject.map((o) => o.projectRole)).toEqual(['consultant']);
  });

  it('records who created it and how they got on it', async () => {
    const entries = await db.select({ action: auditLogs.action, actor: auditLogs.actorUserId }).from(auditLogs).where(eq(auditLogs.projectId, newProjectId));
    expect(entries.map((entry) => entry.action).sort()).toEqual(['project.created', 'project.member_added']);
    for (const entry of entries) expect(entry.actor).toBe(fx.ids['pm']);
  });

  it('gives every project its own generated reference, in order, so two projects can never share one', async () => {
    const first = await fx.post('pm', '/projects', { name: 'Same name', lifecyclePhase: 'implementation' });
    const second = await fx.post('pm', '/projects', { name: 'Same name', lifecyclePhase: 'implementation' });
    expect([first.status, second.status]).toEqual([201, 201]);
    const [a, b] = [first.body.data.reference as string, second.body.data.reference as string];
    expect(a).toMatch(/^PRJ-\d{4}$/);
    expect(b).toMatch(/^PRJ-\d{4}$/);
    expect(Number(b.slice(4))).toBeGreaterThan(Number(a.slice(4)));
  });

  let elsewhereId = '';
  it('sees their own projects only, not every project', async () => {
    elsewhereId = (await fx.post('ict', '/projects', { name: 'Not the PM\'s', lifecyclePhase: 'implementation' })).body.data.id as string;
    const mine = await fx.get('pm', '/projects');
    const ids = (mine.body.data as { id: string }[]).map((p) => p.id);
    expect(ids).toContain(newProjectId);
    expect(ids).toContain(fx.projectId);
    expect(ids).not.toContain(elsewhereId);
  });

  it('can look up people and organisations to add them, which was refused before', async () => {
    expect((await fx.get('pm', '/users')).status).toBe(200);
    expect((await fx.get('pm', '/organisations')).status).toBe(200);
  });

  it('cannot invite or manage users', async () => {
    const invited = await fx.post('pm', '/users', { organisationId: '00000000-0000-7000-8000-000000000000', email: 'x@test.local', fullName: 'X' });
    expect(invited.status).toBe(403);
  });

  it('is not open to the clerk of works, the contractor or the client, who can neither create projects nor look people up', async () => {
    for (const who of ['cow', 'contractor', 'client']) {
      const created = await fx.post(who, '/projects', { reference: `PRJ-${who}`, name: 'No', lifecyclePhase: 'implementation' });
      expect(created.status, `${who} create`).toBe(403);
      expect((await fx.get(who, '/users')).status, `${who} list users`).toBe(403);
    }
  });

  it('does not let a consultant look people up until they run a project of their own', async () => {
    expect((await fx.get('consultant', '/users')).status).toBe(403);
  });
});

describe('the main consultant is a system role', () => {
  it('sees every project without being a member of any', async () => {
    const response = await fx.get('smce', '/projects');
    expect(response.status).toBe(200);
    const ids = (response.body.data as { id: string }[]).map((p) => p.id);
    expect(ids).toContain(fx.projectId);
    expect(ids.length).toBeGreaterThan(1);
  });

  it('sees what every party sees, and the drafts that only those who write can see', async () => {
    const note = await fx.post('consultant', `/projects/${fx.projectId}/observations`, { description: 'A note about the slab' });
    expect(note.status).toBe(201);
    const draft = await fx.post('consultant', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', body: 'A draft that is not yet issued' });
    for (const who of ['smce', 'contractor']) expect(((await fx.get(who, `/projects/${fx.projectId}/observations`)).body.data as { id: string }[]).map((o) => o.id), who).toContain(note.body.data.id);
    const drafts = async (who: string) => ((await fx.get(who, `/projects/${fx.projectId}/instructions`)).body.data as { id: string }[]).map((i) => i.id);
    expect(await drafts('contractor')).not.toContain(draft.body.data.id);
  });

  it('can open an inspection on any project and read its page, but writes nothing in it and cannot close one', async () => {
    const opened = await fx.post('smce', `/projects/${fx.projectId}/site-visits`, { purpose: 'Review of the Level 3 slab before the pour' });
    expect(opened.status).toBe(201);
    expect(opened.body.data.status).toBe('open');
    const page = await fx.get('smce', `/projects/${fx.projectId}/sim/${opened.body.data.id}`);
    expect(page.status).toBe(200);
    expect(page.body.data.canWrite).toBe(false);
    const note = await fx.post('smce', `/projects/${fx.projectId}/observations`, { description: 'Formwork looks complete', siteVisitId: opened.body.data.id });
    expect(note.status).toBe(403);
    const closing = await fx.post('smce', `/projects/${fx.projectId}/site-visits/${opened.body.data.id}/close`, { attendedUserIds: [fx.ids['consultant']] });
    expect(closing.status).toBe(403);
  });

  it('cannot issue instructions, verify work, create projects or manage people', async () => {
    expect((await fx.post('smce', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Nope', body: 'Not allowed to issue' })).status).toBe(403);
    expect((await fx.post('smce', '/projects', { reference: 'PRJ-NO', name: 'No', lifecyclePhase: 'implementation' })).status).toBe(403);
    expect((await fx.get('smce', '/users')).status).toBe(403);
  });
});

describe('nothing else changed', () => {
  it('the administrator still has no engineering authority', async () => {
    expect((await fx.post('ict', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Nope', body: 'Not allowed to issue' })).status).toBe(403);
  });

  it('a contractor still cannot create anything administrative', async () => {
    expect((await fx.post('contractor', `/projects/${fx.projectId}/members`, { userId: fx.ids['client'], roleKey: 'consultant', projectOrganisationId: fx.ids['contractorOrg'] })).status).toBe(403);
  });
});
