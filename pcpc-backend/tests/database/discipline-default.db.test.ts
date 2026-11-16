import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { disciplines } from '../../src/database/schema/disciplines.js';
import { projectMembers } from '../../src/database/schema/projects.js';
import { users } from '../../src/database/schema/users.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let architecture = '';
let services = '';

beforeAll(async () => {
  f = await buildFixture();
  const [arch] = await db.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, 'architecture'));
  const [serv] = await db.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, 'services_engineering'));
  architecture = arch!.id;
  services = serv!.id;
});

type Me = { user: { primaryDisciplineId: string | null }; access: { memberships: { projectId: string; role: string; disciplineId: string | null }[] } };
const me = async (who: string) => (await f.get(who, '/auth/me')).body.data as Me;

describe("a person's discipline in their session", () => {
  it('is null until one is set, for the person and for each project role', async () => {
    const data = await me('consultant');
    expect(data.user.primaryDisciplineId).toBeNull();
    expect(data.access.memberships.every((m) => m.disciplineId === null)).toBe(true);
  });

  it("carries the person's own discipline", async () => {
    await db.update(users).set({ primaryDisciplineId: architecture }).where(eq(users.id, f.ids['consultant']!));
    expect((await me('consultant')).user.primaryDisciplineId).toBe(architecture);
  });

  it('carries the discipline set on a project role, and a project manager can have one too', async () => {
    await db.update(projectMembers).set({ disciplineId: services }).where(eq(projectMembers.userId, f.ids['pm']!));
    const membership = (await me('pm')).access.memberships.find((m) => m.projectId === f.projectId && m.role === 'project_manager');
    expect(membership?.disciplineId).toBe(services);
  });

  it("is only the person's own: nobody sees another person's through their session", async () => {
    expect((await me('cow')).user.primaryDisciplineId).toBeNull();
  });
});
