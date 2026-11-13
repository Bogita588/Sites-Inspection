import { asc, eq } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { disciplines } from '../../database/schema/disciplines.js';

export type DisciplineRow = typeof disciplines.$inferSelect;

const columns = { id: disciplines.id, key: disciplines.key, name: disciplines.name, shortCode: disciplines.shortCode, mayBePm: disciplines.mayBePm };

/** The disciplines that are offered: what forms and filters show. */
export async function listActiveDisciplines(executor: DbExecutor = db) {
  return executor.select(columns).from(disciplines).where(eq(disciplines.isActive, true)).orderBy(asc(disciplines.name));
}

/** Every discipline, including those no longer offered: for the administrator. */
export async function listAllDisciplines(executor: DbExecutor = db) {
  return executor.select({ ...columns, isActive: disciplines.isActive }).from(disciplines).orderBy(asc(disciplines.name));
}

export async function findDiscipline(id: string, executor: DbExecutor = db): Promise<DisciplineRow | null> {
  const [row] = await executor.select().from(disciplines).where(eq(disciplines.id, id)).limit(1);
  return row ?? null;
}

export async function findDisciplineByKey(key: string, executor: DbExecutor = db): Promise<DisciplineRow | null> {
  const [row] = await executor.select().from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}

export async function insertDiscipline(values: typeof disciplines.$inferInsert, executor: DbExecutor = db): Promise<DisciplineRow> {
  const [row] = await executor.insert(disciplines).values(values).returning();
  return row!;
}

export async function updateDiscipline(id: string, changes: Partial<typeof disciplines.$inferInsert>, executor: DbExecutor = db): Promise<DisciplineRow | null> {
  const [row] = await executor.update(disciplines).set({ ...changes, updatedAt: new Date() }).where(eq(disciplines.id, id)).returning();
  return row ?? null;
}
