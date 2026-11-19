import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { users } from '../../src/database/schema/users.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let staleId = '';

beforeAll(async () => {
  f = await buildFixture();
  const org = ((await f.get('ict', '/organisations')).body.data as { id: string }[])[0]!;
  const stale = await f.post('ict', '/users', { organisationId: org.id, email: 'stale@invite.test', fullName: 'Stale Invitee' });
  staleId = stale.body.data.user.id as string;
  await db.update(users).set({ createdAt: new Date(Date.now() - 10 * 86_400_000) }).where(eq(users.id, staleId));
  const locked = await f.post('ict', '/users', { organisationId: org.id, email: 'locked@acct.test', fullName: 'Locked Person' });
  await db.update(users).set({ lockedUntil: new Date(Date.now() + 3_600_000) }).where(eq(users.id, locked.body.data.user.id as string));
});

describe('the administrator overview', () => {
  it('is for ICT administrators only', async () => {
    expect((await f.get('ict', '/admin/overview')).status).toBe(200);
    for (const who of ['consultant', 'pm', 'mce', 'contractor', 'client']) expect((await f.get(who, '/admin/overview')).status, who).toBe(403);
  });

  it('counts people, projects and organisations, and says what needs attention', async () => {
    const data = (await f.get('ict', '/admin/overview')).body.data;
    expect(data.people.active).toBeGreaterThan(0);
    expect(data.people.invited).toBeGreaterThanOrEqual(1);
    expect(data.people.locked).toBeGreaterThanOrEqual(1);
    expect(data.projects.byStatus.active).toBeGreaterThanOrEqual(1);
    expect(data.projects.activeByPhase.in_progress).toBeGreaterThanOrEqual(1);
    expect(Object.keys(data.organisations).length).toBeGreaterThan(0);
    expect(data.email).toMatchObject({ enabled: false });
    expect(data.attention.staleInvites.map((u: { id: string }) => u.id)).toContain(staleId);
    expect(data.attention.lockedAccounts.map((u: { fullName: string }) => u.fullName)).toContain('Locked Person');
    expect(Array.isArray(data.attention.projectsWithoutManager)).toBe(true);
    expect(data.activity.length).toBeGreaterThan(0);
    expect(JSON.stringify(data)).not.toMatch(/passwordHash|password_hash|tokenHash/);
  });

  it('does not flag a project that has a manager', async () => {
    const created = await f.post('ict', '/projects', { reference: 'PRJ-NOPM', name: 'No Manager Yet', lifecyclePhase: 'design_stage' });
    expect(created.status).toBe(201);
    const withoutPm = (await f.get('ict', '/admin/overview')).body.data.attention.projectsWithoutManager as { reference: string }[];
    // A manager is chosen when it is created, so it is not flagged until that changes.
    expect(withoutPm.map((p) => p.reference)).not.toContain('PRJ-NOPM');
  });
});

describe('the audit explorer', () => {
  it('is for those who hold audit:view: ICT administrators and the main consultant', async () => {
    for (const who of ['ict', 'mce']) expect((await f.get(who, '/audit-logs')).status, who).toBe(200);
    for (const who of ['consultant', 'pm', 'contractor', 'client']) expect((await f.get(who, '/audit-logs')).status, who).toBe(403);
  });

  it('lists newest first with who did it, the project, and a total for paging', async () => {
    const page = await f.get('ict', '/audit-logs?limit=2');
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta.total).toBeGreaterThan(2);
    const [a, b] = page.body.data as { occurredAt: string; actorName: string | null }[];
    expect(new Date(a!.occurredAt).getTime()).toBeGreaterThanOrEqual(new Date(b!.occurredAt).getTime());
    const next = await f.get('ict', '/audit-logs?limit=2&offset=2');
    expect(next.body.data[0].id).not.toBe(page.body.data[0].id);
  });

  it('narrows by action, record kind, person, project, words and dates', async () => {
    const created = await f.get('ict', '/audit-logs?action=user.created');
    expect(created.body.data.length).toBeGreaterThan(0);
    expect(created.body.data.every((e: { action: string }) => e.action === 'user.created')).toBe(true);

    const byKind = await f.get('ict', '/audit-logs?entityType=user');
    expect(byKind.body.data.every((e: { entityType: string }) => e.entityType === 'user')).toBe(true);

    const byActor = await f.get('ict', `/audit-logs?actorUserId=${f.ids['ict']}`);
    expect(byActor.body.data.every((e: { actorUserId: string }) => e.actorUserId === f.ids['ict'])).toBe(true);

    const byProject = await f.get('ict', `/audit-logs?projectId=${f.projectId}`);
    expect(byProject.body.data.every((e: { projectId: string }) => e.projectId === f.projectId)).toBe(true);

    const words = await f.get('ict', '/audit-logs?q=user.created');
    expect(words.body.meta.total).toBeGreaterThan(0);
    expect((await f.get('ict', '/audit-logs?q=zzz-no-such-thing')).body.meta.total).toBe(0);

    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect((await f.get('ict', `/audit-logs?from=${encodeURIComponent(future)}`)).body.meta.total).toBe(0);
    expect((await f.get('ict', `/audit-logs?to=${encodeURIComponent(future)}`)).body.meta.total).toBeGreaterThan(0);
  });

  it('refuses bad filters, and treats % and _ in a search as plain characters', async () => {
    expect((await f.get('ict', '/audit-logs?actorUserId=nope')).status).toBe(400);
    expect((await f.get('ict', '/audit-logs?from=yesterday')).status).toBe(400);
    expect((await f.get('ict', '/audit-logs?limit=500')).status).toBe(400);
    expect((await f.get('ict', '/audit-logs?q=%25')).body.meta.total).toBe(0);
  });

  it('offers the actions and kinds of record that exist, for the filter lists', async () => {
    const facets = (await f.get('ict', '/audit-logs/facets')).body.data;
    expect(facets.actions).toContain('user.created');
    expect(facets.entityTypes).toContain('user');
    expect((await f.get('consultant', '/audit-logs/facets')).status).toBe(403);
  });
});
