import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../../src/database/index.js';
import { withTransaction } from '../../src/database/transaction.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { roles, userSystemRoles } from '../../src/database/schema/access-control.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { projectMembers, projectOrganisations, projects } from '../../src/database/schema/projects.js';
import { users } from '../../src/database/schema/users.js';
import { can } from '../../src/features/authorization/index.js';
import { resetDatabase } from '../setup/db.js';

async function roleId(key: string): Promise<string> {
  const [row] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, key));
  return row!.id;
}

async function addUser(organisationId: string, email: string): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({ organisationId, email, fullName: email, status: 'active' })
    .returning({ id: users.id });
  return row!.id;
}

let projectA = '';
let projectB = '';
let consultantId = '';
let contractorId = '';
let ictId = '';

beforeAll(async () => {
  await withTransaction((tx) => seedReferenceData(tx));
});

beforeEach(async () => {
  await resetDatabase();
  const [pleng] = await db.insert(organisations).values({ name: 'PLENG', type: 'pleng' }).returning();
  const [builder] = await db.insert(organisations).values({ name: 'BuildCo', type: 'contractor' }).returning();

  const [a] = await db
    .insert(projects)
    .values({ reference: 'PRJ-T-001', name: 'Project A', slug: 'project-a', lifecyclePhase: 'implementation', status: 'active' })
    .returning();
  const [b] = await db
    .insert(projects)
    .values({ reference: 'PRJ-T-002', name: 'Project B', slug: 'project-b', lifecyclePhase: 'implementation', status: 'active' })
    .returning();
  projectA = a!.id;
  projectB = b!.id;

  const [consultantOrg] = await db
    .insert(projectOrganisations)
    .values({ projectId: projectA, organisationId: pleng!.id, projectRole: 'consultant' })
    .returning();
  const [contractorOrg] = await db
    .insert(projectOrganisations)
    .values({ projectId: projectA, organisationId: builder!.id, projectRole: 'contractor' })
    .returning();

  consultantId = await addUser(pleng!.id, 'consultant@pleng.test');
  contractorId = await addUser(builder!.id, 'site@buildco.test');
  ictId = await addUser(pleng!.id, 'ict@pleng.test');

  await db.insert(projectMembers).values({
    projectId: projectA,
    userId: consultantId,
    roleId: await roleId('consultant'),
    projectOrganisationId: consultantOrg!.id,
  });
  await db.insert(projectMembers).values({
    projectId: projectA,
    userId: contractorId,
    roleId: await roleId('contractor_representative'),
    projectOrganisationId: contractorOrg!.id,
  });
  await db.insert(userSystemRoles).values({ userId: ictId, roleId: await roleId('ict_admin') });
});

describe('can() against real data', () => {
  it('scopes a consultant to the project they belong to', async () => {
    expect(await can(consultantId, 'instruction:issue', { projectId: projectA })).toBe(true);
    expect(await can(consultantId, 'instruction:issue', { projectId: projectB })).toBe(false);
  });

  it('lets a contractor respond but never issue or verify', async () => {
    expect(await can(contractorId, 'instruction:respond', { projectId: projectA, visibility: 'contractor' })).toBe(true);
    expect(await can(contractorId, 'instruction:issue', { projectId: projectA })).toBe(false);
    expect(await can(contractorId, 'instruction:verify', { projectId: projectA })).toBe(false);
  });

  it('hides internal records from the contractor', async () => {
    expect(await can(contractorId, 'instruction:view', { projectId: projectA, visibility: 'internal' })).toBe(false);
    expect(await can(consultantId, 'instruction:view', { projectId: projectA, visibility: 'internal' })).toBe(true);
  });

  it('gives ICT admin user management but no engineering authority', async () => {
    expect(await can(ictId, 'user:manage')).toBe(true);
    expect(await can(ictId, 'instruction:issue', { projectId: projectA })).toBe(false);
    expect(await can(ictId, 'instruction:verify', { projectId: projectA })).toBe(false);
  });

  it('ignores memberships that have ended', async () => {
    await db.update(projectMembers).set({ status: 'ended', endedAt: new Date() }).where(eq(projectMembers.userId, consultantId));
    expect(await can(consultantId, 'instruction:issue', { projectId: projectA })).toBe(false);
  });
});
