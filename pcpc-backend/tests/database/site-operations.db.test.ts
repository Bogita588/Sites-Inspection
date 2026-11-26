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
    ['cow', clientOrg],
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
  const [mainConsultantRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, 'main_consultant'));
  await db.insert(userSystemRoles).values({ userId: ids['mce']!, roleId: mainConsultantRole!.id });
  // The ICT role was granted after login. Access is looked up per request, so no new login is needed.

  const created = await post(jar['ict']!, '/projects', { reference: 'PRJ-T-001', name: 'Test Project', lifecyclePhase: 'in_progress', clientOrganisationId: clientOrg, projectManagerUserId: ids['pm'] });
  expect(created.status).toBe(201);
  projectId = created.body.data.id as string;

  // Creating the project already put the client and PLENG (the project manager's organisation) on it. Only the contractor is added here.
  const onProject = (await get(jar['ict']!, `/projects/${projectId}`)).body.data.organisations as { id: string; projectRole: string }[];
  const consultantOrg = onProject.find((o) => o.projectRole === 'consultant')!.id;
  const clientProjectOrg = onProject.find((o) => o.projectRole === 'client')!.id;
  const contractorLink = await post(jar['ict']!, `/projects/${projectId}/organisations`, { organisationId: builder, projectRole: 'contractor' });
  expect(contractorLink.status).toBe(201);
  const contractorOrg = contractorLink.body.data.id as string;
  ids['contractorOrg'] = contractorOrg;

  const members: [string, string, string][] = [
    ['consultant', 'consultant', consultantOrg],
    // The clerk of works is the client's eyes on site. The main consultant ('mce') is one system-wide role, on no project.
    ['cow', 'clerk_of_works', clientProjectOrg],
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

  it('keeps project creation to the ICT administrator and the Project Lead', async () => {
    for (const who of ['pm', 'consultant', 'cow', 'contractor', 'client']) {
      expect((await post(jar[who]!, '/projects', { reference: 'PRJ-X-1', name: 'Nope', clientOrganisationId: ids['clientOrg'], projectManagerUserId: ids['pm'] })).status, who).toBe(403);
    }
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

describe('inspections: opened by anyone but the client, closed by the project manager', () => {
  it('lets the Clerk of Works open an inspection, which is open at once and numbered per project', async () => {
    const response = await post(jar['cow']!, `/projects/${projectId}/site-visits`, { visitType: 'stage_inspection', purpose: 'Check slab reinforcement' });
    expect(response.status).toBe(201);
    expect(response.body.data.reference).toBe('SV-0001');
    expect(response.body.data.status).toBe('open');
    visitId = response.body.data.id as string;
  });

  it('lets everyone on the project open one, the client included: nothing is requested and nobody approves', async () => {
    for (const who of ['pm', 'consultant', 'mce', 'contractor', 'cow', 'client']) {
      expect((await post(jar[who]!, `/projects/${projectId}/site-visits`, { purpose: `Opened by ${who}` })).status, who).toBe(201);
    }
    expect((await post(jar['ict']!, `/projects/${projectId}/site-visits`, { purpose: 'Opened by the administrator' })).status).toBe(403);
    // The old approval route is gone (cancel now belongs to scheduled inspections only).
    expect((await post(jar['pm']!, `/projects/${projectId}/site-visits/${visitId}/decision`, { decision: 'approve' })).status).toBe(404);
  });

  it('offers the kinds of inspection that exist now, and refuses the old ones', async () => {
    for (const visitType of ['routine', 'random', 'stage_inspection', 'emergency', 'follow_up', 'final_inspection']) {
      expect((await post(jar['pm']!, `/projects/${projectId}/site-visits`, { visitType, purpose: `A ${visitType} inspection` })).status, visitType).toBe(201);
    }
    // The kind is one of the offered ones or a short text of the person's own ("Other"); only a blank or a one-letter kind is refused.
    for (const visitType of ['', 'x']) {
      expect((await post(jar['pm']!, `/projects/${projectId}/site-visits`, { visitType, purpose: `A ${visitType} inspection` })).status, visitType).toBe(400);
    }
  });

  it('shows each inspection with who was present, in one request', async () => {
    const list = await get(jar['consultant']!, `/projects/${projectId}/site-visits`);
    expect(list.status).toBe(200);
    const visit = (list.body.data as { id: string; attendees: { userId: string; attendance: string }[] }[]).find((v) => v.id === visitId);
    expect(visit?.attendees).toEqual([]);
    expect((list.body.data as { attendees: unknown[] }[]).every((v) => Array.isArray(v.attendees))).toBe(true);
  });

  it('is closed by the project manager or a consultant, not the clerk of works, and records who was present', async () => {
    const path = `/projects/${projectId}/site-visits/${visitId}`;
    for (const who of ['contractor', 'cow', 'client']) {
      expect((await post(jar[who]!, `${path}/close`, { attendedUserIds: [ids['consultant']] })).status, who).toBe(403);
    }
    expect((await post(jar['pm']!, `${path}/close`, {})).status).toBe(400);
    expect((await post(jar['pm']!, `${path}/close`, { attendedUserIds: [] })).status).toBe(400);
    const closed = await post(jar['pm']!, `${path}/close`, { attendedUserIds: [ids['consultant'], ids['cow']] });
    expect(closed.status).toBe(200);
    expect(closed.body.data.status).toBe('closed');
    const detail = await get(jar['consultant']!, path);
    const attendance = Object.fromEntries((detail.body.data.attendees as { userId: string; attendance: string }[]).map((a) => [a.userId, a.attendance]));
    expect(attendance).toEqual({ [ids['consultant']!]: 'attended', [ids['cow']!]: 'attended' });
    expect((await post(jar['pm']!, `${path}/close`, { attendedUserIds: [ids['consultant']] })).status).toBe(409);
  });

  it('refuses to record someone as present who is not on the project', async () => {
    const other = await post(jar['pm']!, `/projects/${projectId}/site-visits`, { purpose: 'Another inspection' });
    const response = await post(jar['pm']!, `/projects/${projectId}/site-visits/${other.body.data.id}/close`, { attendedUserIds: [ids['ict']] });
    expect(response.status).toBe(400);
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
  });

  it('shows every observation to every party, the contractor and the client included', async () => {
    const everyone = ['contractor', 'client', 'consultant'] as const;
    const mineAll = (await get(jar['consultant']!, `/projects/${projectId}/observations`)).body.data.map((o: { id: string }) => o.id).sort();
    for (const who of everyone) expect((await get(jar[who]!, `/projects/${projectId}/observations`)).body.data.map((o: { id: string }) => o.id).sort(), who).toEqual(mineAll);
    expect((await get(jar['contractor']!, `/projects/${projectId}/observations/${internalObservationId}`)).status).toBe(200);
  });

  it('lets the clerk of works record an observation, labelled as coming from the clerk of works, and refuses the contractor and the client', async () => {
    const mine = await post(jar['cow']!, `/projects/${projectId}/observations`, { description: 'Access to grid C is blocked by a delivery' });
    expect(mine.status).toBe(201);
    expect(mine.body.data.sourceKey).toBe('clerk_of_works');
    expect(mine.body.data.visibility).toBe('all_parties');
    for (const who of ['contractor', 'client']) {
      expect((await post(jar[who]!, `/projects/${projectId}/observations`, { description: 'Not for me to write' })).status, who).toBe(403);
      expect((await post(jar[who]!, `/projects/${projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', body: 'Not for me to order' })).status, who).toBe(403);
    }
  });
});

describe('instruction lifecycle', () => {
  const base = () => `/projects/${projectId}/instructions`;
  const move = (who: string, to: string, comment?: string) => post(jar[who]!, `${base()}/${instructionId}/transitions`, { to, comment });

  it('creates a draft that contractors cannot see', async () => {
    const response = await post(jar['consultant']!, base(), {
      title: 'Increase cover to slab bars',
      instructionType: 'quality_testing',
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
    // Every party can read an instruction by default; the client only reads.
    expect((await get(jar['client']!, `${base()}/${instructionId}`)).status).toBe(200);
    expect((await move('client', 'acknowledged')).status).toBe(403);
  });

  it('does not let the contractor withdraw or edit an issued instruction', async () => {
    expect((await move('contractor', 'withdrawn')).status).toBe(403);
    expect((await patch(jar['consultant']!, `${base()}/${instructionId}`, { expectedVersion: 3, title: 'Change after issue' })).status).toBe(409);
  });

  it('treats acknowledgement and evidence as separate from completion', async () => {
    expect((await move('contractor', 'acknowledged')).status).toBe(200);
    // The contractor never completes anything; the clerk of works and the project manager verify (a contractor cannot).
    expect((await move('contractor', 'completed')).status).toBe(403);
    expect((await move('contractor', 'in_progress')).status).toBe(200);
    expect((await move('contractor', 'submitted_for_verification', 'Re-fixed, photos attached')).status).toBe(200);
    expect((await move('contractor', 'completed')).status).toBe(403);
  });

  it('sends rejected verification back to work with a reason, then completes after re-submission', async () => {
    // Only the verifiers send work back: the project manager here (consultants advise outside the platform).
    expect((await move('consultant', 'in_progress', 'Cover still 30mm at gridline C')).status).toBe(403);
    expect((await move('pm', 'in_progress')).status).toBe(400);
    expect((await move('pm', 'in_progress', 'Cover still 30mm at gridline C')).status).toBe(200);
    expect((await move('contractor', 'submitted_for_verification', 'Work done as instructed')).status).toBe(200);
    // Consultants do not verify. The project manager does; with a clerk of works on the project, directly only with a reason.
    expect((await move('mce', 'completed', 'Verified on site')).status).toBe(403);
    expect((await move('pm', 'completed')).status).toBe(400);
    const done = await move('pm', 'completed', 'Verified in person at the pour; the clerk of works was away');
    expect(done.status).toBe(200);
    expect(done.body.data.isOverdue).toBe(false);
    expect((await move('consultant', 'issued')).status).toBe(409);
  });

  it('reopens while keeping the full history, which people outside PLENG read from the issue onwards', async () => {
    expect((await move('consultant', 'reopened', 'Defect found at pour')).status).toBe(403);
    expect((await move('pm', 'reopened', 'Defect found at pour')).status).toBe(200);
    const history = await get(jar['contractor']!, `${base()}/${instructionId}/history`);
    expect(history.status).toBe(200);
    const actions = (history.body.data as { action: string }[]).map((entry) => entry.action);
    expect(actions).toEqual([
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
    // PLENG, who wrote it, still sees the drafting too.
    const own = (await get(jar['consultant']!, `${base()}/${instructionId}/history`)).body.data as { action: string }[];
    expect(own.slice(0, 2).map((entry) => entry.action)).toEqual(['instruction.created', 'instruction.draft_updated']);
  });

  it('answers 409 to the loser when two people move the same instruction at once', async () => {
    const created = await post(jar['consultant']!, base(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Second instruction', body: 'Clear debris from the stair core.' });
    expect(created.body.data.reference).toBe('INS-0002');
    const id = created.body.data.id as string;
    for (const [who, to] of [['consultant', 'issued'], ['contractor', 'acknowledged'], ['contractor', 'in_progress']] as const) {
      expect((await post(jar[who]!, `${base()}/${id}/transitions`, { to })).status).toBe(200);
    }
    const race = await Promise.all([
      post(jar['consultant']!, `${base()}/${id}/transitions`, { to: 'paused' }),
      post(jar['cow']!, `${base()}/${id}/transitions`, { to: 'paused' }),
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
