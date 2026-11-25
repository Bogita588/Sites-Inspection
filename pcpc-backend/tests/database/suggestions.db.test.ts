import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createFakeStorage } from '../setup/fake-storage.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';

vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { notifications } from '../../src/database/schema/notifications.js';
import { and, eq } from 'drizzle-orm';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  overrideStorage(createFakeStorage());
  fx = await buildFixture();
});

const base = () => `/projects/${fx.projectId}/suggestions`;
const write = async (who = 'client', body: object = { description: 'Move the entrance ramp to the east side' }) => fx.post(who, base(), body);
const photo = (who: string, suggestionId: string) =>
  fx.post(who, `/projects/${fx.projectId}/attachments`, { entityType: 'suggestion', entityId: suggestionId, filename: 'idea.jpg', mimeType: 'image/jpeg', sizeBytes: 2000 });

describe('suggestions: writing', () => {
  it('lets the client write one at any time, with no inspection open, and numbers it SUG-0001', async () => {
    const response = await write('client', { description: 'Move the entrance ramp to the east side', locationText: 'Main entrance' });
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({ reference: 'SUG-0001', status: 'submitted', visibility: 'all_parties', siteVisitId: null, onBehalfOfName: null });
  });

  it('lets PLENG staff write one for the client, and insists on whose it is', async () => {
    expect((await write('consultant')).status).toBe(400);
    const response = await write('consultant', { description: 'Use lighter roof sheets', onBehalfOfName: 'Mr Otieno, client' });
    expect(response.status).toBe(201);
    expect(response.body.data.onBehalfOfName).toBe('Mr Otieno, client');
  });

  it('does not let the client write on someone else’s behalf, and keeps the contractor out', async () => {
    expect((await write('client', { description: 'Something sensible', onBehalfOfName: 'Someone' })).status).toBe(400);
    expect((await write('contractor')).status).toBe(403);
    // The Project Lead may write suggestions on any project (it is only the client's own words that need a name).
    expect((await write('mce')).status).not.toBe(403);
  });

  it('refuses a visit from another project', async () => {
    expect((await write('client', { description: 'Idea about a visit', siteVisitId: '0197a0a0-0000-7000-8000-000000000000' })).status).toBe(400);
  });
});

describe('suggestions: who sees them', () => {
  it('shows every suggestion to everyone on the project and the main consultant', async () => {
    for (const who of ['client', 'contractor', 'cow', 'pm', 'consultant', 'mce']) {
      const response = await fx.get(who, base());
      expect(response.status, who).toBe(200);
      expect(response.body.data.length, who).toBeGreaterThanOrEqual(2);
    }
    expect((await fx.get('ict', base())).status).toBe(403);
  });

  it('opens one by id and filters by status', async () => {
    const list = (await fx.get('contractor', base())).body.data as { id: string }[];
    expect((await fx.get('contractor', `${base()}/${list[0]!.id}`)).status).toBe(200);
    expect((await fx.get('pm', `${base()}?status=declined`)).body.data).toHaveLength(0);
  });
});

describe('suggestions: the decision', () => {
  it('belongs to the project manager alone', async () => {
    const id = (await write()).body.data.id as string;
    for (const who of ['client', 'consultant', 'cow', 'contractor', 'mce']) {
      expect((await fx.post(who, `${base()}/${id}/decision`, { decision: 'accepted' })).status, who).toBe(403);
    }
  });

  it('accepts or closes with no instruction, once each, and closing needs a reason', async () => {
    const accepted = (await write()).body.data.id as string;
    const done = await fx.post('pm', `${base()}/${accepted}/decision`, { decision: 'accepted', reason: 'Good idea, will raise it with the contractor' });
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ status: 'accepted', decisionReason: 'Good idea, will raise it with the contractor', decidedBy: fx.ids['pm'] });
    expect(done.body.data.decidedAt).toBeTruthy();

    // There are two answers now. The old "noted" is no longer given.
    const noted = (await write()).body.data.id as string;
    expect((await fx.post('pm', `${base()}/${noted}/decision`, { decision: 'noted' })).status).toBe(400);

    const declined = (await write()).body.data.id as string;
    expect((await fx.post('pm', `${base()}/${declined}/decision`, { decision: 'declined' })).status).toBe(400);
    const refused = await fx.post('pm', `${base()}/${declined}/decision`, { decision: 'declined', reason: 'Outside the approved design' });
    expect(refused.body.data).toMatchObject({ status: 'declined', decisionReason: 'Outside the approved design' });

    // Decided once: a second decision is refused.
    expect((await fx.post('pm', `${base()}/${accepted}/decision`, { decision: 'declined', reason: 'Changed my mind' })).status).toBe(409);
  });

  it('creates nothing else: an accepted suggestion makes no instruction', async () => {
    const before = (await fx.get('pm', `/projects/${fx.projectId}/instructions`)).body.data.length;
    const id = (await write()).body.data.id as string;
    await fx.post('pm', `${base()}/${id}/decision`, { decision: 'accepted' });
    expect((await fx.get('pm', `/projects/${fx.projectId}/instructions`)).body.data.length).toBe(before);
  });
});

describe('suggestions: history and notifications', () => {
  it('records who wrote and who decided', async () => {
    const id = (await write()).body.data.id as string;
    await fx.post('pm', `${base()}/${id}/decision`, { decision: 'declined', reason: 'For the next phase' });
    const rows = await db.select({ action: auditLogs.action, actor: auditLogs.actorUserId, reason: auditLogs.reason }).from(auditLogs).where(eq(auditLogs.entityId, id));
    expect(rows.map((r) => r.action).sort()).toEqual(['suggestion.created', 'suggestion.decided']);
    expect(rows.find((r) => r.action === 'suggestion.decided')).toMatchObject({ actor: fx.ids['pm'], reason: 'For the next phase' });
  });

  it('tells the project manager when one is raised, and the writer when it is decided', async () => {
    const id = (await write()).body.data.id as string;
    const raised = await db.select().from(notifications).where(and(eq(notifications.entityId, id), eq(notifications.event, 'suggestion.raised')));
    expect(raised.map((n) => n.userId)).toEqual([fx.ids['pm']]);
    expect(raised[0]).toMatchObject({ category: 'suggestion', entityType: 'suggestion' });

    await fx.post('pm', `${base()}/${id}/decision`, { decision: 'declined', reason: 'Outside the approved design' });
    const decided = await db.select().from(notifications).where(and(eq(notifications.entityId, id), eq(notifications.event, 'suggestion.declined')));
    expect(decided.map((n) => n.userId)).toEqual([fx.ids['client']]);
    expect(decided[0]!.body).toBe('Outside the approved design');
  });
});

describe('suggestions: photos', () => {
  it('lets the writer attach photos while it waits, and nobody else', async () => {
    const id = (await write()).body.data.id as string;
    expect((await photo('client', id)).status).toBe(201);
    expect((await photo('pm', id)).status).toBe(403);
    expect((await photo('contractor', id)).status).toBeGreaterThanOrEqual(403);
  });

  it('locks the photos once it is decided', async () => {
    const id = (await write()).body.data.id as string;
    await fx.post('pm', `${base()}/${id}/decision`, { decision: 'declined', reason: 'Outside the approved design' });
    expect((await photo('client', id)).status).toBe(409);
  });

  it('gives the client no way to attach to anything but a suggestion', async () => {
    const response = await fx.post('client', `/projects/${fx.projectId}/attachments`, { entityType: 'site_visit', entityId: '0197a0a0-0000-7000-8000-000000000000', filename: 'x.jpg', mimeType: 'image/jpeg', sizeBytes: 100 });
    expect(response.status).toBe(403);
  });
});

describe('suggestions: on an inspection page', () => {
  it('shows on the visit page and in its count, whatever the inspection status', async () => {
    const visit = await fx.post('consultant', `/projects/${fx.projectId}/site-visits`, { visitType: 'routine', purpose: 'Foundations inspection' });
    expect(visit.status).toBe(201);
    const visitId = visit.body.data.id as string;
    const written = await write('client', { description: 'Add a second drain here', siteVisitId: visitId });
    expect(written.status).toBe(201);
    const page = await fx.get('client', `/projects/${fx.projectId}/sim/${visitId}`);
    expect(page.body.data.entries.suggestions.map((s: { id: string }) => s.id)).toEqual([written.body.data.id]);
    const pages = await fx.get('client', `/projects/${fx.projectId}/sim`);
    expect(pages.body.data.find((p: { id: string }) => p.id === visitId).counts.suggestions).toBe(1);
  });
});
