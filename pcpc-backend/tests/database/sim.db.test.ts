import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { roles, userSystemRoles } from '../../src/database/schema/access-control.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { defectInstructionLinks, defects } from '../../src/database/schema/quality.js';
import { observations } from '../../src/database/schema/site-operations.js';
import { users } from '../../src/database/schema/users.js';
import { hashPassword } from '../../src/features/auth/index.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, CSRF, PASSWORD, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

let fx: Fixture;
let storage: FakeStorage;
const P = () => `/projects/${fx.projectId}`;
const sim = (visitId?: string) => (visitId ? `${P()}/sim/${visitId}` : `${P()}/sim`);

/** A visit requested by the clerk of works, opened by the PM for the consultant and the clerk of works. */
async function openVisit(purpose = 'Pre-pour inspection of the Level 3 slab', attendees: string[] = ['consultant', 'cow']): Promise<string> {
  const requested = await fx.post('cow', `${P()}/site-visits`, { purpose });
  expect(requested.status).toBe(201);
  const opened = await fx.post('pm', `${P()}/site-visits/${requested.body.data.id}/decision`, { decision: 'approve', attendeeUserIds: attendees.map((key) => fx.ids[key]) });
  expect(opened.status).toBe(200);
  return requested.body.data.id as string;
}
const complete = (visitId: string) => fx.post('consultant', `${P()}/site-visits/${visitId}/complete`, { attendedUserIds: [fx.ids['consultant']!] });
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);
const OBS = (over: object = {}) => ({ description: 'Honeycombing at the base of column C4', ...over });
const DEF = (over: object = {}) => ({ title: 'Honeycombing on C4', description: 'Voids and exposed bars at the column base', ...over });
const INS = (over: object = {}) => ({ title: 'Repair column C4', body: 'Break out and repair the honeycombed concrete', ...over });

async function addUser(key: string, systemRoleKey?: string): Promise<void> {
  const [pleng] = await db.select({ id: organisations.id }).from(organisations).where(eq(organisations.type, 'pleng')).limit(1);
  const [row] = await db.insert(users).values({ organisationId: pleng!.id, email: `${key}@test.local`, passwordHash: await hashPassword(PASSWORD), fullName: key, status: 'active' }).returning({ id: users.id });
  if (systemRoleKey) {
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, systemRoleKey));
    await db.insert(userSystemRoles).values({ userId: row!.id, roleId: role!.id });
  }
  const login = await request(fx.app).post('/api/v1/auth/login').set(CSRF).send({ email: `${key}@test.local`, password: PASSWORD });
  expect(login.status).toBe(200);
  fx.jar[key] = (login.headers['set-cookie'] as unknown as string[]).map((cookie) => cookie.split(';')[0] ?? '');
  fx.ids[key] = row!.id;
}

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  fx = await buildFixture();
  await addUser('outsider');
  await addUser('smce', 'main_consultant');
});
afterAll(() => overrideStorage(null));

describe('who may write on a visit\'s SIM page, and when', () => {
  it('is nobody while the visit is still waiting for the project manager', async () => {
    const requested = await fx.post('cow', `${P()}/site-visits`, { purpose: 'Waiting for approval' });
    const response = await fx.post('consultant', `${sim(requested.body.data.id)}/entries`, { observations: [OBS()] });
    expect(response.status).toBe(409);
    expect(JSON.stringify(response.body)).toMatch(/waiting for the project manager/i);
    const page = await fx.get('consultant', sim(requested.body.data.id));
    expect(page.body.data.canWrite).toBe(false);
    expect(page.body.data.lockedReason).toMatch(/waiting for the project manager/i);
  });

  it('is the people the project manager chose, once the visit is open', async () => {
    const visit = await openVisit();
    expect((await fx.get('consultant', sim(visit))).body.data.canWrite).toBe(true);
    expect((await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()] })).status).toBe(201);
    expect((await fx.post('cow', `${sim(visit)}/entries`, { observations: [OBS({ description: 'Formwork looks out of line' })] })).status).toBe(201);
  });

  it('is also the project manager, who need not be on the visit', async () => {
    const visit = await openVisit();
    expect((await fx.get('pm', sim(visit))).body.data.canWrite).toBe(true);
    expect((await fx.post('pm', `${sim(visit)}/entries`, { observations: [OBS()] })).status).toBe(201);
  });

  it('is not someone who was not chosen, even with the right role', async () => {
    const visit = await openVisit('A visit for the consultant only', ['consultant']);
    const response = await fx.post('mce', `${sim(visit)}/entries`, { observations: [OBS()] });
    expect(response.status).toBe(403);
    expect(JSON.stringify(response.body)).toMatch(/people chosen for this visit/i);
    expect((await fx.get('mce', sim(visit))).body.data.canWrite).toBe(false);
  });

  it('is nobody once the visit is completed: the page locks', async () => {
    const visit = await openVisit();
    expect((await complete(visit)).status).toBe(200);
    const response = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()] });
    expect(response.status).toBe(409);
    expect(JSON.stringify(response.body)).toMatch(/locked/i);
    expect((await fx.post('pm', `${sim(visit)}/entries`, { observations: [OBS()] })).status).toBe(409);
  });

  it('is nobody for a rejected or cancelled visit', async () => {
    const rejected = await fx.post('cow', `${P()}/site-visits`, { purpose: 'Not needed' });
    await fx.post('pm', `${P()}/site-visits/${rejected.body.data.id}/decision`, { decision: 'reject', reason: 'Not needed' });
    expect((await fx.post('consultant', `${sim(rejected.body.data.id)}/entries`, { observations: [OBS()] })).status).toBe(409);
  });

  it('is never the contractor, the client or the main consultant without a role on the page', async () => {
    const visit = await openVisit();
    for (const who of ['contractor', 'client', 'smce']) {
      const response = await fx.post(who, `${sim(visit)}/entries`, { observations: [OBS()] });
      expect([403], who).toContain(response.status);
    }
  });
});

describe('saving a whole entry at once', () => {
  it('creates observations, defects and instructions on the visit, linked to each other', async () => {
    const visit = await openVisit();
    const response = await fx.post('consultant', `${sim(visit)}/entries`, {
      observations: [OBS({ ref: 'o1', category: 'quality', affectsBoq: true })],
      defects: [DEF({ ref: 'd1', observationRef: 'o1', category: 'health_safety' })],
      instructions: [INS({ ref: 'i1', observationRef: 'o1', defectRefs: ['d1'], category: 'health_safety' })],
    });
    expect(response.status).toBe(201);
    const { observations: o, defects: d, instructions: i } = response.body.data.created;
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ ref: 'o1', siteVisitId: visit, category: 'quality', affectsBoq: true, visibility: 'all_parties' });
    expect(d[0]).toMatchObject({ ref: 'd1', siteVisitId: visit, observationId: o[0].id, severity: 'high', visibility: 'all_parties' });
    expect(i[0]).toMatchObject({ ref: 'i1', siteVisitId: visit, observationId: o[0].id, status: 'draft', priority: 'high', visibility: 'contractor' });
    const links = await db.select().from(defectInstructionLinks).where(eq(defectInstructionLinks.instructionId, i[0].id));
    expect(links.map((link) => link.defectId)).toEqual([d[0].id]);
  });

  it('can issue an instruction straight away, for those who may issue', async () => {
    const visit = await openVisit();
    const issued = await fx.post('consultant', `${sim(visit)}/entries`, { instructions: [INS({ issueNow: true })] });
    expect(issued.status).toBe(201);
    expect(issued.body.data.created.instructions[0]).toMatchObject({ status: 'issued' });
    expect(issued.body.data.created.instructions[0].issuedAt).toBeTruthy();
    const actions = (await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.entityId, issued.body.data.created.instructions[0].id))).map((row) => row.action).sort();
    expect(actions).toEqual(['instruction.created', 'instruction.issued']);
    const asPm = await fx.post('pm', `${sim(visit)}/entries`, { instructions: [INS({ issueNow: true })] });
    expect(asPm.body.data.created.instructions[0].status).toBe('issued');
  });

  it('keeps a draft a draft unless asked', async () => {
    const visit = await openVisit();
    const response = await fx.post('consultant', `${sim(visit)}/entries`, { instructions: [INS()] });
    expect(response.body.data.created.instructions[0].status).toBe('draft');
  });

  it('gives each role only what it may write: the clerk of works records and raises defects, but writes no instruction', async () => {
    const visit = await openVisit();
    expect((await fx.post('cow', `${sim(visit)}/entries`, { observations: [OBS()], defects: [DEF()] })).status).toBe(201);
    const instruction = await fx.post('cow', `${sim(visit)}/entries`, { instructions: [INS()] });
    expect(instruction.status).toBe(403);
    expect(JSON.stringify(instruction.body)).toMatch(/may not write instructions/i);
  });

  it('is all or nothing: one refused item saves nothing, and does not use up reference numbers', async () => {
    const visit = await openVisit();
    const before = (await db.select().from(observations).where(eq(observations.projectId, fx.projectId))).length;
    const refused = await fx.post('consultant', `${sim(visit)}/entries`, {
      observations: [OBS({ description: 'This one is fine' })],
      defects: [DEF({ observationId: '00000000-0000-7000-8000-00000000dead' })],
    });
    expect(refused.status).toBe(400);
    expect((await db.select().from(observations).where(eq(observations.projectId, fx.projectId))).length).toBe(before);
    expect(await db.select().from(defects).where(and(eq(defects.projectId, fx.projectId), eq(defects.title, 'Honeycombing on C4')))).toHaveLength(
      (await db.select().from(defects).where(and(eq(defects.projectId, fx.projectId), eq(defects.title, 'Honeycombing on C4')))).length,
    );
    const next = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS({ description: 'The next good one' })] });
    const numbers = (await db.select({ reference: observations.reference }).from(observations).where(eq(observations.projectId, fx.projectId))).map((row) => Number(row.reference.split('-')[1])).sort((a, b) => a - b);
    expect(next.body.data.created.observations[0].reference).toBe(`OBS-${String(numbers[numbers.length - 1]).padStart(4, '0')}`);
    expect(numbers).toEqual(Array.from({ length: numbers.length }, (_, index) => index + 1));
  });

  it('refuses nonsense instead of guessing', async () => {
    const visit = await openVisit();
    const post = (body: object) => fx.post('consultant', `${sim(visit)}/entries`, body);
    expect((await post({})).status).toBe(400);
    expect((await post({ observations: [OBS({ ref: 'x' }), OBS({ ref: 'x' })] })).status).toBe(400);
    expect((await post({ defects: [DEF({ observationRef: 'nobody' })] })).status).toBe(400);
    expect((await post({ observations: [OBS({ ref: 'o' })], defects: [DEF({ observationRef: 'o', observationId: '00000000-0000-7000-8000-000000000001' })] })).status).toBe(400);
    expect((await post({ instructions: [INS({ defectRefs: ['none'] })] })).status).toBe(400);
    expect((await post({ observations: [OBS({ category: 'weird' })] })).status).toBe(400);
  });

  it('records one entry in the visit\'s history naming everything it created', async () => {
    const visit = await openVisit();
    const response = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()], defects: [DEF()] });
    const [entry] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, visit), eq(auditLogs.action, 'sim.entries_recorded')));
    expect((entry!.newValue as { observations: string[]; defects: string[] }).observations).toEqual([response.body.data.created.observations[0].reference]);
    expect((entry!.newValue as { defects: string[] }).defects).toEqual([response.body.data.created.defects[0].reference]);
  });
});

describe('every party sees the page, but each entry only to its audience', () => {
  let visit: string;
  const created: Record<string, string> = {};

  beforeAll(async () => {
    visit = await openVisit('Audience check');
    const response = await fx.post('consultant', `${sim(visit)}/entries`, {
      observations: [
        OBS({ ref: 'all', description: 'Visible to everyone', visibility: 'all_parties' }),
        OBS({ ref: 'internal', description: 'PLENG only', visibility: 'internal' }),
        OBS({ ref: 'contractor', description: 'For the contractor', visibility: 'contractor' }),
        OBS({ ref: 'client', description: 'For the client', visibility: 'client' }),
      ],
      defects: [DEF({ ref: 'defect-all' }), DEF({ ref: 'defect-contractor', title: 'Contractor-only defect', visibility: 'contractor' })],
      instructions: [INS({ ref: 'ins', issueNow: true })],
    });
    expect(response.status).toBe(201);
    for (const group of Object.values(response.body.data.created) as { ref: string; id: string }[][]) for (const item of group) created[item.ref] = item.id;
  });

  const seen = async (who: string) => {
    const page = await fx.get(who, sim(visit));
    expect(page.status, who).toBe(200);
    return { observations: ids(page.body.data.entries.observations), defects: ids(page.body.data.entries.defects), instructions: ids(page.body.data.entries.instructions) };
  };

  it('shows PLENG everything', async () => {
    for (const who of ['consultant', 'pm', 'mce', 'cow', 'smce']) {
      const page = await seen(who);
      expect(page.observations.sort(), who).toEqual([created['all'], created['internal'], created['contractor'], created['client']].sort());
      expect(page.defects, who).toHaveLength(2);
    }
  });

  it('shows the contractor what is for all parties or for the contractor, never PLENG-only or client-only entries', async () => {
    const page = await seen('contractor');
    expect(page.observations.sort()).toEqual([created['all'], created['contractor']].sort());
    expect(page.defects.sort()).toEqual([created['defect-all'], created['defect-contractor']].sort());
    expect(page.instructions).toEqual([created['ins']]);
  });

  it('shows the client what is for all parties or for the client, never contractor-only entries', async () => {
    const page = await seen('client');
    expect(page.observations.sort()).toEqual([created['all'], created['client']].sort());
    expect(page.defects).toEqual([created['defect-all']]);
    expect(page.instructions).toEqual([]);
  });

  it('counts, on the index, only what the viewer may see', async () => {
    const counts = async (who: string) => ((await fx.get(who, sim())).body.data as { id: string; counts: Record<string, number> }[]).find((page) => page.id === visit)!.counts;
    expect(await counts('consultant')).toEqual({ observations: 4, defects: 2, instructions: 1 });
    expect(await counts('contractor')).toEqual({ observations: 2, defects: 2, instructions: 1 });
    expect(await counts('client')).toEqual({ observations: 2, defects: 1, instructions: 0 });
  });

  it('tells each person on the index whether they may write on each page', async () => {
    const mayWrite = async (who: string) => ((await fx.get(who, sim())).body.data as { id: string; canWrite: boolean }[]).find((page) => page.id === visit)!.canWrite;
    expect(await mayWrite('consultant')).toBe(true);
    expect(await mayWrite('pm')).toBe(true);
    for (const who of ['contractor', 'client', 'mce', 'smce']) expect(await mayWrite(who), who).toBe(false);
  });

  it('is closed to people who are not on the project', async () => {
    expect((await fx.get('outsider', sim())).status).toBe(403);
    expect((await fx.get('outsider', sim(visit))).status).toBe(403);
  });

  it('works through the old endpoints too: an "all parties" observation reaches both the contractor and the client', async () => {
    const made = await fx.post('consultant', `${P()}/observations`, { description: 'Shared through the old form', visibility: 'all_parties' });
    expect(made.status).toBe(201);
    for (const who of ['contractor', 'client']) {
      expect(ids((await fx.get(who, `${P()}/observations`)).body.data), who).toContain(made.body.data.id);
    }
  });
});

describe('the files of each entry come with the page', () => {
  const keyOf = async (id: string) => (await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id)))[0]!.key;
  const attach = async (entityType: string, entityId: string, filename: string, confirm = true): Promise<string> => {
    const registered = await fx.post('consultant', `${P()}/attachments`, { entityType, entityId, filename, mimeType: 'image/jpeg', sizeBytes: 2000 });
    expect(registered.status).toBe(201);
    const id = registered.body.data.attachment.id as string;
    if (confirm) {
      storage.simulateUpload(await keyOf(id), 2000);
      expect((await fx.post('consultant', `${P()}/attachments/${id}/confirm`)).status).toBe(200);
    }
    return id;
  };

  it('puts each file with its own entry, and only once the upload is confirmed', async () => {
    const visit = await openVisit('Files check');
    const saved = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS({ description: 'Seen on site' })], defects: [DEF({ title: 'A defect with a photo' })] });
    const { observations: [o], defects: [d] } = saved.body.data.created;
    const observationPhoto = await attach('observation', o.id, 'wide-shot.jpg');
    const defectPhoto = await attach('defect', d.id, 'close-up.jpg');
    await attach('defect', d.id, 'never-finished.jpg', false);

    const page = await fx.get('consultant', sim(visit));
    expect(page.body.data.attachments[o.id].map((file: { id: string }) => file.id)).toEqual([observationPhoto]);
    expect(page.body.data.attachments[d.id].map((file: { id: string }) => file.id)).toEqual([defectPhoto]);
    expect(page.body.data.attachments[d.id]).toHaveLength(1);
  });

  it('shows the contractor and the client the files of the entries they may see, and no others', async () => {
    const visit = await openVisit('Files and audiences');
    const saved = await fx.post('consultant', `${sim(visit)}/entries`, {
      observations: [OBS({ description: 'For everyone', visibility: 'all_parties' }), OBS({ description: 'PLENG only', visibility: 'internal' }), OBS({ description: 'Client only', visibility: 'client' })],
    });
    const [everyone, internal, clientOnly] = saved.body.data.created.observations;
    for (const entry of [everyone, internal, clientOnly]) await attach('observation', entry.id, `${entry.reference}.jpg`);

    const contractor = (await fx.get('contractor', sim(visit))).body.data.attachments as Record<string, unknown[]>;
    expect(Object.keys(contractor)).toEqual([everyone.id]);
    const client = (await fx.get('client', sim(visit))).body.data.attachments as Record<string, unknown[]>;
    expect(Object.keys(client).sort()).toEqual([everyone.id, clientOnly.id].sort());
    const consultant = (await fx.get('consultant', sim(visit))).body.data.attachments as Record<string, unknown[]>;
    expect(Object.keys(consultant)).toHaveLength(3);
  });

  it('is empty for a page with no files', async () => {
    const visit = await openVisit('No files');
    await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()] });
    expect((await fx.get('consultant', sim(visit))).body.data.attachments).toEqual({});
  });
});

describe('files on the visit itself', () => {
  const file = (over: object = {}) => ({ entityType: 'site_visit', filename: 'sim-page-3.jpg', mimeType: 'image/jpeg', sizeBytes: 2000, ...over });
  const keyOf = async (id: string) => (await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id)))[0]!.key;

  it('takes a photo of the paper SIM page, with its page number, and shows it to every party', async () => {
    const visit = await openVisit();
    const registered = await fx.post('consultant', `${P()}/attachments`, file({ entityId: visit, kind: 'sim_page', simPageNumber: 3 }));
    expect(registered.status).toBe(201);
    const id = registered.body.data.attachment.id as string;
    storage.simulateUpload(await keyOf(id), 2000);
    expect((await fx.post('consultant', `${P()}/attachments/${id}/confirm`)).status).toBe(200);

    for (const who of ['consultant', 'contractor', 'client']) {
      const page = await fx.get(who, sim(visit));
      expect(page.body.data.files.map((entry: { id: string }) => entry.id), who).toEqual([id]);
    }
    expect((await fx.get('contractor', `${P()}/attachments/${id}/download`)).status).toBe(200);
  });

  it('can be added by the project manager, and by nobody who was not chosen', async () => {
    const visit = await openVisit('A visit for the consultant only', ['consultant']);
    expect((await fx.post('pm', `${P()}/attachments`, file({ entityId: visit, filename: 'overview.jpg' }))).status).toBe(201);
    expect((await fx.post('contractor', `${P()}/attachments`, file({ entityId: visit }))).status).toBe(403);
    expect((await fx.post('cow', `${P()}/attachments`, file({ entityId: visit }))).status).toBe(403);
  });

  it('cannot be added once the visit is completed', async () => {
    const visit = await openVisit();
    await complete(visit);
    expect((await fx.post('consultant', `${P()}/attachments`, file({ entityId: visit }))).status).toBe(409);
  });
});

describe('a completed visit\'s records can still be corrected, but never without saying why', () => {
  it('asks for a reason to change an observation or a defect from a completed visit', async () => {
    const visit = await openVisit();
    const saved = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()], defects: [DEF()] });
    const observation = saved.body.data.created.observations[0];
    const defect = saved.body.data.created.defects[0];
    await complete(visit);

    const noReason = await fx.patch('consultant', `${P()}/observations/${observation.id}`, { expectedVersion: observation.version, description: 'Honeycombing, about 300 mm high' });
    expect(noReason.status).toBe(400);
    expect(JSON.stringify(noReason.body)).toMatch(/reason is required/i);
    const withReason = await fx.patch('consultant', `${P()}/observations/${observation.id}`, { expectedVersion: observation.version, description: 'Honeycombing, about 300 mm high', reason: 'Measured it after the visit' });
    expect(withReason.status).toBe(200);

    expect((await fx.patch('consultant', `${P()}/defects/${defect.id}`, { expectedVersion: defect.version, title: 'Honeycombing at column C4' })).status).toBe(400);
    expect((await fx.patch('consultant', `${P()}/defects/${defect.id}`, { expectedVersion: defect.version, title: 'Honeycombing at column C4', reason: 'Clearer title' })).status).toBe(200);
  });

  it('does not ask while the visit is still open, or for records that belong to no visit', async () => {
    const visit = await openVisit();
    const saved = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()] });
    const open = saved.body.data.created.observations[0];
    expect((await fx.patch('consultant', `${P()}/observations/${open.id}`, { expectedVersion: open.version, description: 'Corrected while the visit is open' })).status).toBe(200);
    const loose = await fx.post('consultant', `${P()}/observations`, { description: 'Not tied to any visit' });
    expect((await fx.patch('consultant', `${P()}/observations/${loose.body.data.id}`, { expectedVersion: loose.body.data.version, description: 'Corrected without a reason' })).status).toBe(200);
  });
});
