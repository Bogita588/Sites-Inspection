import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
beforeAll(async () => {
  f = await buildFixture();
});

describe('a person\'s title', () => {
  it('is set by an administrator only, shown on the user and the project team, and audited', async () => {
    const id = f.ids['mce']!;
    expect((await f.patch('consultant', `/users/${id}`, { jobTitle: 'Director' })).status).toBe(403);

    const set = await f.patch('ict', `/users/${id}`, { jobTitle: '  Principal Engineer  ' });
    expect(set.status).toBe(200);
    expect(set.body.data.jobTitle).toBe('Principal Engineer');
    expect((await f.get('ict', '/users')).body.data.find((u: { id: string }) => u.id === id).jobTitle).toBe('Principal Engineer');

    const team = (await f.get('ict', `/projects/${f.projectId}/members`)).body.data as { userId: string; jobTitle: string | null }[];
    const onTeam = team.find((m) => m.userId === f.ids['consultant']!);
    expect(onTeam).toBeDefined();
    expect(onTeam).toHaveProperty('jobTitle');

    const entries = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, 'user.updated')));
    expect(entries.some((e) => JSON.stringify(e.newValue).includes('Principal Engineer'))).toBe(true);
  });

  it('shows on the team list for someone on the project, and clears back to nothing', async () => {
    const id = f.ids['consultant']!;
    await f.patch('ict', `/users/${id}`, { jobTitle: 'Senior Architect' });
    const team = (await f.get('ict', `/projects/${f.projectId}/members`)).body.data as { userId: string; jobTitle: string | null }[];
    expect(team.find((m) => m.userId === id)?.jobTitle).toBe('Senior Architect');

    expect((await f.patch('ict', `/users/${id}`, { jobTitle: '' })).body.data.jobTitle).toBeNull();
    expect((await f.patch('ict', `/users/${id}`, { jobTitle: null })).status).toBe(200);
  });

  it('is limited to 80 characters and can be given when inviting', async () => {
    const id = f.ids['consultant']!;
    expect((await f.patch('ict', `/users/${id}`, { jobTitle: 'x'.repeat(81) })).status).toBe(400);
    const org = (await f.get('ict', `/users/${id}`)).body.data.organisationId as string;
    const invited = await f.post('ict', '/users', { organisationId: org, email: 'titled@plenglocal.test', fullName: 'Titled Person', jobTitle: 'Associate Director' });
    expect(invited.status).toBe(201);
    expect(invited.body.data.user.jobTitle).toBe('Associate Director');
  });

  it('gives no permission: a titled person without the role still cannot see another project', async () => {
    const id = f.ids['contractor']!;
    await f.patch('ict', `/users/${id}`, { jobTitle: 'Main Consultant' });
    expect((await f.get('contractor', '/users')).status).toBe(403);
    const roles = (await f.get('ict', `/users/${id}`)).body.data.systemRoles as string[];
    expect(roles).not.toContain('main_consultant');
  });
});
