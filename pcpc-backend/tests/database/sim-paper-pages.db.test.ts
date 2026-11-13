import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});

let f: Fixture;
let storage: FakeStorage;
beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  f = await buildFixture();
  return () => overrideStorage(null);
});

const P = () => `/projects/${f.projectId}`;
const open = async (who = 'pm') => (await f.post(who, `${P()}/site-visits`, { purpose: 'Pre-pour inspection of the Level 3 slab' })).body.data.id as string;
const page = (visit: string, over: object = {}) => ({ entityType: 'site_visit', entityId: visit, kind: 'sim_page', filename: 'page.jpg', mimeType: 'image/jpeg', sizeBytes: 2000, ...over });

/** Files a page of the paper manual and confirms the photo arrived. */
async function file(visit: string, over: object = {}, who = 'consultant'): Promise<string> {
  const registered = await f.post(who, `${P()}/attachments`, page(visit, over));
  expect(registered.status, `${who} files`).toBe(201);
  const id = registered.body.data.attachment.id as string;
  const [row] = await db.select().from(attachments).where(eq(attachments.id, id));
  storage.simulateUpload(row!.storageKey, 2000);
  expect((await f.post(who, `${P()}/attachments/${id}/confirm`)).status).toBe(200);
  return id;
}
const change = (who: string, id: string, body: object) => f.patch(who, `${P()}/attachments/${id}`, body);

describe('who signed a page of the paper manual', () => {
  it('is filed with the page, as written on it: name, organisation, role and the date', async () => {
    const visit = await open();
    const id = await file(visit, { simPageNumber: 4, signatoryName: 'Peter Mwangi', signatoryOrganisation: 'Kijani Builders', signatoryRole: 'Site agent', signedOn: '2026-11-10' });
    for (const who of ['consultant', 'contractor', 'client', 'cow']) {
      const shown = (await f.get(who, `${P()}/sim/${visit}`)).body.data.files[0];
      expect(shown, who).toMatchObject({ id, simPageNumber: 4, signatoryName: 'Peter Mwangi', signatoryOrganisation: 'Kijani Builders', signatoryRole: 'Site agent', signedOn: '2026-11-10' });
    }
  });

  it('is optional: a page with nobody named is fine, and shows nothing', async () => {
    const visit = await open();
    await file(visit);
    expect((await f.get('pm', `${P()}/sim/${visit}`)).body.data.files[0]).toMatchObject({ signatoryName: null, signatoryOrganisation: null, signatoryRole: null, signedOn: null });
  });

  it('belongs only to a page of the paper manual, never to ordinary evidence', async () => {
    const visit = await open();
    const refused = await f.post('consultant', `${P()}/attachments`, { entityType: 'site_visit', entityId: visit, filename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2000, signatoryName: 'Peter Mwangi' });
    expect(refused.status).toBe(400);
  });

  it('is refused when it is not a real name, date or length', async () => {
    const visit = await open();
    for (const bad of [{ signatoryName: '' }, { signatoryName: 'x'.repeat(121) }, { signedOn: '10/11/2026' }, { signedOn: 'yesterday' }]) {
      expect((await f.post('consultant', `${P()}/attachments`, page(visit, bad))).status, JSON.stringify(bad)).toBe(400);
    }
  });
});

describe('correcting a page after it was filed', () => {
  it('changes its number and who signed it, for those who file the manual, and says what changed', async () => {
    const visit = await open();
    const id = await file(visit, { simPageNumber: 1 });
    for (const who of ['pm', 'consultant', 'cow']) {
      const changed = await change(who, id, { simPageNumber: 2, signatoryName: `Signed by ${who}`, signatoryOrganisation: 'Kijani Builders', signatoryRole: 'Site agent', signedOn: '2026-11-11' });
      expect(changed.status, who).toBe(200);
      expect(changed.body.data, who).toMatchObject({ simPageNumber: 2, signatoryName: `Signed by ${who}`, signedOn: '2026-11-11' });
      expect(changed.body.data).not.toHaveProperty('storageKey');
    }
    const entries = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, 'attachment.page_updated')));
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ previousValue: { simPageNumber: 1 }, newValue: { simPageNumber: 2, signatoryName: 'Signed by pm' } });
  });

  it('clears a detail with null or an empty text, and leaves what was not sent', async () => {
    const visit = await open();
    const id = await file(visit, { simPageNumber: 7, signatoryName: 'Peter Mwangi', signatoryRole: 'Site agent' });
    const cleared = await change('pm', id, { signatoryName: null, signatoryRole: '' });
    expect(cleared.body.data).toMatchObject({ simPageNumber: 7, signatoryName: null, signatoryRole: null });
    expect((await change('pm', id, { simPageNumber: null })).body.data.simPageNumber).toBeNull();
  });

  it('does nothing, and records nothing, when nothing would change', async () => {
    const visit = await open();
    const id = await file(visit, { simPageNumber: 3 });
    expect((await change('pm', id, { simPageNumber: 3 })).status).toBe(200);
    const entries = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, 'attachment.page_updated')));
    expect(entries).toHaveLength(0);
  });

  it('is for those who file the manual: not the contractor or the client', async () => {
    const visit = await open();
    const id = await file(visit);
    for (const who of ['contractor', 'client']) expect((await change(who, id, { signatoryName: 'Someone' })).status, who).toBe(403);
  });

  it('is only for a page of the manual, not ordinary evidence', async () => {
    const visit = await open();
    const evidence = await f.post('contractor', `${P()}/attachments`, { entityType: 'site_visit', entityId: visit, filename: 'delivery.jpg', mimeType: 'image/jpeg', sizeBytes: 2000 });
    const refused = await change('pm', evidence.body.data.attachment.id, { simPageNumber: 2 });
    expect(refused.status).toBe(409);
  });

  it('is closed once the inspection is closed: the page is locked', async () => {
    const visit = await open();
    const id = await file(visit, { simPageNumber: 1 });
    expect((await f.post('pm', `${P()}/site-visits/${visit}/close`, { attendedUserIds: [f.ids['consultant']] })).status).toBe(200);
    const refused = await change('pm', id, { simPageNumber: 2 });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
    expect((await f.get('pm', `${P()}/sim/${visit}`)).body.data.files[0].simPageNumber).toBe(1);
  });

  it('refuses a number that is not a page number, an unknown field, an empty change and a page that does not exist', async () => {
    const visit = await open();
    const id = await file(visit);
    for (const bad of [{ simPageNumber: 0 }, { simPageNumber: 1.5 }, { simPageNumber: 10000 }, { key: 'x' }, {}, { signedOn: 'soon' }]) {
      expect((await change('pm', id, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await change('pm', '00000000-0000-4000-8000-000000000000', { simPageNumber: 2 })).status).toBe(404);
  });
});

describe('the list of inspections shows the paper manual', () => {
  const row = async (who: string, visit: string) => ((await f.get(who, `${P()}/sim`)).body.data as { id: string; counts: { pages: number }; coverAttachmentId: string | null }[]).find((entry) => entry.id === visit)!;

  it('has no pages and no cover until a page is filed', async () => {
    const visit = await open();
    expect(await row('pm', visit)).toMatchObject({ counts: { pages: 0 }, coverAttachmentId: null });
  });

  it('counts the pages that arrived, and uses the first photo, by page number, as the cover', async () => {
    const visit = await open();
    const second = await file(visit, { simPageNumber: 2, filename: 'two.jpg' });
    const first = await file(visit, { simPageNumber: 1, filename: 'one.jpg' });
    const unnumbered = await file(visit, { filename: 'loose.jpg' });
    // A page that was registered but whose photo never arrived is not counted.
    await f.post('consultant', `${P()}/attachments`, page(visit, { simPageNumber: 3, filename: 'never-arrived.jpg' }));
    const shown = await row('pm', visit);
    expect(shown.counts.pages).toBe(3);
    expect(shown.coverAttachmentId).toBe(first);
    expect([second, first, unnumbered]).toContain(shown.coverAttachmentId);
  });

  it('shows every party the same, and uses no cover when the only page is a PDF', async () => {
    const visit = await open();
    await file(visit, { simPageNumber: 1, mimeType: 'application/pdf', filename: 'scan.pdf' });
    for (const who of ['consultant', 'contractor', 'client', 'cow']) expect(await row(who, visit), who).toMatchObject({ counts: { pages: 1 }, coverAttachmentId: null });
  });

  it('does not count the ordinary evidence on an inspection as a page of the manual', async () => {
    const visit = await open();
    const evidence = await f.post('contractor', `${P()}/attachments`, { entityType: 'site_visit', entityId: visit, filename: 'delivery.jpg', mimeType: 'image/jpeg', sizeBytes: 2000 });
    const [row0] = await db.select().from(attachments).where(eq(attachments.id, evidence.body.data.attachment.id));
    storage.simulateUpload(row0!.storageKey, 2000);
    await f.post('contractor', `${P()}/attachments/${evidence.body.data.attachment.id}/confirm`);
    expect(await row('pm', visit)).toMatchObject({ counts: { pages: 0 }, coverAttachmentId: null });
  });
});
