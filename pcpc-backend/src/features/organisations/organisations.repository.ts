import { and, asc, eq, isNull } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { organisations } from '../../database/schema/organisations.js';
import type { OrganisationType } from '../../shared/constants/database.js';

export type OrganisationRow = typeof organisations.$inferSelect;

export async function insertOrganisation(values: typeof organisations.$inferInsert, executor: DbExecutor = db): Promise<OrganisationRow> {
  const [row] = await executor.insert(organisations).values(values).returning();
  if (!row) throw new Error('Organisation insert returned no row');
  return row;
}

export async function listOrganisations(
  filter: { type?: OrganisationType | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<OrganisationRow[]> {
  return executor
    .select()
    .from(organisations)
    .where(and(isNull(organisations.deletedAt), filter.type ? eq(organisations.type, filter.type) : undefined))
    .orderBy(asc(organisations.name))
    .limit(page.limit)
    .offset(page.offset);
}
