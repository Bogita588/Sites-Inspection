import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { roles, userSystemRoles } from '../../src/database/schema/access-control.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { disciplines } from '../../src/database/schema/disciplines.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { projectMembers } from '../../src/database/schema/projects.js';
import { users } from '../../src/database/schema/users.js';
import { hashPassword } from '../../src/features/auth/index.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, CSRF, PASSWORD, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

// This file makes a great many requests from one address; the API's general limit is for visitors, not for a test.
vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});

let fx: Fixture;
let storage: FakeStorage;
const P = () => `/projects/${fx.projectId}`;
const sim = (visitId?: string) => (visitId ? `${P()}/sim/${visitId}` : `${P()}/sim`);

/** Anyone but the client opens an inspection. Nobody approves it. */
async function open(purpose = 'Pre-pour inspection of the Level 3 slab', who = 'pm', visitType = 'routine'): Promise<string> {
  const response = await fx.post(who, `${P()}/site-visits`, { purpose, visitType });
  expect(response.status, `${who} opens`).toBe(201);
  return response.body.data.id as string;
}
// Every earlier instruction still open must be reported on before an inspection closes, so the helper reports on them first (as the clerk of works).
async function report(visitId: string): Promise<void> {
  const form = (await fx.get('cow', `${P()}/site-visits/${visitId}/followup`)).body.data as { rows: { instruction: { id: string }; line: unknown }[] };
  for (const row of form.rows.filter((entry) => !entry.line)) await fx.put('cow', `${P()}/site-visits/${visitId}/followup/${row.instruction.id}`, { status: 'partly', note: 'Work is still going on' });
}
const close = async (visitId: string, attended: string[] = ['consultant']) => {
  await report(visitId);
  return fx.post('pm', `${P()}/site-visits/${visitId}/close`, { attendedUserIds: attended.map((key) => fx.ids[key]) });
};
const OBS = (over: object = {}) => ({ description: 'Honeycombing at the base of column C4', ...over });
const INS = (over: object = {}) => ({ title: 'Repair column C4', body: 'Break out and repair the honeycombed concrete', instructionType: 'defect_rectification', dueDate: '2026-12-01', ...over });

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
});
afterAll(() => overrideStorage(null));

describe('who may write on an inspection\'s SIM page, and when', () => {
  it('is the consultants, the project manager and the clerk of works, while the page is open: everyone else only reads it', async () => {
    const visit = await open();
    for (const who of ['consultant', 'pm', 'cow']) {
      expect((await fx.get(who, sim(visit))).body.data.canWrite, who).toBe(true);
      expect((await fx.post(who, `${sim(visit)}/entries`, { observations: [OBS({ description: `Seen by ${who}` })] })).status, who).toBe(201);
    }
    for (const who of ['contractor', 'client']) {
      const page = await fx.get(who, sim(visit));
      expect(page.status, who).toBe(200);
      expect(page.body.data.canWrite, who).toBe(false);
      // The client side may add suggestions to an open page; nobody else who only reads may add anything.
      expect(page.body.data.canSuggest, who).toBe(who === 'client');
      expect(page.body.data.lockedReason, who).toMatch(who === 'client' ? /add suggestions to this page/i : /can read this site instruction manual page but not write/i);
      expect((await fx.post(who, `${sim(visit)}/entries`, { observations: [OBS()] })).status, who).toBe(403);
    }
  });

  it('lets the client read the page and write nothing in it, and is closed to people who are not on the project', async () => {
    const visit = await open();
    const page = await fx.get('client', sim(visit));
    expect(page.status).toBe(200);
    expect(page.body.data.canWrite).toBe(false);
    expect((await fx.post('client', `${sim(visit)}/entries`, { observations: [OBS({ description: 'Seen by the client' })] })).status).toBe(403);
    expect((await fx.post('client', `${sim(visit)}/entries`, { instructions: [INS()] })).status).toBe(403);
    for (const who of ['outsider', 'ict']) expect((await fx.get(who, sim(visit))).status, who).toBe(403);
  });

  it('lets the people who file the paper manual file it, the project manager included, who is not a writer', async () => {
    const visit = await open();
    for (const [who, expected] of [['pm', true], ['consultant', true], ['cow', true], ['contractor', false], ['client', false], ['mce', true]] as const) {
      expect((await fx.get(who, sim(visit))).body.data.canFilePages, who).toBe(expected);
    }
    expect((await close(visit)).status).toBe(200);
    expect((await fx.get('pm', sim(visit))).body.data.canFilePages).toBe(false);
  });

  it('is nobody once the project manager has closed it: the page locks for everyone', async () => {
    const visit = await open();
    expect((await close(visit)).status).toBe(200);
    for (const who of ['consultant', 'cow']) {
      expect((await fx.post(who, `${sim(visit)}/entries`, { observations: [OBS()] })).status, who).toBe(409);
    }
    for (const who of ['pm', 'consultant', 'cow', 'contractor', 'client']) {
      const page = await fx.get(who, sim(visit));
      expect(page.body.data.canWrite, who).toBe(false);
      expect(page.body.data.canClose, who).toBe(false);
      expect(page.body.data.lockedReason, who).toMatch(/closed/i);
    }
  });

  it('can be closed by the project manager, the consultants and the Project Lead, not the clerk of works, and the page says so', async () => {
    const visit = await open('Closing rights', 'consultant');
    expect((await fx.get('pm', sim(visit))).body.data.canClose).toBe(true);
    for (const who of ['consultant', 'mce']) expect((await fx.get(who, sim(visit))).body.data.canClose, who).toBe(true);
    for (const who of ['cow', 'contractor', 'client']) expect((await fx.get(who, sim(visit))).body.data.canClose, who).toBe(false);
  });

  it('lets a project have several inspections open at once, each with its own page and entries', async () => {
    const first = await open('Morning inspection');
    const second = await open('Afternoon inspection, emergency', 'cow', 'emergency');
    await fx.post('consultant', `${sim(first)}/entries`, { observations: [OBS({ description: 'Seen in the morning' })] });
    await fx.post('cow', `${sim(second)}/entries`, { observations: [OBS({ description: 'Seen in the afternoon' })] });
    const one = (await fx.get('pm', sim(first))).body.data.entries.observations.map((o: { description: string }) => o.description);
    const two = (await fx.get('pm', sim(second))).body.data.entries.observations.map((o: { description: string }) => o.description);
    expect(one).toEqual(['Seen in the morning']);
    expect(two).toEqual(['Seen in the afternoon']);
  });
});

describe('the index of a project\'s SIM pages', () => {
  it('lists every inspection with what each viewer may see of it, and what they may do', async () => {
    const visit = await open('Counting what is recorded');
    await fx.post('consultant', `${sim(visit)}/entries`, {
      observations: [OBS({ description: 'First note' }), OBS({ description: 'Second note' })],
      instructions: [INS({ issueNow: true })],
    });
    const row = async (who: string) => ((await fx.get(who, sim())).body.data as { id: string; counts: { observations: number; instructions: number }; canWrite: boolean; canClose: boolean }[]).find((entry) => entry.id === visit)!;
    expect(await row('pm')).toMatchObject({ counts: { observations: 2, instructions: 1 }, canClose: true });
    expect(await row('pm')).toMatchObject({ canWrite: true });
    // Every party reads the same sheet. Only the consultants, the project manager and the clerk of works write on it.
    expect(await row('contractor')).toMatchObject({ counts: { observations: 2, instructions: 1 }, canWrite: false, canClose: false });
    expect(await row('client')).toMatchObject({ counts: { observations: 2, instructions: 1 }, canWrite: false, canClose: false });
    expect(await row('cow')).toMatchObject({ counts: { observations: 2, instructions: 1 }, canWrite: true, canClose: false });
  });
});

describe('saving a whole entry at once', () => {
  it('records observations and instructions together, an instruction linked to the observation it arose from', async () => {
    const visit = await open();
    const saved = await fx.post('consultant', `${sim(visit)}/entries`, {
      observations: [{ ref: 'o1', description: 'Honeycombing at the base of column C4', locationText: 'Level 3' }],
      instructions: [{ ref: 'i1', title: 'Repair column C4', body: 'Break out and repair', instructionType: 'defect_rectification', observationRef: 'o1', issueNow: true, dueDate: '2026-12-01' }],
    });
    expect(saved.status).toBe(201);
    const { observations: [observation], instructions: [instruction] } = saved.body.data.created;
    expect(observation).toMatchObject({ ref: 'o1', siteVisitId: visit, visibility: 'all_parties', locationText: 'Level 3' });
    expect(instruction).toMatchObject({ ref: 'i1', siteVisitId: visit, status: 'issued', visibility: 'all_parties', observationId: observation.id });
    const entries = await db.select().from(auditLogs).where(eq(auditLogs.entityId, visit));
    expect(entries.some((entry) => entry.action === 'sim.entries_recorded' && entry.actorUserId === fx.ids['consultant'])).toBe(true);
  });

  it('saves nothing at all when any one item is refused', async () => {
    const visit = await open();
    const refused = await fx.post('contractor', `${sim(visit)}/entries`, { observations: [OBS()], instructions: [INS()] });
    expect(refused.status).toBe(403);
    expect((await fx.get('pm', sim(visit))).body.data.entries.observations).toEqual([]);
    const badLink = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()], instructions: [INS({ observationRef: 'nope' })] });
    expect(badLink.status).toBe(400);
    expect((await fx.get('pm', sim(visit))).body.data.entries.observations).toEqual([]);
  });

  it('lets the consultants, the project manager and the clerk of works write and issue instructions, and nobody else write them', async () => {
    const visit = await open();
    // Written means issued, unless the writer saves it as a draft.
    expect((await fx.post('cow', `${sim(visit)}/entries`, { instructions: [INS()] })).body.data.created.instructions[0].status).toBe('issued');
    expect((await fx.post('cow', `${sim(visit)}/entries`, { instructions: [INS({ issueNow: false })] })).body.data.created.instructions[0].status).toBe('draft');
    expect((await fx.post('consultant', `${sim(visit)}/entries`, { instructions: [INS()] })).body.data.created.instructions[0].status).toBe('issued');
    expect((await fx.post('consultant', `${sim(visit)}/entries`, { instructions: [INS({ issueNow: false })] })).body.data.created.instructions[0].status).toBe('draft');
    expect((await fx.post('pm', `${sim(visit)}/entries`, { instructions: [INS()] })).status).toBe(201);
    for (const who of ['contractor', 'client']) expect((await fx.post(who, `${sim(visit)}/entries`, { instructions: [INS()] })).status, who).toBe(403);
  });

  it('has no defects: they are an instruction now, so a save of defects alone is refused and defects in a mixed save are not kept', async () => {
    const visit = await open();
    expect((await fx.post('consultant', `${sim(visit)}/entries`, { defects: [{ title: 'A defect', description: 'Not accepted any more' }] })).status).toBe(400);
    const mixed = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()], defects: [{ title: 'A defect', description: 'Not kept either' }] });
    expect(mixed.status).toBe(201);
    expect(mixed.body.data.created).not.toHaveProperty('defects');
  });

  it('refuses an empty save', async () => {
    const visit = await open();
    expect((await fx.post('consultant', `${sim(visit)}/entries`, {})).status).toBe(400);
  });
});

describe('where a note came from', () => {
  const sourceOf = async (who: string, visit: string) => (await fx.post(who, `${sim(visit)}/entries`, { observations: [OBS({ description: `Written by ${who}` })] })).body.data.created.observations[0].sourceKey as string;

  it('is the author\'s discipline, or their role when they have none, and is worked out by the system', async () => {
    const visit = await open();
    expect(await sourceOf('consultant', visit)).toBe('consultant');
    expect(await sourceOf('cow', visit)).toBe('clerk_of_works');

    const [architecture] = await db.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, 'architecture'));
    await db.update(projectMembers).set({ disciplineId: architecture!.id }).where(and(eq(projectMembers.projectId, fx.projectId), eq(projectMembers.userId, fx.ids['consultant']!)));
    expect(await sourceOf('consultant', visit)).toBe('architecture');
  });

  it('cannot be set by the author: a label sent with the note is ignored', async () => {
    const visit = await open();
    const made = await fx.post('cow', `${sim(visit)}/entries`, { observations: [{ description: 'Trying to pass as the architect', sourceKey: 'architecture' }] });
    expect(made.body.data.created.observations[0].sourceKey).toBe('clerk_of_works');
  });
});

describe('every party reads the page, each entry to its audience', () => {
  it('shows observations and instructions to every party by default, including the client-side clerk of works', async () => {
    const visit = await open();
    await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS({ description: 'Open to all' })], instructions: [INS({ issueNow: true })] });
    for (const who of ['pm', 'consultant', 'cow', 'contractor', 'client']) {
      const entries = (await fx.get(who, sim(visit))).body.data.entries;
      expect(entries.observations, who).toHaveLength(1);
      expect(entries.instructions, who).toHaveLength(1);
    }
  });

  it('shows every party the same sheet, whatever audience a device sends: there is none to choose', async () => {
    const visit = await open();
    await fx.post('consultant', `${sim(visit)}/entries`, {
      observations: [OBS({ description: 'Sent as PLENG only', visibility: 'internal' })],
      instructions: [INS({ visibility: 'contractor', issueNow: true })],
    });
    const seen = async (who: string) => { const e = (await fx.get(who, sim(visit))).body.data.entries; return [e.observations.length, e.instructions.length]; };
    for (const who of ['pm', 'consultant', 'contractor', 'client', 'cow']) expect(await seen(who), who).toEqual([1, 1]);
  });

  it('keeps an instruction that has not been issued to PLENG and its author: a draft is not yet an order', async () => {
    const visit = await open();
    await fx.post('consultant', `${sim(visit)}/entries`, { instructions: [INS({ issueNow: false })] });
    expect((await fx.get('pm', sim(visit))).body.data.entries.instructions).toHaveLength(1);
    for (const who of ['contractor', 'client', 'cow']) expect((await fx.get(who, sim(visit))).body.data.entries.instructions, who).toHaveLength(0);
  });

  it('lets the clerk of works, who writes from the client\'s side, see and issue their own draft, though nobody else on that side does', async () => {
    const visit = await open();
    const saved = await fx.post('cow', `${sim(visit)}/entries`, { instructions: [INS({ title: 'The clerk of works\' draft', issueNow: false })] });
    expect(saved.status).toBe(201);
    const id = saved.body.data.created.instructions[0].id as string;
    expect((await fx.get('cow', sim(visit))).body.data.entries.instructions.map((i: { id: string }) => i.id)).toEqual([id]);
    expect((await fx.get('client', sim(visit))).body.data.entries.instructions).toHaveLength(0);
    expect((await fx.post('cow', `${P()}/instructions/${id}/transitions`, { to: 'issued' })).status).toBe(200);
    expect((await fx.get('client', sim(visit))).body.data.entries.instructions).toHaveLength(1);
  });

  it('lets the clerk of works write on the sheet like a consultant: nothing is narrowed to an audience that leaves them out', async () => {
    const visit = await open();
    for (const visibility of ['internal', 'contractor', 'client']) {
      expect((await fx.post('cow', `${sim(visit)}/entries`, { observations: [OBS({ visibility })] })).status, visibility).toBe(201);
      expect((await fx.post('cow', `${P()}/observations`, { description: 'Seen on site', visibility })).body.data.visibility, visibility).toBe('all_parties');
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
    const visit = await open('Files check');
    const saved = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS({ description: 'Seen on site' })], instructions: [INS({ title: 'Repair the slab edge' })] });
    const { observations: [o], instructions: [i] } = saved.body.data.created;
    const observationPhoto = await attach('observation', o.id, 'wide-shot.jpg');
    const instructionPhoto = await attach('instruction', i.id, 'detail.jpg');
    await attach('instruction', i.id, 'never-finished.jpg', false);
    const page = await fx.get('consultant', sim(visit));
    expect(page.body.data.attachments[o.id].map((file: { id: string }) => file.id)).toEqual([observationPhoto]);
    expect(page.body.data.attachments[i.id].map((file: { id: string }) => file.id)).toEqual([instructionPhoto]);
  });

  it('shows every party the files of every entry on the page', async () => {
    const visit = await open('Files for everyone');
    const saved = await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS({ description: 'First' }), OBS({ description: 'Second' })] });
    const entries = saved.body.data.created.observations as { id: string; reference: string }[];
    for (const entry of entries) await attach('observation', entry.id, `${entry.reference}.jpg`);
    const keys = async (who: string) => Object.keys((await fx.get(who, sim(visit))).body.data.attachments as Record<string, unknown[]>).sort();
    for (const who of ['contractor', 'client', 'cow', 'consultant', 'pm']) expect(await keys(who), who).toEqual(entries.map((entry) => entry.id).sort());
  });

  it('is empty for a page with no files', async () => {
    const visit = await open('No files');
    await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()] });
    expect((await fx.get('consultant', sim(visit))).body.data.attachments).toEqual({});
  });
});

describe('files on the inspection itself', () => {
  const file = (over: object = {}) => ({ entityType: 'site_visit', filename: 'sim-page-3.jpg', mimeType: 'image/jpeg', sizeBytes: 2000, ...over });
  const keyOf = async (id: string) => (await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id)))[0]!.key;

  it('takes a photo of the paper SIM page, with its page number, and shows it to every party', async () => {
    const visit = await open();
    const registered = await fx.post('consultant', `${P()}/attachments`, file({ entityId: visit, kind: 'sim_page', simPageNumber: 3 }));
    expect(registered.status).toBe(201);
    const id = registered.body.data.attachment.id as string;
    storage.simulateUpload(await keyOf(id), 2000);
    expect((await fx.post('consultant', `${P()}/attachments/${id}/confirm`)).status).toBe(200);
    for (const who of ['consultant', 'contractor', 'client', 'cow']) {
      const page = await fx.get(who, sim(visit));
      expect(page.body.data.files, who).toHaveLength(1);
      expect(page.body.data.files[0], who).toMatchObject({ kind: 'sim_page', simPageNumber: 3 });
    }
  });

  it('is filed by those who file the manual; anyone who writes on the page may add ordinary evidence', async () => {
    const visit = await open();
    expect((await fx.post('contractor', `${P()}/attachments`, file({ entityId: visit, kind: 'sim_page' }))).status).toBe(403);
    expect((await fx.post('contractor', `${P()}/attachments`, file({ entityId: visit, filename: 'delivery.jpg' }))).status).toBe(403);
    expect((await fx.post('consultant', `${P()}/attachments`, file({ entityId: visit, filename: 'delivery.jpg' }))).status).toBe(201);
    expect((await fx.post('pm', `${P()}/attachments`, file({ entityId: visit, kind: 'sim_page', simPageNumber: 1 }))).status).toBe(201);
    expect((await fx.post('cow', `${P()}/attachments`, file({ entityId: visit, kind: 'sim_page', simPageNumber: 2 }))).status).toBe(201);
  });

  it('cannot be added by the client, or by anyone once the inspection is closed, pages of the paper manual included', async () => {
    const visit = await open();
    expect((await fx.post('client', `${P()}/attachments`, file({ entityId: visit }))).status).toBe(403);
    await close(visit);
    expect((await fx.post('consultant', `${P()}/attachments`, file({ entityId: visit }))).status).toBe(409);
    expect((await fx.post('pm', `${P()}/attachments`, file({ entityId: visit, kind: 'sim_page', simPageNumber: 1 }))).status).toBe(409);
  });
});

describe('a closed inspection\'s records can still be corrected, but never without saying why', () => {
  it('asks for a reason to change an observation from a closed inspection', async () => {
    const visit = await open();
    const made = (await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()] })).body.data.created.observations[0];
    await close(visit);
    const without = await fx.patch('consultant', `${P()}/observations/${made.id}`, { expectedVersion: made.version, description: 'Corrected wording after the visit' });
    expect(without.status).toBe(400);
    expect(JSON.stringify(without.body)).toMatch(/reason is required/i);
    const withReason = await fx.patch('consultant', `${P()}/observations/${made.id}`, { expectedVersion: made.version, description: 'Corrected wording after the visit', reason: 'Typing error' });
    expect(withReason.status).toBe(200);
  });

  it('does not ask while the inspection is open', async () => {
    const visit = await open();
    const made = (await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()] })).body.data.created.observations[0];
    expect((await fx.patch('consultant', `${P()}/observations/${made.id}`, { expectedVersion: made.version, description: 'Fixed while the page is still open' })).status).toBe(200);
  });
});

describe('a live page: knowing when a teammate changed it', () => {
  const revision = async (visit: string, who = 'cow') => (await fx.get(who, `${sim(visit)}/revision`)).body.data as { revision: string; status: string };

  it('stays the same while nothing changes, and changes when anyone writes or closes the page', async () => {
    const visit = await open('Live page check', 'pm');
    const before = await revision(visit);
    expect(before.status).toBe('open');
    expect((await revision(visit)).revision).toBe(before.revision);

    expect((await fx.post('consultant', `${sim(visit)}/entries`, { observations: [OBS()] })).status).toBe(201);
    const afterObservation = await revision(visit);
    expect(afterObservation.revision).not.toBe(before.revision);

    expect((await fx.post('consultant', `${sim(visit)}/entries`, { instructions: [INS({ issueNow: true })] })).status).toBe(201);
    const afterInstruction = await revision(visit);
    expect(afterInstruction.revision).not.toBe(afterObservation.revision);

    expect((await close(visit)).status).toBe(200);
    const closed = await revision(visit);
    expect(closed.status).toBe('closed');
    expect(closed.revision).not.toBe(afterInstruction.revision);
  });

  it('is only answered for people who may read the page, and only for inspections of that project', async () => {
    const visit = await open('Live page access', 'pm');
    expect((await fx.get('ict', `${sim(visit)}/revision`)).status).toBe(403);
    expect((await fx.get('pm', `${P()}/sim/00000000-0000-4000-8000-000000000000/revision`)).status).toBe(404);
  });
});
