import { asc, eq } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { disciplines } from '../../database/schema/disciplines.js';

export async function listActiveDisciplines(executor: DbExecutor = db) {
  return executor
    .select({ id: disciplines.id, key: disciplines.key, name: disciplines.name })
    .from(disciplines)
    .where(eq(disciplines.isActive, true))
    .orderBy(asc(disciplines.name));
}
