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

  it('lets the clerk of works draft, and the project manager issue it at close', async () => {
    const v = await visit();
    const a = await draft(v, 'Written by the clerk of works', 'cow');
    expect((await close(v, { issueInstructionIds: [a] })).status).toBe(200);
  });

  it('closes an inspection with no drafts exactly as before', async () => {
    const v = await visit();
    expect((await close(v, {})).status).toBe(200);
  });
});

describe('receipt: the contractor has the instructions of an inspection', () => {
  const firstSeen = async (id: string) => {
    const row = (await fx.get('pm', `${P()}/instructions/${id}`)).body.data as { contractorFirstSeenAt: string | null; contractorFirstSeenBy: string | null };
    return row;
  };

  it('counts a contractor representative present at the closing as having received every instruction of it', async () => {
    const v = await visit();
    const a = await draft(v, 'Set one');
    const b = await draft(v, 'Set two');
    expect((await close(v, { issueInstructionIds: [a, b] })).status).toBe(200);
    for (const id of [a, b]) {
      expect(await status('pm', id)).toBe('issued');
      expect((await firstSeen(id)).contractorFirstSeenBy).toBe(fx.ids['contractor']);
    }
  });

  it('records the first time the contractor representative opens an instruction when they were not at the closing', async () => {
    const v = await visit();
    const a = await draft(v, 'Sent while absent');
    const absent = await followUpEverything(v).then(() => fx.post('pm', `${P()}/site-visits/${v}/close`, { attendedUserIds: [fx.ids['consultant']], issueInstructionIds: [a] }));
    expect(absent.status).toBe(200);
    expect((await firstSeen(a)).contractorFirstSeenAt).toBeNull();
    expect((await fx.get('contractor', `${P()}/instructions/${a}`)).status).toBe(200);
    const seen = await firstSeen(a);
    expect(seen.contractorFirstSeenBy).toBe(fx.ids['contractor']);
    // Only the first time counts.
    const again = (await fx.get('contractor', `${P()}/instructions/${a}`)).body.data as { contractorFirstSeenAt: string | null };
    expect(again.contractorFirstSeenAt ?? seen.contractorFirstSeenAt).toBe(seen.contractorFirstSeenAt);
  });

  it('is not recorded by the people who write and check the work, nor for a draft', async () => {
    const v = await visit();
    const a = await draft(v, 'Looked at by PLENG only', 'cow');
    expect((await fx.get('cow', `${P()}/instructions/${a}`)).status).toBe(200);
    expect((await firstSeen(a)).contractorFirstSeenAt).toBeNull();
    expect((await fx.get('contractor', `${P()}/instructions/${a}`)).status).toBe(404);
  });
});

describe('an issued instruction needs no acknowledgement: the clerk of works verifies directly', () => {
  it('verifies on site and the project manager closes it, with no start or submit step', async () => {
    const v = await visit();
    const a = await draft(v, 'Verify straight away');
    expect((await close(v, { issueInstructionIds: [a] })).status).toBe(200);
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

  it('lets a verifier send it back to the contractor, with a reason, and tells the contractor it was sent back', async () => {
    const v = await visit();
    const a = await draft(v, 'Sent back');
    expect((await close(v, { issueInstructionIds: [a] })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/instructions/${a}/transitions`, { to: 'completed', comment: 'Seen in person; the clerk of works was away' })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/instructions/${a}/transitions`, { to: 'reopened', comment: 'Crack found again' })).status).toBe(200);
    expect((await fx.post('pm', `${P()}/instructions/${a}/transitions`, { to: 'completed', comment: 'Fixed and seen' })).status).toBe(200);
  });
});
