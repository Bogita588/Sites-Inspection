import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { observations } from '../../src/database/schema/site-operations.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});

let fx: Fixture;
const storage: FakeStorage = createFakeStorage();
const P = () => `/projects/${fx.projectId}`;
const REPORT = { periodStart: '2026-11-01', periodEnd: '2026-11-07', narrative: 'Columns cast up to Level 2 and block work started.', reportedPercent: 36 };

beforeAll(async () => {
  overrideStorage(storage);
  fx = await buildFixture();
});
afterAll(() => overrideStorage(null));

async function attach(who: string, entityType: string, entityId: string, filename = 'site.jpg', extra: object = {}) {
  const registered = await fx.post(who, `${P()}/attachments`, { entityType, entityId, filename, mimeType: 'image/jpeg', sizeBytes: 2000, ...extra });
  expect(registered.status, `${who} registers ${filename}`).toBe(201);
  const id = registered.body.data.attachment.id as string;
  const [row] = await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id));
  storage.simulateUpload(row!.key, 2000);
  expect((await fx.post(who, `${P()}/attachments/${id}/confirm`)).status).toBe(200);
  return id;
}
const folders = async (who: string) => Object.fromEntries(((await fx.get(who, `${P()}/files/folders`)).body.data as { key: string; count: number }[]).map((f) => [f.key, f.count]));
const filesIn = async (who: string, folder: string, query = '') => (await fx.get(who, `${P()}/files?folder=${folder}${query}`)).body.data as { items: { id: string; caption: string | null; record: { reference: string; type: string; visitId: string | null } }[]; total: number };
const report = async (who: string) => {
  const made = await fx.post(who, `${P()}/progress/reports`, REPORT);
  expect(made.status).toBe(201);
  return made.body.data as { id: string; version: number };
};
const send = async (who: string, r: { id: string; version: number }) => {
  const sent = await fx.post(who, `${P()}/progress/reports/${r.id}/submit`, { expectedVersion: r.version });
  expect(sent.status).toBe(200);
  return sent.body.data as { id: string; version: number };
};

describe('the Docs folders: reports', () => {
  let contractorReport: { id: string; version: number };
  let cowReport: { id: string; version: number };

  beforeAll(async () => {
    contractorReport = await report('contractor');
    await attach('contractor', 'progress_report', contractorReport.id, 'columns.jpg', { caption: 'Level 2 columns' });
    cowReport = await report('cow');
    await attach('cow', 'progress_report', cowReport.id, 'site-walk.jpg');
  });

  it('keeps a draft report\'s files to its author', async () => {
    expect((await folders('contractor'))['reports_contractor']).toBe(1);
    expect((await folders('cow'))['reports_clerk_of_works']).toBe(1);
    for (const who of ['pm', 'consultant', 'client']) {
      const counts = await folders(who);
      expect(counts['reports_contractor'], who).toBe(0);
      expect(counts['reports_clerk_of_works'], who).toBe(0);
    }
  });

  it('keeps the contractor and the clerk of works out of each other\'s folders', async () => {
    expect((await folders('cow'))['reports_contractor']).toBe(0);
    expect((await folders('contractor'))['reports_clerk_of_works']).toBe(0);
    expect((await filesIn('cow', 'reports_contractor')).total).toBe(0);
  });

  it('shows the project manager the files of a report once it is sent, in the folder of whoever wrote it', async () => {
    contractorReport = await send('contractor', contractorReport);
    cowReport = await send('cow', cowReport);
    const pm = await filesIn('pm', 'reports_contractor');
    expect(pm.total).toBe(1);
    expect(pm.items[0]).toMatchObject({ caption: 'Level 2 columns', record: { type: 'progress_report' } });
    expect(pm.items[0]!.record.reference).toMatch(/^PRG-/);
    expect((await filesIn('pm', 'reports_clerk_of_works')).total).toBe(1);
    expect((await folders('client'))['reports_contractor']).toBe(0);
  });

  it('shows the client the files of a signed-off, published report, and still never one writer\'s to the other', async () => {
    const signed = await fx.post('pm', `${P()}/progress/reports/${contractorReport.id}/sign-off`, { expectedVersion: contractorReport.version, publish: true });
    expect(signed.status).toBe(200);
    expect((await folders('client'))['reports_contractor']).toBe(1);
    expect((await folders('cow'))['reports_contractor']).toBe(0);
  });

  it('also stops the clerk of works opening the contractor\'s report files one by one', async () => {
    expect((await fx.get('cow', `${P()}/attachments?entityType=progress_report&entityId=${contractorReport.id}`)).status).toBe(404);
    expect((await fx.get('contractor', `${P()}/attachments?entityType=progress_report&entityId=${contractorReport.id}`)).status).toBe(200);
  });
});

describe('the Docs folders: observations and filters', () => {
  let visit: string;
  let withPhoto: string;

  beforeAll(async () => {
    visit = (await fx.post('consultant', `${P()}/site-visits`, { purpose: 'Folders visit' })).body.data.id as string;
    withPhoto = (await fx.post('consultant', `${P()}/observations`, { description: 'Honeycombing at column C4', siteVisitId: visit })).body.data.id as string;
    await attach('consultant', 'observation', withPhoto, 'c4.jpg', { caption: 'Column C4' });
    const other = (await fx.post('consultant', `${P()}/observations`, { description: 'Loose fence post by the gate' })).body.data.id as string;
    await attach('consultant', 'observation', other, 'fence.jpg');
    // The fence note is kept to PLENG.
    await db.update(observations).set({ visibility: 'internal' }).where(eq(observations.id, other));
  });

  it('lists observation files with their record, newest first, and counts them', async () => {
    expect((await folders('consultant'))['observations']).toBe(2);
    const listed = await filesIn('consultant', 'observations');
    expect(listed.total).toBe(2);
    expect(listed.items[0]!.record).toMatchObject({ type: 'observation' });
    expect(listed.items[0]!.record.reference).toMatch(/^OBS-/);
  });

  it('narrows a folder to one inspection, one record, or a range of days', async () => {
    const byVisit = await filesIn('consultant', 'observations', `&visitId=${visit}`);
    expect(byVisit.items.map((item) => item.caption)).toEqual(['Column C4']);
    expect((await filesIn('consultant', 'observations', `&recordId=${withPhoto}`)).total).toBe(1);
    expect((await filesIn('consultant', 'observations', '&from=2999-01-01')).total).toBe(0);
    expect((await filesIn('consultant', 'observations', '&from=2000-01-01&to=2999-12-31')).total).toBe(2);
  });

  it('shows the contractor and the client only the observations shared with them', async () => {
    for (const who of ['contractor', 'client']) {
      expect((await folders(who))['observations'], who).toBe(1);
      expect((await filesIn(who, 'observations')).items.map((item) => item.caption), who).toEqual(['Column C4']);
    }
    expect((await folders('consultant'))['observations']).toBe(2);
  });

  it('refuses a folder that does not exist, and a missing folder', async () => {
    expect((await fx.get('consultant', `${P()}/files?folder=secrets`)).status).toBe(400);
    expect((await fx.get('consultant', `${P()}/files`)).status).toBe(400);
  });
});
