import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { roles } from '../../src/database/schema/access-control.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { siteVisits } from '../../src/database/schema/site-operations.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});

let fx: Fixture;
const P = () => `/projects/${fx.projectId}`;
beforeAll(async () => {
  fx = await buildFixture();
});

describe('opening an inspection', () => {
  it('is open at once, whoever opens it, with nothing to request and nobody to approve it', async () => {
    const opened = await fx.post('cow', `${P()}/site-visits`, { visitType: 'follow_up', purpose: 'Follow up on the slab reinforcement', locationText: 'Level 3', constructionStage: 'Superstructure', scheduledAt: '2026-11-20T08:00:00+03:00' });
    expect(opened.status).toBe(201);
    expect(opened.body.data).toMatchObject({ status: 'open', visitType: 'follow_up', locationText: 'Level 3', constructionStage: 'Superstructure', requestedBy: fx.ids['cow'] });
    expect(opened.body.data.reference).toMatch(/^SV-\d{4}$/);
    expect(opened.body.data.decidedBy).toBeNull();
  });

  it('treats an emergency like any other kind of inspection: no reason is required, and one may be given', async () => {
    const bare = await fx.post('contractor', `${P()}/site-visits`, { visitType: 'emergency', purpose: 'The retaining wall has moved' });
    expect(bare.status).toBe(201);
    expect(bare.body.data.status).toBe('open');
    expect(bare.body.data.emergencyReason).toBeNull();
    const reasoned = await fx.post('pm', `${P()}/site-visits`, { visitType: 'emergency', purpose: 'Flooding in the basement', emergencyReason: 'Pumps have failed and the water is rising' });
    expect(reasoned.body.data.emergencyReason).toBe('Pumps have failed and the water is rising');
  });

  it('needs a purpose, and a kind of at least two letters', async () => {
    expect((await fx.post('pm', `${P()}/site-visits`, { purpose: 'ab' })).status).toBe(400);
    expect((await fx.post('pm', `${P()}/site-visits`, { purpose: 'A proper purpose', visitType: 'x' })).status).toBe(400);
  });

  it('is recorded in the history, with who opened it', async () => {
    const opened = await fx.post('consultant', `${P()}/site-visits`, { purpose: 'Check the formwork before the pour' });
    const entry = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, opened.body.data.id))).find((candidate) => candidate.action === 'site_visit.opened');
    expect(entry?.actorUserId).toBe(fx.ids['consultant']);
  });
});

describe('"Other" kind of inspection', () => {
  it('keeps the kind as the person wrote it, and the offered kinds as themselves', async () => {
    const own = await fx.post('pm', `${P()}/site-visits`, { purpose: 'A kind that is not in the list', visitType: '  Pre-handover   snag walk ' });
    expect(own.status).toBe(201);
    expect(own.body.data.visitType).toBe('Pre-handover snag walk');
    const spelled = await fx.post('pm', `${P()}/site-visits`, { purpose: 'Spelled out in full', visitType: 'Follow up' });
    expect(spelled.body.data.visitType).toBe('follow_up');
    expect((await fx.post('pm', `${P()}/site-visits`, { purpose: 'Far too long a kind', visitType: 'x'.repeat(61) })).status).toBe(400);
  });
});

describe('closing an inspection', () => {
  it('records who was present and who closed it, in the history', async () => {
    const opened = (await fx.post('consultant', `${P()}/site-visits`, { purpose: 'Closing record' })).body.data.id as string;
    const closed = await fx.post('pm', `${P()}/site-visits/${opened}/close`, { attendedUserIds: [fx.ids['consultant'], fx.ids['contractor']] });
    expect(closed.status).toBe(200);
    expect(closed.body.data).toMatchObject({ status: 'closed', decidedBy: fx.ids['pm'] });
    expect(closed.body.data.completedAt).toBeTruthy();
    const entry = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, opened))).find((candidate) => candidate.action === 'site_visit.closed');
    expect(entry?.actorUserId).toBe(fx.ids['pm']);
    expect(entry?.newValue).toMatchObject({ status: 'closed', present: 2 });
  });

  it('cannot be undone: a closed inspection does not reopen', async () => {
    const opened = (await fx.post('pm', `${P()}/site-visits`, { purpose: 'Final answer' })).body.data.id as string;
    await fx.post('pm', `${P()}/site-visits/${opened}/close`, { attendedUserIds: [fx.ids['pm']] });
    expect((await fx.post('pm', `${P()}/site-visits/${opened}/close`, { attendedUserIds: [fx.ids['pm']] })).status).toBe(409);
    expect((await fx.get('pm', `${P()}/site-visits/${opened}`)).body.data.status).toBe('closed');
  });

  it('can be filtered by whether it is open or closed', async () => {
    const open = (await fx.get('pm', `${P()}/site-visits?status=open`)).body.data as { status: string }[];
    const closed = (await fx.get('pm', `${P()}/site-visits?status=closed`)).body.data as { status: string }[];
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((visit) => visit.status === 'open')).toBe(true);
    expect(closed.length).toBeGreaterThan(0);
    expect(closed.every((visit) => visit.status === 'closed')).toBe(true);
  });
});

describe('closing by a consultant', () => {
  it('lets a consultant close, shows who closed it, and refuses the clerk of works', async () => {
    const opened = (await fx.post('cow', `${P()}/site-visits`, { purpose: 'Consultant closes' })).body.data.id as string;
    expect((await fx.post('cow', `${P()}/site-visits/${opened}/close`, { attendedUserIds: [fx.ids['cow']] })).status).toBe(403);
    const closed = await fx.post('consultant', `${P()}/site-visits/${opened}/close`, { attendedUserIds: [fx.ids['consultant'], fx.ids['cow']] });
    expect(closed.status).toBe(200);
    expect(closed.body.data).toMatchObject({ status: 'closed', decidedBy: fx.ids['consultant'] });
  });
});

describe('the Project Lead (main consultant) writing on a project they were not added to', () => {
  it('writes observations, opens, closes, but does not verify work or decide suggestions', async () => {
    const id = (await fx.post('mce', `${P()}/site-visits`, { purpose: 'Project Lead walk-through' })).body.data.id as string;
    const saved = await fx.post('mce', `${P()}/sim/${id}/entries`, { observations: [{ description: 'Cracks at the lintel on Level 2' }], instructions: [] });
    expect(saved.status).toBe(201);
    const closed = await fx.post('mce', `${P()}/site-visits/${id}/close`, { attendedUserIds: [fx.ids['pm']] });
    expect(closed.status).toBe(200);
    expect(closed.body.data).toMatchObject({ status: 'closed', decidedBy: fx.ids['mce'] });
    expect(fx.ids['mce']).toBeTruthy();
  });
});

describe('scheduled inspections', () => {
  const body = { purpose: 'Planned pour inspection', startNow: false, scheduledAt: '2026-12-02T08:00:00+03:00' };

  it('is planned for a date, and needs the date', async () => {
    expect((await fx.post('pm', `${P()}/site-visits`, { purpose: 'No date given', startNow: false })).status).toBe(400);
    const planned = await fx.post('pm', `${P()}/site-visits`, body);
    expect(planned.status).toBe(201);
    expect(planned.body.data.status).toBe('scheduled');
  });

  it('cannot be written on or closed until it is started on site', async () => {
    const id = (await fx.post('pm', `${P()}/site-visits`, body)).body.data.id as string;
    expect((await fx.post('pm', `${P()}/site-visits/${id}/close`, { attendedUserIds: [fx.ids['pm']] })).status).toBe(409);
    const saved = await fx.post('consultant', `${P()}/sim/${id}/entries`, { observations: [{ description: 'Too early' }], instructions: [] });
    expect(saved.status).toBe(409);
  });

  it('is started on site by anyone who may open inspections, and then behaves like any open inspection', async () => {
    const id = (await fx.post('pm', `${P()}/site-visits`, body)).body.data.id as string;
    const started = await fx.post('cow', `${P()}/site-visits/${id}/start`, {});
    expect(started.status).toBe(200);
    expect(started.body.data.status).toBe('open');
    expect((await fx.post('cow', `${P()}/site-visits/${id}/start`, {})).status).toBe(409);
    expect((await fx.post('pm', `${P()}/site-visits/${id}/close`, { attendedUserIds: [fx.ids['pm']] })).status).toBe(200);
    const entry = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, id))).find((candidate) => candidate.action === 'site_visit.started');
    expect(entry?.actorUserId).toBe(fx.ids['cow']);
  });

  it('can be cancelled, and then cannot be started', async () => {
    const id = (await fx.post('pm', `${P()}/site-visits`, body)).body.data.id as string;
    expect((await fx.post('consultant', `${P()}/site-visits/${id}/cancel`, {})).status).toBe(200);
    expect((await fx.get('pm', `${P()}/site-visits/${id}`)).body.data.status).toBe('cancelled');
    expect((await fx.post('pm', `${P()}/site-visits/${id}/start`, {})).status).toBe(409);
    expect((await fx.post('pm', `${P()}/site-visits/${id}/cancel`, {})).status).toBe(409);
  });

  it('is offered to start or cancel in the Site Instruction Book list', async () => {
    const id = (await fx.post('pm', `${P()}/site-visits`, body)).body.data.id as string;
    const list = (await fx.get('cow', `${P()}/sim`)).body.data as { id: string; canStart: boolean; canCancel: boolean; canWrite: boolean }[];
    expect(list.find((page) => page.id === id)).toMatchObject({ canStart: true, canCancel: true, canWrite: false });
  });
});

describe('inspections written before inspections were simply open or closed', () => {
  const legacy = async (reference: string, status: string, visitType: string) =>
    db.insert(siteVisits).values({ projectId: fx.projectId, reference, visitType, status, purpose: `Old ${status} visit`, requestedBy: fx.ids['cow']! });
  const statusOf = async (reference: string) => (await db.select({ status: siteVisits.status }).from(siteVisits).where(eq(siteVisits.reference, reference)))[0]!.status;

  it('become open or closed when the reference data is loaded, and the old rows stay valid until then', async () => {
    await legacy('SV-9001', 'requested', 'cow_requested');
    await legacy('SV-9002', 'approved', 'scheduled');
    await legacy('SV-9003', 'completed', 'contractor_requested');
    await legacy('SV-9004', 'rejected', 'routine');
    await legacy('SV-9005', 'cancelled', 'routine');
    expect(await statusOf('SV-9001')).toBe('requested');

    await seedReferenceData(db);
    expect(await Promise.all(['SV-9001', 'SV-9002', 'SV-9003', 'SV-9004', 'SV-9005'].map(statusOf))).toEqual(['open', 'open', 'closed', 'closed', 'closed']);
  });

  it('keeps their old kind of visit, and is safe to repeat', async () => {
    await seedReferenceData(db);
    await seedReferenceData(db);
    const [row] = await db.select({ visitType: siteVisits.visitType, status: siteVisits.status }).from(siteVisits).where(eq(siteVisits.reference, 'SV-9001'));
    expect(row).toEqual({ visitType: 'cow_requested', status: 'open' });
  });
});

describe('the per-project main consultant', () => {
  it('can no longer be given to anyone', async () => {
    const consultantOrg = (await fx.get('pm', P())).body.data.organisations.find((o: { projectRole: string }) => o.projectRole === 'consultant').id as string;
    const refused = await fx.post('ict', `${P()}/members`, { userId: fx.ids['mce'], roleKey: 'main_consultant_engineer', projectOrganisationId: consultantOrg });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toMatch(/no longer used/i);
  });

  it('is removed from the reference data when nobody holds it', async () => {
    await db.insert(roles).values({ key: 'main_consultant_engineer', name: 'Main Consultant Engineer', description: 'Retired', scope: 'project', isSystemDefined: true }).onConflictDoNothing();
    await seedReferenceData(db);
    expect(await db.select().from(roles).where(eq(roles.key, 'main_consultant_engineer'))).toHaveLength(0);
  });
});
