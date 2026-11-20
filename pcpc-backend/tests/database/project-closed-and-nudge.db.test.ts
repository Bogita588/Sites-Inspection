import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { users } from '../../src/database/schema/users.js';
import { buildFixture, CSRF, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
let clientOrgId = '';
let n = 0;

beforeAll(async () => {
  fx = await buildFixture();
  clientOrgId = (await db.select({ id: users.organisationId }).from(users).where(eq(users.id, fx.ids['client']!)))[0]!.id;
});

async function newProject(lifecyclePhase: string) {
  n += 1;
  const made = await fx.post('ict', '/projects', { reference: `CN-${n}`, name: `Closed nudge ${n}`, clientOrganisationId: clientOrgId, projectManagerUserId: fx.ids['pm'], lifecyclePhase });
  expect(made.status).toBe(201);
  return made.body.data.id as string;
}
const versionOf = async (id: string) => (await fx.get('ict', `/projects/${id}`)).body.data.version as number;
const setPhase = async (who: string, id: string, toPhase: string, note?: string) =>
  fx.post(who, `/projects/${id}/phase`, { expectedVersion: await versionOf(id), toPhase, ...(note ? { note } : {}) });
const nudge = async (id: string, who = 'pm') => (await fx.get(who, `/projects/${id}/overview`)).body.data.phaseNudge as { suggestedPhase: string; reason: string } | null;

describe('a closed project', () => {
  it('can only be read, by the project manager and everyone else on it', async () => {
    const id = await newProject('completed');
    expect((await setPhase('pm', id, 'closed')).status).toBe(200);
    const observation = await fx.post('pm', `/projects/${id}/observations`, { description: 'Anything' });
    expect(observation.status).toBe(403);
    expect(JSON.stringify(observation.body)).toMatch(/closed/i);
    const refused = await fx.post('pm', `/projects/${id}/organisations`, { organisationId: clientOrgId, projectRole: 'client' });
    expect(refused.status).toBe(403);
    expect(JSON.stringify(refused.body)).toMatch(/closed/i);
    // Not even the project manager's right to edit the details reaches a closed project: only the platform-wide right does.
    const edit = await fx.patch('pm', `/projects/${id}`, { expectedVersion: await versionOf(id), county: 'Kisumu' });
    expect(edit.status).toBe(403);
    expect(JSON.stringify(edit.body)).toMatch(/closed/i);
    // Reading still works for the team.
    for (const who of ['pm', 'mce', 'ict']) expect((await fx.get(who, `/projects/${id}`)).status, who).toBe(200);
  });

  it('can still be changed by the ICT administrator and the Project Lead', async () => {
    const id = await newProject('completed');
    await setPhase('pm', id, 'closed');
    const edited = await fx.patch('mce', `/projects/${id}`, { expectedVersion: await versionOf(id), county: 'Kisumu' });
    expect(edited.status).toBe(200);
    expect((await fx.post('ict', `/projects/${id}/organisations`, { organisationId: clientOrgId, projectRole: 'client' })).status).not.toBe(403);
  });

  it('is open again as soon as it is reopened', async () => {
    const id = await newProject('completed');
    await setPhase('pm', id, 'closed');
    expect((await setPhase('mce', id, 'in_progress', 'Rework found')).status).toBe(200);
    expect((await fx.post('pm', `/projects/${id}/organisations`, { organisationId: clientOrgId, projectRole: 'client' })).status).not.toBe(403);
  });

  it('tells a person who is not signed in to sign in, not that the project is closed', async () => {
    const id = await newProject('completed');
    await setPhase('pm', id, 'closed');
    expect((await request(fx.app).post(`/api/v1/projects/${id}/observations`).set(CSRF).send({})).status).toBe(401);
  });

  it('does not touch projects that are not closed', async () => {
    const id = await newProject('tendering');
    expect((await fx.post('pm', `/projects/${id}/organisations`, { organisationId: clientOrgId, projectRole: 'client' })).status).not.toBe(403);
  });
});

describe('the phase nudge for the project manager', () => {
  it('says nothing for a project with no site work', async () => {
    expect(await nudge(await newProject('tendering'))).toBeNull();
  });

  it('suggests In Progress once site work has been recorded before that phase', async () => {
    const id = await newProject('tendering');
    const made = await fx.post('consultant', `/projects/${id}/instructions`, { instructionType: 'work_sequence', dueDate: '2099-01-01', body: 'Do the work described here' });
    // The consultant is not on this project, so use the project's own manager to write it.
    const written = made.status === 201 ? made : await fx.post('pm', `/projects/${id}/instructions`, { instructionType: 'work_sequence', dueDate: '2099-01-01', body: 'Do the work described here' });
    expect(written.status).toBe(201);
    expect((await fx.post('pm', `/projects/${id}/instructions/${written.body.data.id}/transitions`, { to: 'issued' })).status).toBe(200);
    expect(await nudge(id)).toMatchObject({ suggestedPhase: 'in_progress' });
    // Moving it to In Progress ends the nudge. Nothing moved it by itself.
    expect((await fx.get('ict', `/projects/${id}`)).body.data.lifecyclePhase).toBe('tendering');
    await setPhase('pm', id, 'in_progress');
    expect(await nudge(id)).toBeNull();
  });

  it('suggests Completed when the latest signed-off report verifies 100%, and not for a lower figure', async () => {
    const partial = await fx.post('contractor', `/projects/${fx.projectId}/progress/reports`, { periodStart: '2026-11-09', periodEnd: '2026-11-15', narrative: 'Most of the works are done.', reportedPercent: 60 });
    expect(partial.status).toBe(201);
    await fx.post('contractor', `/projects/${fx.projectId}/progress/reports/${partial.body.data.id}/submit`, { expectedVersion: partial.body.data.version });
    const sign = async (id: string, version: number) => fx.post('pm', `/projects/${fx.projectId}/progress/reports/${id}/sign-off`, { expectedVersion: version, publish: true });
    const submitted = (await fx.get('pm', `/projects/${fx.projectId}/progress/reports/${partial.body.data.id}`)).body.data;
    expect((await sign(submitted.id, submitted.version)).status).toBe(200);
    expect(await nudge(fx.projectId)).toBeNull();

    const full = await fx.post('contractor', `/projects/${fx.projectId}/progress/reports`, { periodStart: '2026-11-16', periodEnd: '2026-11-22', narrative: 'All the works are done.', reportedPercent: 100 });
    await fx.post('contractor', `/projects/${fx.projectId}/progress/reports/${full.body.data.id}/submit`, { expectedVersion: full.body.data.version });
    const current = (await fx.get('pm', `/projects/${fx.projectId}/progress/reports/${full.body.data.id}`)).body.data;
    expect((await sign(current.id, current.version)).status).toBe(200);
    expect(await nudge(fx.projectId)).toMatchObject({ suggestedPhase: 'completed' });
    // Once the project is Completed there is nothing left to suggest.
    await setPhase('pm', fx.projectId, 'completed');
    expect(await nudge(fx.projectId)).toBeNull();
  });

  it('is for the project manager only', async () => {
    const id = await newProject('tendering');
    for (const who of ['ict', 'mce']) expect((await fx.get(who, `/projects/${id}/overview`)).body.data.phaseNudge, who).toBeNull();
  });
});
