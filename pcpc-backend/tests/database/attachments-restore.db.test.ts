import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { purgeExpiredAttachments } from '../../src/features/attachments/index.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

let fx: Fixture;
let storage: FakeStorage;
let observationId: string;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  fx = await buildFixture();
  const visit = await fx.post('pm', `/projects/${fx.projectId}/site-visits`, { purpose: 'Restore test' });
  expect(visit.status).toBe(201);
  const note = await fx.post('consultant', `/projects/${fx.projectId}/observations`, { description: 'Crack seen on the wall', siteVisitId: visit.body.data.id });
  expect(note.status).toBe(201);
  observationId = note.body.data.id;
});
afterAll(() => overrideStorage(null));

const files = () => `/projects/${fx.projectId}/attachments`;
const keyOf = async (id: string) => (await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id)))[0]!.key;

async function attach(who: string): Promise<string> {
  const registered = await fx.post(who, files(), { entityType: 'observation', entityId: observationId, filename: 'wall.jpg', mimeType: 'image/jpeg', sizeBytes: 2000 });
  expect(registered.status).toBe(201);
  const id = registered.body.data.attachment.id as string;
  storage.simulateUpload(await keyOf(id), 2000);
  expect((await fx.post(who, `${files()}/${id}/confirm`)).status).toBe(200);
  return id;
}
const listed = async () => ((await fx.get('pm', `${files()}?entityType=observation&entityId=${observationId}`)).body.data as { id: string }[]).map((a) => a.id);

describe('taking down and bringing back a file', () => {
  it('lets the project manager and the Project Lead take down anyone\'s file, with a reason, and no one else', async () => {
    const id = await attach('consultant');
    expect((await fx.post('consultant', `${files()}/${id}/remove`, { reason: 'Wrong photo' })).status).toBe(403);
    expect((await fx.post('contractor', `${files()}/${id}/remove`, { reason: 'Wrong photo' })).status).toBe(403);
    expect((await fx.post('pm', `${files()}/${id}/remove`, {})).status).toBe(400);
    expect((await fx.post('pm', `${files()}/${id}/remove`, { reason: 'Wrong photo' })).status).toBe(200);
    expect(await listed()).not.toContain(id);

    const other = await attach('contractor');
    expect((await fx.post('mce', `${files()}/${other}/remove`, { reason: 'Not ours' })).status).toBe(200);
    const entry = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, other))).find((e) => e.action === 'attachment.removed');
    expect(entry).toMatchObject({ reason: 'Not ours' });
  });

  it('lists the recently removed for managers only, and brings a file back', async () => {
    const id = await attach('contractor');
    expect((await fx.post('pm', `${files()}/${id}/remove`, { reason: 'Mistake' })).status).toBe(200);
    expect((await fx.get('contractor', `/projects/${fx.projectId}/removed-files`)).status).toBe(403);
    const removed = (await fx.get('pm', `/projects/${fx.projectId}/removed-files`)).body.data as { id: string; restorableUntil: string }[];
    expect(removed.map((r) => r.id)).toContain(id);

    expect((await fx.post('contractor', `${files()}/${id}/restore`)).status).toBe(403);
    expect((await fx.post('pm', `${files()}/${id}/restore`)).status).toBe(200);
    expect(await listed()).toContain(id);
    expect((await fx.get('pm', `/projects/${fx.projectId}/removed-files`)).body.data.map((r: { id: string }) => r.id)).not.toContain(id);
    expect((await fx.post('pm', `${files()}/${id}/restore`)).status).toBe(404);
  });

  it('erases the stored file after 30 days, and then it can no longer come back', async () => {
    const young = await attach('contractor');
    const old = await attach('contractor');
    await fx.post('pm', `${files()}/${young}/remove`, { reason: 'Fresh' });
    await fx.post('pm', `${files()}/${old}/remove`, { reason: 'Old' });
    await db.update(attachments).set({ deletedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(attachments.id, old));
    const oldKey = await keyOf(old);
    const youngKey = await keyOf(young);

    expect(await purgeExpiredAttachments()).toBeGreaterThanOrEqual(1);
    expect(storage.has(oldKey)).toBe(false);
    expect(storage.has(youngKey)).toBe(true);
    expect((await fx.post('pm', `${files()}/${old}/restore`)).status).toBe(404);
    expect((await fx.post('pm', `${files()}/${young}/restore`)).status).toBe(200);
    expect(await purgeExpiredAttachments()).toBe(0);
  });
});
