import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { instructions } from '../../src/database/schema/site-operations.js';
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
const make = async (as = 'consultant') => {
  const id = (await f.post(as, P(), { instructionType: 'work_sequence', dueDate: '2027-02-01', title: 'Lintel', body: 'Replace it.' })).body.data.id as string;
  return id;
};
const issue = async (as = 'consultant') => {
  const id = await make(as);
  expect((await f.post(as, `${P()}/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  return id;
};
const move = (who: string, id: string, to: string, comment?: string) => f.post(who, `${P()}/${id}/transitions`, comment ? { to, comment } : { to });
const respond = (who: string, id: string, kind: string, body: string) => f.post(who, `${P()}/${id}/responses`, { kind, body });
const waiting = async (who: string) => {
  const data = (await f.get(who, '/me/overview')).body.data as { projects: { projectId: string; awaitingYou: number }[] };
  return data.projects.find((p) => p.projectId === f.projectId)!.awaitingYou;
};
const notices = async (who: string, id: string, event: string) => {
  const rows = await db.select().from(notifications).where(and(eq(notifications.userId, f.ids[who]!), eq(notifications.entityId, id), eq(notifications.event, event)));
  let emailed = 0;
  for (const row of rows) emailed += (await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.notificationId, row.id))).length;
  return { bell: rows.length, emailed };
};

describe('the contractor answers an issued instruction', () => {
  it('declines with a reason, keeps the instruction in force, and tells the writer', async () => {
    const id = await issue();
    expect((await respond('contractor', id, 'decline', '')).status).toBe(400);
    expect((await respond('contractor', id, 'decline', 'The lintel size cannot be supplied')).status).toBe(201);
    expect((await f.get('contractor', `${P()}/${id}`)).body.data.status).toBe('issued');
    expect(await notices('consultant', id, 'instruction.declined')).toMatchObject({ bell: 1 });
    expect(await notices('pm', id, 'instruction.declined')).toMatchObject({ bell: 1 });
    expect((await respond('client', id, 'decline', 'Not mine to decline')).status).toBeGreaterThanOrEqual(403);
  });

  it('records a decline for the contractor, marked as recorded by the clerk of works', async () => {
    const id = await issue();
    const said = await f.post('cow', `${P()}/${id}/record-for-contractor`, { contactUserId: f.ids['contractor'], action: 'decline', method: 'phone_call', happenedAt: new Date().toISOString(), note: 'Supplier cannot deliver by Friday' });
    expect(said.status).toBe(201);
    expect((await f.post('cow', `${P()}/${id}/record-for-contractor`, { contactUserId: f.ids['contractor'], action: 'decline', method: 'phone_call', happenedAt: new Date().toISOString(), note: 'No' })).status).toBe(400);
    const answers = (await f.get('pm', `${P()}/${id}/responses`)).body.data as { kind: string; body: string }[];
    expect(answers.find((r) => r.kind === 'decline')?.body).toContain('Supplier cannot deliver by Friday');
  });

  it('moves the ball: a question or decline leaves the contractor list and waits on the writer, until the writer amends', async () => {
    const id = await issue();
    const before = await waiting('contractor');
    const writerBefore = await waiting('consultant');
    expect((await respond('contractor', id, 'clarification_request', 'Which gridline is this?')).status).toBe(201);
    expect(await waiting('contractor')).toBe(before - 1);
    expect(await waiting('consultant')).toBe(writerBefore + 1);
    const amended = await f.post('consultant', `${P()}/${id}/amendments`, { expectedVersion: (await f.get('consultant', `${P()}/${id}`)).body.data.version, reason: 'Gridline C, see sketch', dueDate: '2027-03-01' });
    expect(amended.status).toBe(200);
    expect(await waiting('contractor')).toBe(before);
    expect(await waiting('consultant')).toBe(writerBefore);
  });
});

describe('Work complete and closing', () => {
  it('lets the contractor report the work done from an issued instruction, but only with a note', async () => {
    const id = await issue();
    expect((await move('contractor', id, 'submitted_for_verification')).status).toBe(400);
    expect((await move('contractor', id, 'submitted_for_verification', 'No')).status).toBe(400);
    expect((await move('contractor', id, 'submitted_for_verification', 'Lintel replaced and made good')).status).toBe(200);
  });

  it('lets the consultant who wrote it close it, and the project manager close any, but not the Project Lead or a consultant who did not write it', async () => {
    const own = await issue('consultant');
    await move('contractor', own, 'submitted_for_verification', 'Done as instructed');
    expect((await move('consultant', own, 'completed', 'Seen on site and sound')).status).toBe(200);

    const pmWrote = await issue('pm');
    await move('contractor', pmWrote, 'submitted_for_verification', 'Done as instructed');
    expect((await move('consultant', pmWrote, 'completed', 'Not mine to close')).status).toBe(403);
    expect((await move('mce', pmWrote, 'completed', 'Not mine either')).status).toBe(403);
    expect((await move('pm', pmWrote, 'completed', 'Checked by the project manager')).status).toBe(200);
  });
});

describe('waiting on the writer to close', () => {
  it('counts finished work on an instruction the consultant wrote, but not on one the project manager wrote', async () => {
    const before = await waiting('consultant');
    const own = await issue('consultant');
    await move('contractor', own, 'submitted_for_verification', 'Done as instructed');
    const others = await issue('pm');
    await move('contractor', others, 'submitted_for_verification', 'Done as instructed');
    // The project has a clerk of works, so it waits on them first; once they have verified it, it waits on its writer.
    expect(await waiting('consultant')).toBe(before);
    await db.update(instructions).set({ status: 'site_verified' }).where(eq(instructions.id, own));
    await db.update(instructions).set({ status: 'site_verified' }).where(eq(instructions.id, others));
    expect(await waiting('consultant')).toBe(before + 1);
    expect((await move('consultant', own, 'completed', 'Seen and sound')).status).toBe(200);
    expect(await waiting('consultant')).toBe(before);
  });
});

describe('the list says what the contractor asked or declined', () => {
  it('shows the open question or decline, and clears it once the writer answers', async () => {
    const id = await issue();
    const ask = async () => ((await f.get('consultant', P())).body.data as { id: string; openAsk: { kind: string; body: string } | null }[]).find((i) => i.id === id)!.openAsk;
    expect(await ask()).toBeNull();
    await respond('contractor', id, 'decline', 'Cannot supply the lintel');
    expect(await ask()).toEqual({ kind: 'decline', body: 'Cannot supply the lintel' });
    await respond('consultant', id, 'clarification_reply', 'Use the precast type');
    expect(await ask()).toBeNull();
  });
});
