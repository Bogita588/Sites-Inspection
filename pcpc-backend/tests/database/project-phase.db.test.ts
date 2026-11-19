import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { users } from '../../src/database/schema/users.js';
import { buildFixture, CSRF, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
let clientOrgId = '';
let n = 0;

beforeAll(async () => {
  fx = await buildFixture();
  clientOrgId = (await db.select({ id: users.organisationId }).from(users).where(eq(users.id, fx.ids['client']!)))[0]!.id;
});

const raw = (who: string, payload: object) => request(fx.app).post('/api/v1/projects').set(CSRF).set('Cookie', fx.jar[who]!).send(payload);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date());
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** A new project in the given phase, managed by the fixture's project manager. */
async function newProject(lifecyclePhase = 'tendering') {
  n += 1;
  const made = await raw('ict', { reference: `PH-${n}`, name: `Phase project ${n}`, clientOrganisationId: clientOrgId, projectManagerUserId: fx.ids['pm'], lifecyclePhase });
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  return { id, version: made.body.data.version as number, name: made.body.data.name as string };
}
const change = (who: string, id: string, body: object) => fx.post(who, `/projects/${id}/phase`, body);
const history = async (who: string, id: string) => (await fx.get(who, `/projects/${id}/phase-history`)).body.data as { fromPhase: string | null; toPhase: string; note: string | null; effectiveDate: string; changedByName: string }[];
const versionOf = async (id: string) => (await fx.get('ict', `/projects/${id}`)).body.data.version as number;

describe('who may change a project\'s phase', () => {
  it('is the project manager, the Project Lead and the ICT administrator', async () => {
    const { id } = await newProject();
    for (const [who, phase] of [['pm', 'in_progress'], ['mce', 'completed'], ['ict', 'in_progress']] as const) {
      const response = await change(who, id, { expectedVersion: await versionOf(id), toPhase: phase });
      expect(response.status, who).toBe(200);
      expect(response.body.data.lifecyclePhase).toBe(phase);
    }
  });

  it('is nobody else: consultants, the clerk of works, the contractor and the client', async () => {
    const { id } = await newProject();
    for (const who of ['consultant', 'cow', 'contractor', 'client']) {
      expect((await change(who, id, { expectedVersion: 1, toPhase: 'in_progress' })).status, who).toBe(403);
    }
    expect((await fx.get('ict', `/projects/${id}`)).body.data.lifecyclePhase).toBe('tendering');
  });

  it('does not reach the project manager of a different project', async () => {
    const { id } = await newProject();
    // The fixture's project manager is on another project too, but a person who is on none of this project's team has no say.
    const elsewhere = await raw('ict', { reference: 'PH-ELSE', name: 'Elsewhere', clientOrganisationId: clientOrgId, projectManagerUserId: fx.ids['consultant'] });
    expect((await change('consultant', id, { expectedVersion: 1, toPhase: 'in_progress' })).status).toBe(403);
    expect((await change('consultant', elsewhere.body.data.id, { expectedVersion: 1, toPhase: 'in_progress' })).status).toBe(200);
  });
});

describe('the history', () => {
  it('starts with the phase the project was created in', async () => {
    const { id } = await newProject('design_stage');
    const lines = await history('pm', id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ fromPhase: null, toPhase: 'design_stage', effectiveDate: today() });
  });

  it('records each change with before, after, the day it began, the note and who made it', async () => {
    const { id } = await newProject();
    await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'in_progress', effectiveDate: daysAgo(2), note: 'Contractor on site' });
    const lines = await history('mce', id);
    expect(lines.map((line) => line.toPhase)).toEqual(['tendering', 'in_progress']);
    expect(lines[1]).toMatchObject({ fromPhase: 'tendering', toPhase: 'in_progress', effectiveDate: daysAgo(2), note: 'Contractor on site' });
    expect(lines[1]!.changedByName).toBeTruthy();
  });

  it('writes an audit entry with the old and new phase and the reason', async () => {
    const { id } = await newProject();
    await change('mce', id, { expectedVersion: await versionOf(id), toPhase: 'on_hold', note: 'Waiting for funds' });
    const rows = await db.select().from(auditLogs).where(eq(auditLogs.projectId, id));
    const entry = rows.find((row) => row.action === 'project.phase_changed');
    expect(entry?.previousValue).toMatchObject({ lifecyclePhase: 'tendering' });
    expect(entry?.newValue).toMatchObject({ lifecyclePhase: 'on_hold' });
    expect(entry?.reason).toBe('Waiting for funds');
  });

  it('is shown to PLENG and kept from the contractor and the client, who still see the current phase', async () => {
    const { id } = await newProject();
    await fx.post('ict', `/projects/${id}/organisations`, { organisationId: (await db.select({ id: users.organisationId }).from(users).where(eq(users.id, fx.ids['contractor']!)))[0]!.id, projectRole: 'contractor' });
    for (const who of ['ict', 'pm', 'mce']) expect((await fx.get(who, `/projects/${id}/phase-history`)).status, who).toBe(200);
    // Contractor and client on the fixture project are not on this one, so they are refused either way; check on the fixture project itself.
    for (const who of ['contractor', 'client']) {
      expect((await fx.get(who, `/projects/${fx.projectId}/phase-history`)).status, who).toBe(403);
      expect((await fx.get(who, `/projects/${fx.projectId}`)).body.data.lifecyclePhase).toBeTruthy();
    }
    expect((await fx.get('consultant', `/projects/${fx.projectId}/phase-history`)).status).toBe(200);
  });

  it('cannot be edited through the project details any more', async () => {
    const { id, version } = await newProject();
    expect((await fx.patch('ict', `/projects/${id}`, { expectedVersion: version, lifecyclePhase: 'completed' })).status).toBe(400);
  });
});

describe('the rules of a change', () => {
  it('lets a project jump to any phase, but not to the one it is already in', async () => {
    const { id } = await newProject('design_stage');
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'pending_ter_approval' })).status).toBe(200);
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'pending_ter_approval' })).status).toBe(409);
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'implementation' })).status).toBe(400);
  });

  it('wants a note to put a project on hold, and not for other phases', async () => {
    const { id } = await newProject();
    const bare = await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'on_hold' });
    expect(bare.status).toBe(400);
    expect(JSON.stringify(bare.body)).toMatch(/why/i);
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'on_hold', note: 'Funds delayed' })).status).toBe(200);
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'tendering' })).status).toBe(200);
  });

  it('allows an earlier start day, but not a future one or one before the current phase began', async () => {
    const { id } = await newProject();
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'in_progress', effectiveDate: daysAgo(-5) })).status).toBe(400);
    // A project entered today may truly have been in its phase for months, so the first change can start long ago.
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'in_progress', effectiveDate: daysAgo(10) })).status).toBe(200);
    // After that, the next one cannot begin before the day the last one did.
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'completed', effectiveDate: daysAgo(12) })).status).toBe(400);
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'completed', effectiveDate: daysAgo(1) })).status).toBe(200);
  });

  it('refuses a stale version and changes nothing', async () => {
    const { id, version } = await newProject();
    expect((await change('pm', id, { expectedVersion: version, toPhase: 'in_progress' })).status).toBe(200);
    expect((await change('mce', id, { expectedVersion: version, toPhase: 'completed' })).status).toBe(409);
    expect((await fx.get('ict', `/projects/${id}`)).body.data.lifecyclePhase).toBe('in_progress');
    expect(await history('ict', id)).toHaveLength(2);
  });
});

describe('a closed project', () => {
  it('can be closed by the project manager, and reopened only by the ICT administrator or the Project Lead, with a reason and the phase of their choice', async () => {
    const { id } = await newProject('completed');
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'closed' })).status).toBe(200);
    expect((await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'in_progress', note: 'Rework found' })).status).toBe(403);
    const noReason = await change('mce', id, { expectedVersion: await versionOf(id), toPhase: 'in_progress' });
    expect(noReason.status).toBe(400);
    expect((await change('mce', id, { expectedVersion: await versionOf(id), toPhase: 'in_progress', note: 'Rework found' })).status).toBe(200);
    expect((await history('ict', id)).map((line) => line.toPhase)).toEqual(['completed', 'closed', 'in_progress']);
  });
});

describe('telling people', () => {
  it('sends a bell message to the project managers and the Project Lead, and not to the person who made the change', async () => {
    const { id, name } = await newProject();
    await change('pm', id, { expectedVersion: await versionOf(id), toPhase: 'in_progress' });
    const inbox = async (who: string) => (await fx.get(who, '/me/notifications?limit=50')).body.data.items as { event: string; title: string; body: string | null }[];
    const lead = (await inbox('mce')).filter((item) => item.event === 'project.phase_changed');
    expect(lead.some((item) => item.body?.includes(name) && item.title.includes('In Progress'))).toBe(true);
    expect((await inbox('pm')).some((item) => item.event === 'project.phase_changed' && item.body?.includes(name))).toBe(false);
    // The Project Lead acting tells the project manager instead.
    await change('mce', id, { expectedVersion: await versionOf(id), toPhase: 'completed' });
    expect((await inbox('pm')).some((item) => item.event === 'project.phase_changed')).toBe(true);
    expect((await inbox('contractor')).some((item) => item.event === 'project.phase_changed')).toBe(false);
  });
});
