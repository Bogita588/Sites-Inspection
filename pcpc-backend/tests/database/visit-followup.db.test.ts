import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

let fx: Fixture;
let storage: FakeStorage;
beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  fx = await buildFixture();
});
afterAll(() => overrideStorage(null));

const P = (project = fx.projectId) => `/projects/${project}`;
const attended = () => ['consultant', 'contractor'].map((key) => fx.ids[key]);
const meeting = () => ({ contactUserId: fx.ids['contractor'], method: 'in_person', happenedAt: new Date(Date.now() - 60_000).toISOString() });

async function openVisit(project = fx.projectId, who = 'consultant'): Promise<string> {
  const opened = await fx.post(who, `${P(project)}/site-visits`, { purpose: 'Walk-round' });
  expect(opened.status).toBe(201);
  return opened.body.data.id as string;
}
/** An instruction written and issued on its own visit, acknowledged at that visit's close. */
async function acknowledgedInstruction(title: string, project = fx.projectId): Promise<string> {
  const visit = await openVisit(project);
  const made = await fx.post('consultant', `${P(project)}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', title, body: `${title}: do it`, siteVisitId: visit });
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  // Closing needs every earlier instruction looked at, so whoever is filling the form does that first.
  const filler = project === fx.projectId ? 'cow' : 'contractor';
  for (const row of (await form(filler, visit, project)).rows) expect((await fill(filler, visit, row.instruction.id, { status: 'not_started', note: 'Not seen' }, project)).status).toBe(200);
  const closed = await fx.post('pm', `${P(project)}/site-visits/${visit}/close`, { attendedUserIds: attended(), issueInstructionIds: [id], acknowledgement: meeting() });
  expect(closed.status, JSON.stringify(closed.body)).toBe(200);
  return id;
}
async function evidence(who: string, instructionId: string, project = fx.projectId): Promise<void> {
  const registered = await fx.post(who, `${P(project)}/attachments`, { entityType: 'instruction', entityId: instructionId, filename: `${who}.jpg`, mimeType: 'image/jpeg', sizeBytes: 2048 });
  expect(registered.status).toBe(201);
  const id = registered.body.data.attachment.id as string;
  const [row] = await db.select().from(attachments).where(eq(attachments.id, id));
  storage.simulateUpload(row!.storageKey, 2048);
  expect((await fx.post(who, `${P(project)}/attachments/${id}/confirm`)).status).toBe(200);
}
const form = async (who: string, visit: string, project = fx.projectId) => (await fx.get(who, `${P(project)}/site-visits/${visit}/followup`)).body.data as {
  canFill: boolean;
  fillerRole: string | null;
  visitStatus: string;
  rows: { instruction: { id: string; reference: string; status: string }; line: { status: string; note: string; reportedByContractor: boolean; filledByName: string } | null }[];
};
const fill = (who: string, visit: string, instruction: string, body: object, project = fx.projectId) => fx.put(who, `${P(project)}/site-visits/${visit}/followup/${instruction}`, body);
const statusOf = async (id: string, project = fx.projectId) => (await fx.get('pm', `${P(project)}/instructions/${id}`)).body.data.status as string;

describe('the follow-up form of a visit', () => {
  it('lists the earlier instructions that are still open, and not the ones written at this visit', async () => {
    const earlier = await acknowledgedInstruction('Earlier one');
    const visit = await openVisit();
    const own = await fx.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', title: 'Written now', body: 'Written now', siteVisitId: visit });
    const rows = (await form('cow', visit)).rows.map((row) => row.instruction.id);
    expect(rows).toContain(earlier);
    expect(rows).not.toContain(own.body.data.id);
  });

  it('is filled by the clerk of works only, and the others can read it', async () => {
    const id = await acknowledgedInstruction('Who fills');
    const visit = await openVisit();
    expect((await form('cow', visit)).canFill).toBe(true);
    expect((await form('cow', visit)).fillerRole).toBe('clerk_of_works');
    for (const who of ['contractor', 'pm', 'consultant', 'client']) {
      const seen = await fx.get(who, `${P()}/site-visits/${visit}/followup`);
      if (seen.status === 200) expect(seen.body.data.canFill, who).toBe(false);
      expect((await fill(who, visit, id, { status: 'partly', note: 'Not mine to fill' })).status, who).toBe(403);
    }
  });

  it('records how the work stands without verifying it, and puts it on the instruction history', async () => {
    const id = await acknowledgedInstruction('Partly done');
    const visit = await openVisit();
    const saved = await fill('cow', visit, id, { status: 'partly', note: 'Rails fixed, paint missing' });
    expect(saved.status).toBe(200);
    expect(saved.body.data.verified).toBe(false);
    expect(await statusOf(id)).toBe('acknowledged');
    const row = (await form('cow', visit)).rows.find((entry) => entry.instruction.id === id)!;
    expect(row.line).toMatchObject({ status: 'partly', note: 'Rails fixed, paint missing', reportedByContractor: false });
    const history = JSON.stringify((await fx.get('contractor', `${P()}/instructions/${id}/history`)).body);
    expect(history).toContain('instruction.followup_recorded');
    expect(history).toContain('Partly done: Rails fixed, paint missing');
    // Changing it replaces the line, it does not add another.
    expect((await fill('cow', visit, id, { status: 'blocked', note: 'Waiting for the steel delivery' })).status).toBe(200);
    expect((await form('cow', visit)).rows.filter((entry) => entry.instruction.id === id)).toHaveLength(1);
  });

  it('counts "done" from the clerk of works as verifying on site, with the same rules: their own photograph and what they checked', async () => {
    const id = await acknowledgedInstruction('Done on site');
    const visit = await openVisit();
    const refused = await fill('cow', visit, id, { status: 'done', note: 'Cover is 40mm as drawn' });
    expect(refused.status).toBe(400);
    expect(await statusOf(id)).toBe('acknowledged');
    expect((await form('cow', visit)).rows.find((entry) => entry.instruction.id === id)!.line).toBeNull();
    await evidence('cow', id);
    const saved = await fill('cow', visit, id, { status: 'done', note: 'Cover is 40mm as drawn' });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.verified).toBe(true);
    expect(await statusOf(id)).toBe('site_verified');
    expect((await fx.post('pm', `${P()}/instructions/${id}/transitions`, { to: 'completed' })).status).toBe(200);
  });

  it('needs words, and a real status', async () => {
    const id = await acknowledgedInstruction('Validation');
    const visit = await openVisit();
    expect((await fill('cow', visit, id, { status: 'partly', note: 'ab' })).status).toBe(400);
    expect((await fill('cow', visit, id, { status: 'nearly', note: 'Almost there' })).status).toBe(400);
    expect((await fill('cow', visit, '00000000-0000-4000-8000-000000000000', { status: 'partly', note: 'Nothing here' })).status).toBe(404);
  });
});

describe('closing needs every earlier instruction followed up', () => {
  it('refuses to close, naming what is missing, and closes once every one has a line', async () => {
    const a = await acknowledgedInstruction('Needs a line A');
    const b = await acknowledgedInstruction('Needs a line B');
    const visit = await openVisit();
    const blocked = await fx.post('pm', `${P()}/site-visits/${visit}/close`, { attendedUserIds: attended() });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/follow-up/i);
    for (const id of [a, b]) expect((await fill('cow', visit, id, { status: 'not_started', note: 'Crew not on site yet' })).status).toBe(200);
    // Other earlier instructions in the shared project also need a line before this visit can close.
    for (const row of (await form('cow', visit)).rows) if (!row.line) expect((await fill('cow', visit, row.instruction.id, { status: 'not_started', note: 'Not seen' })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/site-visits/${visit}/close`, { attendedUserIds: attended() })).status).toBe(200);
  });

  it('keeps what was recorded as the visit report, locked once the visit is closed', async () => {
    const id = await acknowledgedInstruction('Report me');
    const visit = await openVisit();
    for (const row of (await form('cow', visit)).rows) expect((await fill('cow', visit, row.instruction.id, { status: row.instruction.id === id ? 'partly' : 'not_started', note: 'Seen on the day' })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/site-visits/${visit}/close`, { attendedUserIds: attended() })).status).toBe(200);
    const report = await form('contractor', visit);
    expect(report.visitStatus).toBe('closed');
    expect(report.canFill).toBe(false);
    expect(report.rows.find((entry) => entry.instruction.id === id)!.line).toMatchObject({ status: 'partly', note: 'Seen on the day' });
    expect((await fill('cow', visit, id, { status: 'done', note: 'Too late to change' })).status).toBe(409);
  });
});

describe('a project with no clerk of works', () => {
  let other = '';
  const instructionIds: string[] = [];
  beforeAll(async () => {
    const orgs = (await fx.get('ict', `/projects/${fx.projectId}`)).body.data.organisations as { organisationId: string; projectRole: string }[];
    const created = await fx.post('ict', '/projects', { reference: 'PRJ-T-FU', name: 'No clerk of works', lifecyclePhase: 'in_progress' });
    expect(created.status).toBe(201);
    other = created.body.data.id as string;
    const onOther = (await fx.get('ict', `/projects/${other}`)).body.data.organisations as { id: string; projectRole: string }[];
    const consultantOrg = onOther.find((o) => o.projectRole === 'consultant')!.id;
    const linked = await fx.post('ict', `/projects/${other}/organisations`, { organisationId: orgs.find((o) => o.projectRole === 'contractor')!.organisationId, projectRole: 'contractor' });
    expect(linked.status).toBe(201);
    const contractorOrg = linked.body.data.id as string;
    for (const [key, roleKey, org] of [['consultant', 'consultant', consultantOrg], ['contractor', 'contractor_representative', contractorOrg]] as const) {
      expect((await fx.post('ict', `/projects/${other}/members`, { userId: fx.ids[key], roleKey, projectOrganisationId: org })).status, `add ${key}`).toBe(201);
    }
    instructionIds.push(await acknowledgedInstruction('Reported by the contractor', other));
  });

  it('lets the contractor representative fill it, marked as reported by them, and "done" does not verify', async () => {
    const visit = await openVisit(other);
    const seen = await form('contractor', visit, other);
    expect(seen.canFill).toBe(true);
    expect(seen.fillerRole).toBe('contractor');
    const saved = await fill('contractor', visit, instructionIds[0]!, { status: 'done', note: 'Finished on Friday, photos sent' }, other);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data).toMatchObject({ reportedByContractor: true, verified: false });
    expect(await statusOf(instructionIds[0]!, other)).toBe('acknowledged');
    expect((await form('contractor', visit, other)).rows[0]!.line).toMatchObject({ status: 'done', reportedByContractor: true });
  });
});
