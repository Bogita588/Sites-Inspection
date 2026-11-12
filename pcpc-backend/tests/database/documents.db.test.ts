import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { documentRevisions } from '../../src/database/schema/documents.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let storage: FakeStorage;
let docId = '';
let rev1 = '';
let rev2 = '';

const docs = () => `/projects/${f.projectId}/documents`;
const files = () => `/projects/${f.projectId}/attachments`;

async function attachFile(who: string, revisionId: string, size = 4096) {
  const registered = await f.post(who, files(), { entityType: 'document_revision', entityId: revisionId, filename: 'drawing.pdf', mimeType: 'application/pdf', sizeBytes: size });
  expect(registered.status, 'register file').toBe(201);
  const id = registered.body.data.attachment.id as string;
  const [row] = await db.select().from(attachments).where(eq(attachments.id, id));
  storage.simulateUpload(row!.storageKey, size);
  expect((await f.post(who, `${files()}/${id}/confirm`)).status, 'confirm file').toBe(200);
  return id;
}
const decide = (who: string, document: string, revision: string, decision: 'approve' | 'reject', comment?: string) =>
  f.post(who, `${docs()}/${document}/revisions/${revision}/decision`, { decision, comment });

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  f = await buildFixture();
  return () => overrideStorage(null);
});

describe('document register', () => {
  it('creates a numbered document whose first revision is under review', async () => {
    const created = await f.post('consultant', docs(), { category: 'structural_drawing', title: 'Ground floor slab layout', revisionLabel: 'P01' });
    expect(created.status).toBe(201);
    expect(created.body.data.reference).toBe('DOC-0001');
    expect(created.body.data.currentRevision).toBeNull();
    expect(created.body.data.revisions).toHaveLength(1);
    expect(created.body.data.revisions[0]).toMatchObject({ revisionNumber: 1, status: 'for_review', revisionLabel: 'P01' });
    docId = created.body.data.id as string;
    rev1 = created.body.data.revisions[0].id as string;
  });

  it('keeps unapproved drawings away from the contractor and client', async () => {
    expect((await f.get('contractor', docs())).body.data).toHaveLength(0);
    expect((await f.get('contractor', `${docs()}/${docId}`)).status).toBe(404);
    expect((await f.get('client', `${docs()}/${docId}`)).status).toBe(404);
    expect((await f.post('contractor', files(), { entityType: 'document_revision', entityId: rev1, filename: 'x.pdf', mimeType: 'application/pdf', sizeBytes: 100 })).status).toBe(404);
  });

  it('will not approve without the file, and only for people who may approve', async () => {
    expect((await decide('consultant', docId, rev1, 'approve')).status).toBe(409);
    await attachFile('consultant', rev1);
    // The clerk of works is client-side: an unapproved drawing is not even visible to them, let alone theirs to approve.
    expect((await decide('cow', docId, rev1, 'approve')).status).toBe(404);
    expect((await decide('contractor', docId, rev1, 'approve')).status).toBe(404);
    const approved = await decide('consultant', docId, rev1, 'approve', 'Issued for construction');
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({ status: 'approved', isCurrent: true, decisionComment: 'Issued for construction' });
    expect((await decide('consultant', docId, rev1, 'approve')).status).toBe(409);
  });

  it('shows the contractor the approved drawing and its file', async () => {
    const list = await f.get('contractor', docs());
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].currentRevision).toMatchObject({ revisionNumber: 1, revisionLabel: 'P01', status: 'approved' });
    const attached = await f.get('contractor', `${files()}?entityType=document_revision&entityId=${rev1}`);
    expect(attached.body.data).toHaveLength(1);
    expect((await f.get('contractor', `${files()}/${attached.body.data[0].id}/download`)).status).toBe(200);
  });

  it('adds a new revision without disturbing the current one, then supersedes it only on approval', async () => {
    const added = await f.post('consultant', `${docs()}/${docId}/revisions`, { revisionLabel: 'P02' });
    expect(added.status).toBe(201);
    expect(added.body.data.revisionNumber).toBe(2);
    rev2 = added.body.data.id as string;

    expect((await f.get('contractor', `${docs()}/${docId}`)).body.data.revisions).toHaveLength(1);
    const asConsultant = await f.get('consultant', `${docs()}/${docId}`);
    expect(asConsultant.body.data.revisions).toHaveLength(2);
    expect(asConsultant.body.data.currentRevision.revisionNumber).toBe(1);

    expect((await decide('consultant', docId, rev2, 'approve')).status).toBe(409);
    await attachFile('consultant', rev2);
    expect((await decide('consultant', docId, rev2, 'approve')).status).toBe(200);

    const afterwards = await f.get('contractor', `${docs()}/${docId}`);
    expect(afterwards.body.data.currentRevision.revisionNumber).toBe(2);
    const byNumber = Object.fromEntries((afterwards.body.data.revisions as { revisionNumber: number; status: string; isCurrent: boolean }[]).map((r) => [r.revisionNumber, r]));
    expect(byNumber[1]).toMatchObject({ status: 'superseded', isCurrent: false });
    expect(byNumber[2]).toMatchObject({ status: 'approved', isCurrent: true });
    // The superseded drawing's file is still there as history.
    expect((await f.get('contractor', `${files()}?entityType=document_revision&entityId=${rev1}`)).body.data).toHaveLength(1);
  });

  it('allows only one current revision, enforced by the database', async () => {
    await expect(
      db.insert(documentRevisions).values({ documentId: docId, projectId: f.projectId, revisionNumber: 99, status: 'approved', isCurrent: true, createdBy: f.ids['consultant']! }),
    ).rejects.toThrow();
  });

  it('lets a contractor submit a document and upload to their own pending revision', async () => {
    const created = await f.post('contractor', docs(), { category: 'contractor_submission', title: 'Shop drawing: stair balustrade' });
    expect(created.status).toBe(201);
    const document = created.body.data.id as string;
    const revision = created.body.data.revisions[0].id as string;
    await attachFile('contractor', revision);

    expect((await f.get('contractor', docs())).body.data).toHaveLength(2);
    expect((await decide('contractor', document, revision, 'approve')).status).toBe(403);
    expect((await decide('consultant', document, revision, 'approve')).status).toBe(200);
    expect((await f.get('client', `${docs()}/${document}`)).status).toBe(404);
  });

  it('records a rejection and keeps it hidden from the contractor', async () => {
    const created = await f.post('consultant', docs(), { category: 'specification', title: 'Concrete specification' });
    const document = created.body.data.id as string;
    const revision = created.body.data.revisions[0].id as string;
    const rejected = await decide('consultant', document, revision, 'reject', 'Missing mix designs');
    expect(rejected.body.data).toMatchObject({ status: 'rejected', isCurrent: false });
    expect((await decide('consultant', document, revision, 'reject')).status).toBe(409);
    expect((await f.get('contractor', `${docs()}/${document}`)).status).toBe(404);
  });

  it('never ends up with two current revisions when approvals race', async () => {
    const created = await f.post('consultant', docs(), { category: 'architectural_drawing', title: 'Ground floor plan' });
    const document = created.body.data.id as string;
    const first = created.body.data.revisions[0].id as string;
    const second = (await f.post('consultant', `${docs()}/${document}/revisions`, {})).body.data.id as string;
    await attachFile('consultant', first);
    await attachFile('consultant', second);

    const results = await Promise.all([decide('consultant', document, first, 'approve'), decide('mce', document, second, 'approve')]);
    expect(results.every((r) => [200, 409].includes(r.status))).toBe(true);
    const current = (await db.select().from(documentRevisions).where(eq(documentRevisions.documentId, document))).filter((r) => r.isCurrent);
    expect(current).toHaveLength(1);
  });

  it('filters by category', async () => {
    const list = await f.get('consultant', `${docs()}?category=structural_drawing`);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].category).toBe('structural_drawing');
  });
});
