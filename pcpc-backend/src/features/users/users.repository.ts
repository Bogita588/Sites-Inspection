import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { organisations } from '../../database/schema/organisations.js';
import { users } from '../../database/schema/users.js';

// password_hash is never selected here. Only a yes/no flag.
const columns = {
  id: users.id,
  organisationId: users.organisationId,
  organisationName: organisations.name,
  email: users.email,
  fullName: users.fullName,
  phone: users.phone,
  status: users.status,
  hasPassword: sql<boolean>`${users.passwordHash} IS NOT NULL`,
  lastLoginAt: users.lastLoginAt,
  lockedUntil: users.lockedUntil,
  createdAt: users.createdAt,
};

export async function insertUser(
  values: { organisationId: string; email: string; fullName: string; phone: string | null; primaryDisciplineId: string | null },
  executor: DbExecutor = db,
): Promise<string> {
  const [row] = await executor.insert(users).values({ ...values, status: 'invited' }).returning({ id: users.id });
  if (!row) throw new Error('User insert returned no row');
  return row.id;
}

export async function findUser(id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select(columns)
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listUsers(
  filter: { organisationId?: string | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
) {
  return executor
    .select(columns)
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(and(isNull(users.deletedAt), filter.organisationId ? eq(users.organisationId, filter.organisationId) : undefined))
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(page.limit)
    .offset(page.offset);
}

export async function setStatus(id: string, status: 'active' | 'disabled', executor: DbExecutor = db): Promise<void> {
  await executor
    .update(users)
    .set({ status, updatedAt: new Date(), version: sql`${users.version} + 1` })
    .where(eq(users.id, id));
}

export async function organisationExists(id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: organisations.id })
    .from(organisations)
    .where(and(eq(organisations.id, id), isNull(organisations.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export async function findDisciplineByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}
