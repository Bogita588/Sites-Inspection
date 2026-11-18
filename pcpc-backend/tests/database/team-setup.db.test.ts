import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { users } from '../../src/database/schema/users.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});

interface Member { userId: string; role: string; status: string; organisationName: string; organisationRole: string }
const members = async (projectId: string) => (await fx.get('consultant', `/projects/${projectId}/members`)).body.data as Member[];
const newProject = async (name: string) => (await fx.post('consultant', '/projects', { name, lifecyclePhase: 'implementation' })).body.data.id as string;
const person = (key: string, roleKey: string, disciplineKey?: string) => ({ userId: fx.ids[key], roleKey, ...(disciplineKey ? { disciplineKey } : {}) });

describe('ticking people to set up a project team', () => {
  it('puts everyone on in one go, and brings each organisation onto the project with the role that suits its kind', async () => {
    const projectId = await newProject('Team one');
    const response = await fx.post('consultant', `/projects/${projectId}/team`, {
      people: [person('pm', 'project_manager'), person('contractor', 'contractor_representative'), person('client', 'client_representative')],
    });
    expect(response.status).toBe(201);
    expect(response.body.data.added).toHaveLength(3);
    expect(response.body.data.organisationsAdded.map((o: { projectRole: string }) => o.projectRole).sort()).toEqual(['client', 'contractor']);
    const team = await members(projectId);
    const byUser = (key: string) => team.find((m) => m.userId === fx.ids[key])!;
    expect(byUser('contractor').organisationRole).toBe('contractor');
    expect(byUser('client').organisationRole).toBe('client');
    expect(byUser('pm').organisationRole).toBe('consultant');
    expect(byUser('pm').role).toBe('project_manager');
  });

  it('places the clerk of works under the client organisation, whichever organisation they work for', async () => {
    const projectId = await newProject('Team clerk');
    const response = await fx.post('consultant', `/projects/${projectId}/team`, { people: [person('cow', 'clerk_of_works'), person('client', 'client_representative')] });
    expect(response.status).toBe(201);
    const cow = (await members(projectId)).find((m) => m.userId === fx.ids['cow'])!;
    expect(cow.organisationRole).toBe('client');
    expect(cow.role).toBe('clerk_of_works');
  });

  it('adds nobody when something is wrong: a clerk of works with no client organisation on the project', async () => {
    const projectId = await newProject('Team all or nothing');
    const response = await fx.post('consultant', `/projects/${projectId}/team`, { people: [person('pm', 'project_manager'), person('cow', 'clerk_of_works')] });
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/client organisation/i);
    expect((await members(projectId)).map((m) => m.userId)).toEqual([fx.ids['consultant']]);
  });

  it('leaves people already on the project alone and says so', async () => {
    const projectId = await newProject('Team repeat');
    await fx.post('consultant', `/projects/${projectId}/team`, { people: [person('pm', 'project_manager')] });
    const again = await fx.post('consultant', `/projects/${projectId}/team`, { people: [person('pm', 'consultant'), person('contractor', 'contractor_representative')] });
    expect(again.status).toBe(201);
    expect(again.body.data.added.map((a: { userId: string }) => a.userId)).toEqual([fx.ids['contractor']]);
    expect(again.body.data.skipped.map((s: { userId: string }) => s.userId)).toEqual([fx.ids['pm']]);
    expect((await members(projectId)).filter((m) => m.userId === fx.ids['pm'])).toHaveLength(1);
  });

  it('asks which role an organisation of another kind takes, and uses the answer', async () => {
    const [other] = await db.insert(organisations).values({ name: 'Surveyors Ltd', type: 'other' }).returning({ id: organisations.id });
    const [surveyor] = await db.insert(users).values({ organisationId: other!.id, email: 'surveyor@test.local', fullName: 'Sam Surveyor', status: 'active' }).returning({ id: users.id });
    const projectId = await newProject('Team other');
    const body = { people: [{ userId: surveyor!.id, roleKey: 'consultant' }] };
    const refused = await fx.post('consultant', `/projects/${projectId}/team`, body);
    expect(refused.status).toBe(400);
    expect(refused.body.error.message).toMatch(/Surveyors Ltd/);
    const accepted = await fx.post('consultant', `/projects/${projectId}/team`, { ...body, organisationRoles: { [other!.id]: 'consultant' } });
    expect(accepted.status).toBe(201);
    expect((await members(projectId)).find((m) => m.userId === surveyor!.id)?.organisationRole).toBe('consultant');
  });

  it('refuses a disabled person, a person listed twice and a role that does not exist', async () => {
    const projectId = await newProject('Team refusals');
    await db.update(users).set({ status: 'disabled' }).where(eq(users.id, fx.ids['mce']!));
    expect((await fx.post('consultant', `/projects/${projectId}/team`, { people: [person('mce', 'consultant')] })).status).toBe(400);
    await db.update(users).set({ status: 'active' }).where(eq(users.id, fx.ids['mce']!));
    expect((await fx.post('consultant', `/projects/${projectId}/team`, { people: [person('pm', 'consultant'), person('pm', 'consultant')] })).status).toBe(400);
    expect((await fx.post('consultant', `/projects/${projectId}/team`, { people: [person('pm', 'main_consultant')] })).status).toBe(400);
    expect((await fx.post('consultant', `/projects/${projectId}/team`, { people: [] })).status).toBe(400);
  });

  it('is for the project manager and the administrator, not for the contractor, the client or someone off the project', async () => {
    const projectId = await newProject('Team permissions');
    for (const who of ['contractor', 'client', 'cow', 'pm']) {
      expect((await fx.post(who, `/projects/${projectId}/team`, { people: [person('mce', 'consultant')] })).status, who).toBe(403);
    }
    expect((await fx.post('ict', `/projects/${projectId}/team`, { people: [person('mce', 'consultant')] })).status).toBe(201);
  });

  it('writes who was added, and which organisations joined, in the history', async () => {
    const projectId = await newProject('Team audit');
    await fx.post('consultant', `/projects/${projectId}/team`, { people: [person('contractor', 'contractor_representative')] });
    const rows = await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.projectId, projectId));
    const actions = rows.map((r) => r.action);
    expect(actions).toContain('project.organisation_added');
    expect(actions).toContain('project.member_added');
  });
});

describe("a person's usual role", () => {
  it('is set when someone is invited and changed later, from the assignable roles only', async () => {
    const created = await fx.post('ict', '/users', { organisationId: (await db.select({ id: users.organisationId }).from(users).where(eq(users.id, fx.ids['pm']!)))[0]!.id, email: 'new.person@test.local', fullName: 'New Person', usualRoleKey: 'consultant' });
    expect(created.status).toBe(201);
    const id = created.body.data.user.id as string;
    expect(created.body.data.user.usualRoleKey).toBe('consultant');
    const changed = await fx.patch('ict', `/users/${id}`, { usualRoleKey: 'project_manager' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.usualRoleKey).toBe('project_manager');
    expect((await fx.patch('ict', `/users/${id}`, { usualRoleKey: 'ict_admin' })).status).toBe(400);
    const cleared = await fx.patch('ict', `/users/${id}`, { usualRoleKey: null });
    expect(cleared.body.data.usualRoleKey).toBeNull();
    const listed = (await fx.get('ict', '/users')).body.data as { id: string; usualRoleKey: string | null }[];
    expect(listed.find((u) => u.id === id)?.usualRoleKey).toBeNull();
  });
});
