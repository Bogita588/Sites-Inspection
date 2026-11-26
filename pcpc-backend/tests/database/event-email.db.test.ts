import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { withTransaction } from '../../src/database/transaction.js';
import { notifyInstruction } from '../../src/features/notifications/index.js';
import { notificationDeliveries, notifications } from '../../src/database/schema/notifications.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage } from '../setup/fake-storage.js';

let f: Fixture;
beforeAll(async () => {
  overrideStorage(createFakeStorage());
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
});
afterAll(() => overrideStorage(null));

const P = () => `/projects/${f.projectId}/instructions`;
const draft = async (extra: object = {}) => (await f.post('consultant', P(), { instructionType: 'work_sequence', dueDate: '2027-02-01', title: 'Lintel', body: 'Do it.', ...extra })).body.data.id as string;
const move = (who: string, id: string, to: string, comment?: string) => f.post(who, `${P()}/${id}/transitions`, comment ? { to, comment } : { to });
/** Issued, then the contractor starts the work and reports it. */
const reported = async (id: string) => {
  await move('consultant', id, 'issued');
  await move('contractor', id, 'in_progress');
  expect((await move('contractor', id, 'submitted_for_verification', 'Work done as instructed')).status).toBe(200);
};

/** What a person got about an instruction: the bell notices, and how many of them were also queued as email. */
const got = async (who: string, id: string, event: string) => {
  const rows = await db.select().from(notifications).where(and(eq(notifications.userId, f.ids[who]!), eq(notifications.entityId, id), eq(notifications.event, event)));
  let emailed = 0;
  for (const row of rows) emailed += (await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.notificationId, row.id))).length;
  return { bell: rows.length, emailed };
};

describe('which instruction events are emailed and which are the bell only', () => {
  it('rings the bell for an instruction issued on an inspection, and emails only one issued off site', async () => {
    const visit = (await f.post('consultant', `/projects/${f.projectId}/site-visits`, { purpose: 'On site today' })).body.data.id as string;
    const onSite = await draft({ siteVisitId: visit });
    expect((await move('consultant', onSite, 'issued')).status).toBe(200);
    expect(await got('pm', onSite, 'instruction.issued')).toEqual({ bell: 1, emailed: 0 });
    const offSite = await draft();
    expect((await move('consultant', offSite, 'issued')).status).toBe(200);
    expect(await got('pm', offSite, 'instruction.issued')).toEqual({ bell: 1, emailed: 1 });
  });

  it('keeps an edit bell only', async () => {
    const id = await draft();
    await move('consultant', id, 'issued');
    const created = (await f.get('consultant', `${P()}/${id}`)).body.data as { version: number };
    expect((await f.post('consultant', `${P()}/${id}/amendments`, { expectedVersion: created.version, reason: 'Date moved', dueDate: '2027-03-01' })).status).toBe(200);
    expect(await got('pm', id, 'instruction.amended')).toEqual({ bell: 1, emailed: 0 });
    expect(await got('contractor', id, 'instruction.amended')).toEqual({ bell: 1, emailed: 0 });
  });

  it('emails the clerk of works when work is reported, and only rings the bell for the issuer', async () => {
    const id = await draft();
    await reported(id);
    expect(await got('cow', id, 'instruction.submitted')).toEqual({ bell: 1, emailed: 1 });
    expect(await got('consultant', id, 'instruction.submitted')).toEqual({ bell: 1, emailed: 0 });
  });

  it('emails the project manager when work is verified on site, and the contractor when it is sent back', async () => {
    const id = await draft();
    await reported(id);
    // Verifying on site needs the clerk of works' photograph, which has its own tests; here the event itself is what matters.
    await withTransaction((tx) => notifyInstruction(tx, { event: 'instruction.site_verified', actorUserId: f.ids['cow']!, projectId: f.projectId, instruction: { id, reference: 'INS-9999', title: 'Lintel', assignedProjectOrganisationId: null, createdBy: f.ids['consultant']!, issuedBy: f.ids['consultant']! } }));
    expect(await got('pm', id, 'instruction.site_verified')).toEqual({ bell: 1, emailed: 1 });
    expect(await got('consultant', id, 'instruction.site_verified')).toEqual({ bell: 1, emailed: 0 });
    const back = await draft();
    await reported(back);
    expect((await move('cow', back, 'in_progress', 'Cracks remain at the left end.')).status).toBe(200);
    expect(await got('contractor', back, 'instruction.sent_back')).toEqual({ bell: 1, emailed: 1 });
    expect(await got('consultant', back, 'instruction.sent_back')).toEqual({ bell: 1, emailed: 0 });
  });

  it('keeps completion bell only', async () => {
    const id = await draft();
    await move('consultant', id, 'issued');
    expect((await move('pm', id, 'completed', 'Seen in person')).status).toBe(200);
    expect(await got('contractor', id, 'instruction.completed')).toEqual({ bell: 1, emailed: 0 });
  });
});

describe('a reply, and its answer', () => {
  it('tells the people it is directed to by bell and email, and the contractor when it is answered', async () => {
    const id = await draft();
    await move('consultant', id, 'issued');
    const made = await f.post('contractor', `${P()}/${id}/replies`, { type: 'time_change', body: 'Rain stopped the pour', newDueDate: '2027-03-01' });
    expect(made.status).toBe(201);
    // A time change is answered by the project manager (and the drafter, who is the consultant).
    expect(await got('pm', id, 'instruction.reply_directed')).toEqual({ bell: 1, emailed: 1 });
    expect(await got('consultant', id, 'instruction.reply_directed')).toEqual({ bell: 1, emailed: 1 });
    expect(await got('contractor', id, 'instruction.reply_directed')).toEqual({ bell: 0, emailed: 0 });
    expect(await got('client', id, 'instruction.reply_directed')).toEqual({ bell: 0, emailed: 0 });

    const answered = await f.post('pm', `${P()}/${id}/replies/${made.body.data.id}/decision`, { decision: 'accepted', note: 'Agreed' });
    expect(answered.status).toBe(200);
    expect(await got('contractor', id, 'instruction.reply_answered')).toEqual({ bell: 1, emailed: 1 });
    const row = (await db.select().from(notifications).where(and(eq(notifications.userId, f.ids['contractor']!), eq(notifications.event, 'instruction.reply_answered'))))[0]!;
    expect(row.body).toMatch(/Accepted: Agreed/);
    // The person who answered is not told about their own answer.
    expect(await got('pm', id, 'instruction.reply_answered')).toEqual({ bell: 0, emailed: 0 });
  });
});
