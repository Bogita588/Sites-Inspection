import { and, asc, eq, getTableColumns, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { organisationLogos, organisations } from '../../database/schema/organisations.js';
import { projectOrganisations } from '../../database/schema/projects.js';
import { users } from '../../database/schema/users.js';
import type { OrganisationType } from '../../shared/constants/database.js';

export type OrganisationRow = typeof organisations.$inferSelect;

export async function insertOrganisation(values: typeof organisations.$inferInsert, executor: DbExecutor = db): Promise<OrganisationRow> {
  const [row] = await executor.insert(organisations).values(values).returning();
  if (!row) throw new Error('Organisation insert returned no row');
  return row;
}

/** With the number of people (active or invited) and of projects each organisation has. Inactive ones only when asked for. */
export async function listOrganisations(
  filter: { type?: OrganisationType | undefined; includeInactive?: boolean | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
) {
  return executor
    .select({
      ...getTableColumns(organisations),
      hasLogo: sql<boolean>`exists (select 1 from organisation_logos l where l.organisation_id = organisations.id)`,
      peopleCount: sql<number>`(select count(*)::int from ${users} u where u.organisation_id = organisations.id and u.deleted_at is null and u.status in ('active', 'invited'))`,
      projectCount: sql<number>`(select count(distinct po.project_id)::int from ${projectOrganisations} po where po.organisation_id = organisations.id and po.deleted_at is null)`,
    })
    .from(organisations)
    .where(and(isNull(organisations.deletedAt), filter.includeInactive ? undefined : eq(organisations.isActive, true), filter.type ? eq(organisations.type, filter.type) : undefined))
    .orderBy(asc(organisations.name))
    .limit(page.limit)
    .offset(page.offset);
}

export async function findOrganisation(id: string, executor: DbExecutor = db): Promise<OrganisationRow | null> {
  const [row] = await executor.select().from(organisations).where(and(eq(organisations.id, id), isNull(organisations.deletedAt))).limit(1);
  return row ?? null;
}

export async function updateOrganisation(
  id: string,
  patch: Partial<Pick<OrganisationRow, 'name' | 'registrationNumber' | 'contactEmail' | 'contactPhone' | 'isActive'>>,
  executor: DbExecutor = db,
): Promise<OrganisationRow> {
  const [row] = await executor.update(organisations).set({ ...patch, updatedAt: new Date() }).where(eq(organisations.id, id)).returning();
  if (!row) throw new Error('Organisation update returned no row');
  return row;
}

/** People of this organisation who can still sign in or are waiting to: the ones that stop it being switched off. */
export async function countCurrentPeople(organisationId: string, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.organisationId, organisationId), isNull(users.deletedAt), sql`${users.status} in ('active', 'invited')`));
  return row?.n ?? 0;
}

export async function findLogo(organisationId: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ contentType: organisationLogos.contentType, data: organisationLogos.data }).from(organisationLogos).where(eq(organisationLogos.organisationId, organisationId)).limit(1);
  return row ?? null;
}

export async function saveLogo(organisationId: string, contentType: string, data: Buffer, executor: DbExecutor = db): Promise<void> {
  const now = new Date();
  await executor
    .insert(organisationLogos)
    .values({ organisationId, contentType, data, updatedAt: now })
    .onConflictDoUpdate({ target: organisationLogos.organisationId, set: { contentType, data, updatedAt: now } });
}

export async function removeLogo(organisationId: string, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor.delete(organisationLogos).where(eq(organisationLogos.organisationId, organisationId)).returning({ id: organisationLogos.organisationId });
  return rows.length > 0;
}
