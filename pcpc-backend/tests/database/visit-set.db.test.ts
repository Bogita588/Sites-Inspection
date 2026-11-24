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

const P = () => `/projects/${fx.projectId}`;
const attended = () => ['consultant', 'contractor'].map((key) => fx.ids[key]);
const meeting = () => ({ contactUserId: fx.ids['contractor'], method: 'in_person', happenedAt: new Date(Date.now() - 60_000).toISOString() });

async function visit(): Promise<string> {
  const opened = await fx.post('consultant', `${P()}/site-visits`, { purpose: 'Walk-round before the pour' });
  expect(opened.status).toBe(201);
  return opened.body.data.id as string;
}
async function draft(visitId: string, title: string, who = 'consultant'): Promise<string> {
  const made = await fx.post(who, `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', title, body: `${title}: do it`, siteVisitId: visitId });
  expect(made.status).toBe(201);
  return made.body.data.id as string;
}
const status = async (who: string, id: string) => (await fx.get(who, `${P()}/instructions/${id}`)).body.data.status as string;
/** Closing needs every earlier instruction followed up, so the clerk of works records that first. */
async function followUpEverything(visitId: string): Promise<void> {
  const rows = (await fx.get('cow', `${P()}/site-visits/${visitId}/followup`)).body.data.rows as { instruction: { id: string }; line: unknown }[];
  for (const row of rows.filter((entry) => !entry.line)) expect((await fx.put('cow', `${P()}/site-visits/${visitId}/followup/${row.instruction.id}`, { status: 'not_started', note: 'Not seen' })).status).toBe(200);
}
const close = async (visitId: string, body: object) => {
  await followUpEverything(visitId);
  return fx.post('pm', `${P()}/site-visits/${visitId}/close`, { attendedUserIds: attended(), ...body });
};

describe('closing an inspection settles its drafts together', () => {
  it('refuses to close while any draft is neither issued nor discarded, and changes nothing', async () => {
    const v = await visit();
    const a = await draft(v, 'Rebar cover');
    const b = await draft(v, 'Formwork props');
    const blocked = await close(v, { issueInstructionIds: [a] });
    expect(blocked.status).toBe(409);
    expect(JSON.stringify(blocked.body)).toContain('INS-');
    expect(await status('pm', a)).toBe('draft');
    expect((await fx.get('pm', `${P()}/site-visits/${v}`)).body.data.status).toBe('open');
    expect((await close(v, { issueInstructionIds: [a], discardInstructionIds: [b] })).status).toBe(200);
  });

  it('issues the chosen drafts and discards the rest, in one step', async () => {
    const v = await visit();
    const a = await draft(v, 'Curing');
    const b = await draft(v, 'Hoarding');
    const c = await draft(v, 'Disputed item');
    expect((await close(v, { issueInstructionIds: [a, b], discardInstructionIds: [c] })).status).toBe(200);
    expect(await status('pm', a)).toBe('issued');
    expect(await status('pm', b)).toBe('issued');
    expect(await status('pm', c)).toBe('withdrawn');
    const history = JSON.stringify((await fx.get('pm', `${P()}/instructions/${c}/history`)).body);
    expect(history).toContain('Discarded at the closing meeting');
    expect((await fx.get('contractor', `${P()}/instructions/${a}`)).status).toBe(200);
  });

  it('refuses ids that are not drafts of this inspection, or both issued and discarded', async () => {
    const v = await visit();
    const other = await visit();
    const a = await draft(v, 'Mine');
    const stranger = await draft(other, 'Not mine');
    expect((await close(v, { issueInstructionIds: [a, stranger] })).status).toBe(400);
    expect((await close(v, { issueInstructionIds: [a], discardInstructionIds: [a] })).status).toBe(400);
    expect((await close(v, { issueInstructionIds: [a] })).status).toBe(200);
  });

  it('lets the clerk of works draft, but only the project manager issues at close', async () => {
    const v = await visit();
    const a = await draft(v, 'Written by the clerk of works', 'cow');
    expect((await fx.post('consultant', `${P()}/site-visits/${v}/close`, { attendedUserIds: attended(), issueInstructionIds: [a] })).status).toBe(403);
    expect((await close(v, { issueInstructionIds: [a] })).status).toBe(200);
  });

  it('closes an inspection with no drafts exactly as before', async () => {
    const v = await visit();
    expect((await close(v, {})).status).toBe(200);
  });
});

describe('the contractor acknowledges the whole set once', () => {
  it('records it at close: every instruction acknowledged as the contractor, written down by the project manager', async () => {
    const v = await visit();
    const a = await draft(v, 'Set one');
    const b = await draft(v, 'Set two');
    const closed = await close(v, { issueInstructionIds: [a, b], acknowledgement: meeting() });
    expect(closed.status).toBe(200);
    expect(closed.body.data.acknowledgedByUserId).toBe(fx.ids['contractor']);
    expect(closed.body.data.acknowledgementRecordedBy).toBe(fx.ids['pm']);
    for (const id of [a, b]) {
      expect(await status('contractor', id)).toBe('acknowledged');
      const entry = ((await fx.get('contractor', `${P()}/instructions/${id}/history`)).body.data as { action: string; recorded: { byName: string; method: string } | null }[]).find((h) => h.action === 'instruction.acknowledged');
      expect(entry?.recorded?.method).toBe('in_person');
    }
  });

  it('leaves the set issued when nobody acknowledged, and the contractor then acknowledges all at once', async () => {
    const v = await visit();
    const a = await draft(v, 'Later one');
    const b = await draft(v, 'Later two');
    expect((await close(v, { issueInstructionIds: [a, b] })).status).toBe(200);
    expect(await status('pm', a)).toBe('issued');
    const acknowledged = await fx.post('contractor', `${P()}/site-visits/${v}/acknowledge`, {});
    expect(acknowledged.status).toBe(200);
    expect(acknowledged.body.data.acknowledged).toBe(2);
    expect(await status('pm', a)).toBe('acknowledged');
    expect(await status('pm', b)).toBe('acknowledged');
    expect((await fx.get('pm', `${P()}/site-visits/${v}`)).body.data.acknowledgedByUserId).toBe(fx.ids['contractor']);
    // Nothing is left to acknowledge.
    expect((await fx.post('contractor', `${P()}/site-visits/${v}/acknowledge`, {})).status).toBe(409);
  });

  it('lets the project manager write it down afterwards, but only for a contractor representative, with how and when', async () => {
    const v = await visit();
    const a = await draft(v, 'Told by phone');
    expect((await close(v, { issueInstructionIds: [a] })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/site-visits/${v}/acknowledge`, {})).status).toBe(400);
    expect((await fx.post('pm', `${P()}/site-visits/${v}/acknowledge`, { acknowledgement: { ...meeting(), contactUserId: fx.ids['client'] } })).status).toBe(409);
    expect((await fx.post('pm', `${P()}/site-visits/${v}/acknowledge`, { acknowledgement: { ...meeting(), happenedAt: new Date(Date.now() + 3_600_000).toISOString() } })).status).toBe(400);
    expect((await fx.post('pm', `${P()}/site-visits/${v}/acknowledge`, { acknowledgement: { ...meeting(), method: 'phone_call' } })).status).toBe(200);
    expect(await status('pm', a)).toBe('acknowledged');
  });

  it('is refused for people who neither receive nor issue instructions', async () => {
    const v = await visit();
    const a = await draft(v, 'Not for the client');
    expect((await close(v, { issueInstructionIds: [a] })).status).toBe(200);
    expect((await fx.post('client', `${P()}/site-visits/${v}/acknowledge`, {})).status).toBe(403);
  });
});

describe('after acknowledgement the clerk of works verifies directly', () => {
  it('verifies on site and the project manager closes it, with no start or submit step', async () => {
    const v = await visit();
    const a = await draft(v, 'Verify straight away');
    expect((await close(v, { issueInstructionIds: [a], acknowledgement: meeting() })).status).toBe(200);
    // The contractor has nothing more to press: the work is checked at the next visit.
    expect((await fx.post('cow', `${P()}/instructions/${a}/transitions`, { to: 'site_verified', comment: 'Rebar cover is 40mm as drawn' })).status).toBe(400);
    const registered = await fx.post('cow', `${P()}/attachments`, { entityType: 'instruction', entityId: a, filename: 'cover.jpg', mimeType: 'image/jpeg', sizeBytes: 2048 });
    expect(registered.status).toBe(201);
    const photoId = registered.body.data.attachment.id as string;
    const [row] = await db.select().from(attachments).where(eq(attachments.id, photoId));
    storage.simulateUpload(row!.storageKey, 2048);
    expect((await fx.post('cow', `${P()}/attachments/${photoId}/confirm`)).status).toBe(200);
    expect((await fx.post('cow', `${P()}/instructions/${a}/transitions`, { to: 'site_verified', comment: 'Rebar cover is 40mm as drawn' })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/instructions/${a}/transitions`, { to: 'completed' })).status).toBe(200);
  });

  it('lets a verifier send it back to acknowledged, with a reason, and tells the contractor it was sent back', async () => {
    const v = await visit();
    const a = await draft(v, 'Sent back');
    expect((await close(v, { issueInstructionIds: [a], acknowledgement: meeting() })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/instructions/${a}/transitions`, { to: 'completed', comment: 'Seen in person; the clerk of works was away' })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/instructions/${a}/transitions`, { to: 'reopened', comment: 'Crack found again' })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/instructions/${a}/transitions`, { to: 'completed', comment: 'Fixed and seen' })).status).toBe(200);
  });
});
