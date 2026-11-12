import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/database/index.js';
import { roles, userSystemRoles } from '../../src/database/schema/access-control.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { users } from '../../src/database/schema/users.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { withTransaction } from '../../src/database/transaction.js';
import { hashPassword } from '../../src/features/auth/index.js';
import { eq } from 'drizzle-orm';
import { resetDatabase } from '../setup/db.js';

const PASSWORD = 'correct-horse-battery';
const CSRF = { 'x-csrf-protection': '1' };
const app = createApp();

type Cookies = string[];

function cookiesFrom(response: request.Response): Cookies {
  const header = response.headers['set-cookie'] as string[] | string | undefined;
  const list = Array.isArray(header) ? header : header ? [header] : [];
  return list.map((cookie) => cookie.split(';')[0] ?? '').filter(Boolean);
}

async function login(email: string): Promise<Cookies> {
  const response = await request(app).post('/api/v1/auth/login').set(CSRF).send({ email, password: PASSWORD });
  expect(response.status, `login ${email}`).toBe(200);
  return cookiesFrom(response);
}

const post = (cookies: Cookies, path: string, body: object = {}) =>
  request(app).post(`/api/v1${path}`).set(CSRF).set('Cookie', cookies).send(body);
const patch = (cookies: Cookies, path: string, body: object = {}) =>
  request(app).patch(`/api/v1${path}`).set(CSRF).set('Cookie', cookies).send(body);
const get = (cookies: Cookies, path: string) => request(app).get(`/api/v1${path}`).set('Cookie', cookies);

const ids: Record<string, string> = {};
const jar: Record<string, Cookies> = {};
let projectId = '';
let visitId = '';
let internalObservationId = '';
let contractorObservationId = '';
let instructionId = '';

beforeAll(async () => {
  await withTransaction((tx) => seedReferenceData(tx));
  await resetDatabase();

  const insertOrg = async (name: string, type: 'pleng' | 'contractor' | 'client') => {
    const [row] = await db.insert(organisations).values({ name, type }).returning({ id: organisations.id });
    return row!.id;
  };
  const pleng = await insertOrg('PLENG', 'pleng');
  const builder = await insertOrg('BuildCo', 'contractor');
  const clientOrg = await insertOrg('ClientCo', 'client');
  ids['pleng'] = pleng;
  ids['builder'] = builder;
  ids['clientOrg'] = clientOrg;

  const passwordHash = await hashPassword(PASSWORD);
  const people = [
    ['ict', pleng],
    ['pm', pleng],
    ['consultant', pleng],
    ['mce', pleng],
    ['cow', pleng],
    ['contractor', builder],
    ['client', clientOrg],
  ] as const;
  for (const [key, organisationId] of people) {
    const [row] = await db
      .insert(users)
      .values({ organisationId, email: `${key}@test.local`, passwordHash, fullName: key, status: 'active' })
      .returning({ id: users.id });
    ids[key] = row!.id;
    jar[key] = await login(`${key}@test.local`);
  }
  const [ictRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, 'ict_admin'));
  await db.insert(userSystemRoles).values({ userId: ids['ict']!, roleId: ictRole!.id });
  // The ICT role was granted after login. Access is looked up per request, so no new login is needed.

  const created = await post(jar['ict']!, '/projects', { reference: 'PRJ-T-001', name: 'Test Project', lifecyclePhase: 'implementation' });
  expect(created.status).toBe(201);
  projectId = created.body.data.id as string;

  const linkOrg = async (organisationId: string, projectRole: string) => {
    const response = await post(jar['ict']!, `/projects/${projectId}/organisations`, { organisationId, projectRole });
    expect(response.status).toBe(201);
    return response.body.data.id as string;
  };
  const consultantOrg = await linkOrg(pleng, 'consultant');
  const contractorOrg = await linkOrg(builder, 'contractor');
  const clientProjectOrg = await linkOrg(clientOrg, 'client');
  ids['contractorOrg'] = contractorOrg;

  const members: [string, string, string][] = [
    ['pm', 'project_manager', consultantOrg],
    ['consultant', 'consultant', consultantOrg],
    ['mce', 'main_consultant_engineer', consultantOrg],
    ['cow', 'clerk_of_works', consultantOrg],
    ['contractor', 'contractor_representative', contractorOrg],
    ['client', 'client_representative', clientProjectOrg],
  ];
  for (const [key, roleKey, projectOrganisationId] of members) {
    const response = await post(jar['ict']!, `/projects/${projectId}/members`, { userId: ids[key], roleKey, projectOrganisationId });
    expect(response.status, `add ${key}`).toBe(201);
  }
});

describe('projects and membership', () => {
  it('requires authentication', async () => {
    expect((await request(app).get('/api/v1/projects')).status).toBe(401);
  });

  it('keeps project creation to administrators and consultants, and rejects duplicate references', async () => {
    for (const who of ['cow', 'contractor', 'client']) {
      expect((await post(jar[who]!, '/projects', { reference: 'PRJ-X-1', name: 'Nope' })).status, who).toBe(403);
    }
    expect((await post(jar['ict']!, '/projects', { reference: 'PRJ-T-001', name: 'Again' })).status).toBe(409);
    expect((await post(jar['consultant']!, '/projects', { reference: 'PRJ-T-001', name: 'Again' })).status).toBe(409);
  });

  it('rejects a member from the wrong organisation', async () => {
    const consultantOrg = (await get(jar['ict']!, `/projects/${projectId}`)).body.data.organisations.find(
      (o: { projectRole: string }) => o.projectRole === 'consultant',
    ).id as string;
    const response = await post(jar['ict']!, `/projects/${projectId}/members`, {
      userId: ids['contractor'],
      roleKey: 'consultant',
      projectOrganisationId: consultantOrg,
    });
    expect(response.status).toBe(400);
  });

  it('shows members only the projects they belong to', async () => {
    const mine = await get(jar['contractor']!, '/projects');
    expect(mine.body.data).toHaveLength(1);
    const all = await get(jar['ict']!, '/projects');
    expect(all.body.data.length).toBeGreaterThanOrEqual(1);
  });
});

describe('site visits', () => {
  it('lets the Clerk of Works request a visit and numbers it per project', async () => {
    const response = await post(jar['cow']!, `/projects/${projectId}/site-visits`, { visitType: 'cow_requested', purpose: 'Check slab reinforcement' });
    expect(response.status).toBe(201);
    expect(response.body.data.reference).toBe('SV-0001');
    expect(response.body.data.status).toBe('requested');
    visitId = response.body.data.id as string;
  });

  it('does not let a consultant approve, but lets the Main Consultant Engineer', async () => {
    const path = `/projects/${projectId}/site-visits/${visitId}/decision`;
    expect((await post(jar['consultant']!, path, { decision: 'approve' })).status).toBe(403);
    const approved = await post(jar['mce']!, path, { decision: 'approve', attendeeUserIds: [ids['consultant'], ids['cow']] });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('approved');
    expect((await post(jar['mce']!, path, { decision: 'approve' })).status).toBe(409);
  });

  it('rejects attendees who are not project members', async () => {
    const other = await post(jar['cow']!, `/projects/${projectId}/site-visits`, { purpose: 'Second visit' });
    const response = await post(jar['mce']!, `/projects/${projectId}/site-visits/${other.body.data.id}/decision`, {
      decision: 'approve',
      attendeeUserIds: [ids['ict']],
    });
    expect(response.status).toBe(400);
  });

  it('shows each visit with its attendees in the list, in one request', async () => {
    const list = await get(jar['consultant']!, `/projects/${projectId}/site-visits`);
    expect(list.status).toBe(200);
    const visit = (list.body.data as { id: string; attendees: { userId: string; attendance: string }[] }[]).find((v) => v.id === visitId);
    expect(visit?.attendees.map((a) => a.userId).sort()).toEqual([ids['consultant']!, ids['cow']!].sort());
    expect(visit?.attendees.every((a) => a.attendance === 'invited')).toBe(true);
    // Visits nobody was invited to still carry an empty list, never a missing field.
    const other = (list.body.data as { attendees: unknown[] }[]).find((v) => v.attendees.length === 0);
    expect(other).toBeDefined();
  });

  it('records attendance separately from membership', async () => {
    const path = `/projects/${projectId}/site-visits/${visitId}`;
    expect((await post(jar['contractor']!, `${path}/complete`, {})).status).toBe(403);
    const done = await post(jar['consultant']!, `${path}/complete`, { attendedUserIds: [ids['consultant']] });
    expect(done.status).toBe(200);
    const detail = await get(jar['consultant']!, path);
    const attendance = Object.fromEntries(
      (detail.body.data.attendees as { userId: string; attendance: string }[]).map((a) => [a.userId, a.attendance]),
    );
    expect(attendance[ids['consultant']!]).toBe('attended');
    expect(attendance[ids['cow']!]).toBe('absent');
    expect((await post(jar['mce']!, `${path}/cancel`, {})).status).toBe(409);
  });
});

describe('observations and visibility', () => {
  it('lets consultants record observations with a numbered reference', async () => {
    const internal = await post(jar['consultant']!, `/projects/${projectId}/observations`, { siteVisitId: visitId, description: 'Cover to bars looks thin', visibility: 'internal' });
    expect(internal.status).toBe(201);
    expect(internal.body.data.reference).toBe('OBS-0001');
    internalObservationId = internal.body.data.id as string;
    const shared = await post(jar['consultant']!, `/projects/${projectId}/observations`, { siteVisitId: visitId, description: 'Site tidy-up needed', visibility: 'contractor' });
    expect(shared.body.data.reference).toBe('OBS-0002');
    contractorObservationId = shared.body.data.id as string;
  });

  it('hides internal observations from the contractor and client', async () => {
    const list = await get(jar['contractor']!, `/projects/${projectId}/observations`);
    expect(list.body.data.map((o: { id: string }) => o.id)).toEqual([contractorObservationId]);
    expect((await get(jar['contractor']!, `/projects/${projectId}/observations/${internalObservationId}`)).status).toBe(404);
    expect((await get(jar['client']!, `/projects/${projectId}/observations`)).body.data).toHaveLength(0);
    expect((await get(jar['consultant']!, `/projects/${projectId}/observations`)).body.data).toHaveLength(2);
  });

  it('does not let a contractor record observations', async () => {
    expect((await post(jar['contractor']!, `/projects/${projectId}/observations`, { description: 'My own finding' })).status).toBe(403);
  });
});

describe('instruction lifecycle', () => {
  const base = () => `/projects/${projectId}/instructions`;
  const move = (who: string, to: string, comment?: string) => post(jar[who]!, `${base()}/${instructionId}/transitions`, { to, comment });

  it('creates a draft that contractors cannot see', async () => {
    const response = await post(jar['consultant']!, base(), {
      title: 'Increase cover to slab bars',
      body: 'Provide 40mm cover. Re-fix chairs before the pour.',
      priority: 'high',
      dueDate: '2020-01-01',
      observationId: internalObservationId,
      siteVisitId: visitId,
      assignedProjectOrganisationId: ids['contractorOrg'],
    });
    expect(response.status).toBe(201);
    expect(response.body.data.reference).toBe('INS-0001');
    expect(response.body.data.status).toBe('draft');
    instructionId = response.body.data.id as string;

    expect((await get(jar['contractor']!, base())).body.data).toHaveLength(0);
    expect((await get(jar['contractor']!, `${base()}/${instructionId}`)).status).toBe(404);
    expect((await get(jar['consultant']!, base())).body.data).toHaveLength(1);
  });

  it('edits a draft only with the current version', async () => {
    const stale = await patch(jar['consultant']!, `${base()}/${instructionId}`, { expectedVersion: 99, title: 'Stale edit' });
    expect(stale.status).toBe(409);
    const fresh = await patch(jar['consultant']!, `${base()}/${instructionId}`, { expectedVersion: 1, title: 'Increase cover to slab bars (rev)' });
    expect(fresh.status).toBe(200);
    expect(fresh.body.data.version).toBe(2);
  });

  it('refuses moves the workflow does not allow, and moves the contractor may not make', async () => {
    expect((await move('consultant', 'acknowledged')).status).toBe(409);
    expect((await move('contractor', 'issued')).status).toBe(404);
  });

  it('lets a consultant issue it, then the contractor sees it as overdue', async () => {
    const issued = await move('consultant', 'issued', 'Issued after site visit SV-0001');
    expect(issued.status).toBe(200);
    expect(issued.body.data.status).toBe('issued');
    expect(issued.body.data.issuedBy).toBe(ids['consultant']);
    const list = await get(jar['contractor']!, base());
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].isOverdue).toBe(true);
    expect((await get(jar['client']!, `${base()}/${instructionId}`)).status).toBe(404);
  });

  it('does not let the contractor withdraw or edit an issued instruction', async () => {
    expect((await move('contractor', 'withdrawn')).status).toBe(403);
    expect((await patch(jar['consultant']!, `${base()}/${instructionId}`, { expectedVersion: 3, title: 'Change after issue' })).status).toBe(409);
  });

  it('treats acknowledgement and evidence as separate from completion', async () => {
    expect((await move('contractor', 'acknowledged')).status).toBe(200);
    expect((await move('contractor', 'completed')).status).toBe(409);
    expect((await move('contractor', 'in_progress')).status).toBe(200);
    expect((await move('contractor', 'submitted_for_verification', 'Re-fixed, photos attached')).status).toBe(200);
    expect((await move('contractor', 'completed')).status).toBe(403);
  });

  it('sends rejected verification back to work, then completes after re-submission', async () => {
    expect((await move('consultant', 'in_progress', 'Cover still 30mm at gridline C')).status).toBe(200);
    expect((await move('contractor', 'submitted_for_verification')).status).toBe(200);
    const done = await move('consultant', 'completed', 'Verified on site');
    expect(done.status).toBe(200);
    expect(done.body.data.isOverdue).toBe(false);
    expect((await move('consultant', 'issued')).status).toBe(409);
  });

  it('reopens while keeping the full history', async () => {
    expect((await move('consultant', 'reopened', 'Defect found at pour')).status).toBe(200);
    const history = await get(jar['contractor']!, `${base()}/${instructionId}/history`);
    expect(history.status).toBe(200);
    const actions = (history.body.data as { action: string }[]).map((entry) => entry.action);
    expect(actions).toEqual([
      'instruction.created',
      'instruction.draft_updated',
      'instruction.issued',
      'instruction.acknowledged',
      'instruction.in_progress',
      'instruction.submitted_for_verification',
      'instruction.in_progress',
      'instruction.submitted_for_verification',
      'instruction.completed',
      'instruction.reopened',
    ]);
    const last = history.body.data.at(-1) as { from: string; to: string; comment: string };
    expect(last).toMatchObject({ from: 'completed', to: 'reopened', comment: 'Defect found at pour' });
  });

  it('answers 409 to the loser when two people move the same instruction at once', async () => {
    const created = await post(jar['consultant']!, base(), { title: 'Second instruction', body: 'Clear debris from the stair core.' });
    expect(created.body.data.reference).toBe('INS-0002');
    const id = created.body.data.id as string;
    for (const [who, to] of [['consultant', 'issued'], ['contractor', 'acknowledged'], ['contractor', 'in_progress']] as const) {
      expect((await post(jar[who]!, `${base()}/${id}/transitions`, { to })).status).toBe(200);
    }
    const race = await Promise.all([
      post(jar['consultant']!, `${base()}/${id}/transitions`, { to: 'on_hold' }),
      post(jar['mce']!, `${base()}/${id}/transitions`, { to: 'on_hold' }),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('gives ICT admin no access to instructions', async () => {
    expect((await get(jar['ict']!, base())).status).toBe(403);
  });

  it('paginates lists', async () => {
    const page = await get(jar['consultant']!, `${base()}?limit=1`);
    expect(page.body.data).toHaveLength(1);
  });
});
