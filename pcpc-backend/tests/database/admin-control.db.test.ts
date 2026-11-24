import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { notificationDeliveries, notifications } from '../../src/database/schema/notifications.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let orgId = '';
const failedId: string[] = [];

beforeAll(async () => {
  f = await buildFixture();
  const created = await f.post('ict', '/organisations', { name: 'Switchable Ltd', type: 'contractor', contactEmail: 'old@switch.test' });
  orgId = created.body.data.id as string;

  const [note] = await db
    .insert(notifications)
    .values({ userId: f.ids['pm']!, projectId: f.projectId, category: 'instruction', event: 'instruction.issued', entityType: 'instruction', entityId: f.projectId, title: 'Test notice' })
    .returning({ id: notifications.id });
  const [note2] = await db
    .insert(notifications)
    .values({ userId: f.ids['pm']!, projectId: f.projectId, category: 'instruction', event: 'instruction.issued', entityType: 'instruction', entityId: f.projectId, title: 'Sent notice' })
    .returning({ id: notifications.id });
  const [bad] = await db.insert(notificationDeliveries).values({ notificationId: note!.id, userId: f.ids['pm']!, status: 'failed', attempts: 6, lastError: 'Mailbox full' }).returning({ id: notificationDeliveries.id });
  await db.insert(notificationDeliveries).values({ notificationId: note2!.id, userId: f.ids['pm']!, status: 'sent', attempts: 1 });
  failedId.push(bad!.id);
});

describe('editing an organisation', () => {
  it('is for administrators, and changes only what was sent, with an audit entry', async () => {
    expect((await f.patch('consultant', `/organisations/${orgId}`, { name: 'Nope' })).status).toBe(403);
    expect((await f.patch('ict', `/organisations/${orgId}`, {})).status).toBe(400);
    expect((await f.patch('ict', `/organisations/${orgId}`, { type: 'client' })).status).toBe(400);
    expect((await f.patch('ict', '/organisations/00000000-0000-7000-8000-000000000000', { name: 'Ghost Ltd' })).status).toBe(404);

    const edited = await f.patch('ict', `/organisations/${orgId}`, { name: 'Switchable Builders Ltd', contactPhone: '+254711000000', contactEmail: null });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ name: 'Switchable Builders Ltd', contactPhone: '+254711000000', contactEmail: null, type: 'contractor' });
    expect(edited.body.data).not.toHaveProperty('deletedAt');
    const entries = await db.select().from(auditLogs).where(eq(auditLogs.entityId, orgId));
    expect(entries.map((e) => e.action)).toContain('organisation.updated');
  });

  it('lets the Project Lead correct names and contacts, but not switch an organisation off', async () => {
    expect((await f.patch('pm', `/organisations/${orgId}`, { name: 'Nope' })).status).toBe(403);
    const edited = await f.patch('mce', `/organisations/${orgId}`, { contactPhone: '+254722000000' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.contactPhone).toBe('+254722000000');
    expect((await f.patch('mce', `/organisations/${orgId}`, { isActive: false })).status).toBe(403);
    expect((await f.get('ict', '/organisations?all=true')).body.data.find((o: { id: string }) => o.id === orgId).isActive).toBe(true);
  });

  it('keeps names unique', async () => {
    const other = await f.post('ict', '/organisations', { name: 'Another Company', type: 'client' });
    expect(other.status).toBe(201);
    expect((await f.patch('ict', `/organisations/${orgId}`, { name: 'another company' })).status).toBe(409);
  });
});

describe('switching an organisation off and on', () => {
  it('refuses while people can still sign in or are invited, and says how many', async () => {
    const invited = await f.post('ict', '/users', { organisationId: orgId, email: 'inside@switch.test', fullName: 'Inside Person' });
    expect(invited.status).toBe(201);
    const refused = await f.patch('ict', `/organisations/${orgId}`, { isActive: false });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/1 person/);
  });

  it('works once nobody is left, hides it from lists and from new people and projects, and can be undone', async () => {
    const lone = await f.post('ict', '/organisations', { name: 'Lone Company', type: 'other' });
    const id = lone.body.data.id as string;
    const off = await f.patch('ict', `/organisations/${id}`, { isActive: false });
    expect(off.status).toBe(200);
    expect(off.body.data.isActive).toBe(false);

    const plain = (await f.get('ict', '/organisations')).body.data as { id: string }[];
    expect(plain.map((o) => o.id)).not.toContain(id);
    const all = (await f.get('ict', '/organisations?all=true')).body.data as { id: string; isActive: boolean; peopleCount: number; projectCount: number }[];
    expect(all.find((o) => o.id === id)).toMatchObject({ isActive: false, peopleCount: 0, projectCount: 0 });

    expect((await f.post('ict', '/users', { organisationId: id, email: 'x@lone.test', fullName: 'Late Joiner' })).status).toBe(400);
    expect((await f.post('ict', `/projects/${f.projectId}/organisations`, { organisationId: id, projectRole: 'contractor' })).status).toBe(404);

    const on = await f.patch('ict', `/organisations/${id}`, { isActive: true });
    expect(on.body.data.isActive).toBe(true);
    expect(((await f.get('ict', '/organisations')).body.data as { id: string }[]).map((o) => o.id)).toContain(id);
    const actions = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, id))).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['organisation.deactivated', 'organisation.reactivated']));
  });

  it('counts people and projects on each organisation', async () => {
    const all = (await f.get('ict', '/organisations?all=true')).body.data as { name: string; peopleCount: number; projectCount: number }[];
    expect(all.find((o) => o.name === 'Switchable Builders Ltd')!.peopleCount).toBe(1);
    expect(all.some((o) => o.projectCount > 0)).toBe(true);
  });
});

describe('all projects', () => {
  it('is for administrators, and shows manager, team and instruction counts', async () => {
    expect((await f.get('consultant', '/admin/projects')).status).toBe(403);
    const rows = (await f.get('ict', '/admin/projects')).body.data as Record<string, unknown>[];
    const mine = rows.find((r) => r['id'] === f.projectId)!;
    expect(mine).toMatchObject({ status: 'active', needsManager: false });
    expect(mine['managerName']).toBeTruthy();
    expect(mine['teamSize']).toBeGreaterThan(0);
    expect(typeof mine['openInstructions']).toBe('number');
    expect(typeof mine['lateInstructions']).toBe('number');
  });
});

describe('the email log', () => {
  it('lists emails with who they are for, filters by status, and counts each kind', async () => {
    expect((await f.get('pm', '/admin/emails')).status).toBe(403);
    const all = await f.get('ict', '/admin/emails');
    expect(all.status).toBe(200);
    expect(all.body.meta.byStatus).toMatchObject({ failed: 1, sent: 1 });
    const failed = await f.get('ict', '/admin/emails?status=failed');
    expect(failed.body.data).toHaveLength(1);
    expect(failed.body.data[0]).toMatchObject({ status: 'failed', lastError: 'Mailbox full', title: 'Test notice' });
    expect(failed.body.data[0].recipientEmail).toBeTruthy();
    expect((await f.get('ict', '/admin/emails?status=nonsense')).status).toBe(400);
  });

  it('puts a failed email back in the queue, once, and records who asked', async () => {
    const id = failedId[0]!;
    expect((await f.post('pm', `/admin/emails/${id}/retry`)).status).toBe(403);
    expect((await f.post('ict', `/admin/emails/${id}/retry`)).status).toBe(200);
    const [row] = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.id, id));
    expect(row).toMatchObject({ status: 'pending', attempts: 0, lastError: null });
    expect((await f.post('ict', `/admin/emails/${id}/retry`)).status).toBe(409);
    expect((await f.post('ict', '/admin/emails/00000000-0000-7000-8000-000000000000/retry')).status).toBe(404);
    const actions = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, id))).map((e) => e.action);
    expect(actions).toContain('email.retry_requested');
  });
});
