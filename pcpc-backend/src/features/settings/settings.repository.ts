import { eq } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { systemSettings } from '../../database/schema/settings.js';

export type SettingRow = typeof systemSettings.$inferSelect;

export async function findSetting(key: string, executor: DbExecutor = db): Promise<SettingRow | null> {
  const [row] = await executor.select().from(systemSettings).where(eq(systemSettings.key, key)).limit(1);
  return row ?? null;
}

export async function upsertSetting(key: string, value: unknown, updatedBy: string, executor: DbExecutor = db): Promise<SettingRow> {
  const [row] = await executor
    .insert(systemSettings)
    .values({ key, value, updatedBy, updatedAt: new Date() })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedBy, updatedAt: new Date() } })
    .returning();
  if (!row) throw new Error('Setting upsert returned no row');
  return row;
}

