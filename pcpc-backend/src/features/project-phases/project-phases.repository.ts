import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { projectPhaseHistory, projects } from '../../database/schema/projects.js';
import { users } from '../../database/schema/users.js';

export async function findProject(id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ id: projects.id, reference: projects.reference, name: projects.name, lifecyclePhase: projects.lifecyclePhase, version: projects.version })
    .from(projects)
    .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}

/**
 * The latest real change: the phase the project is in now, and the day it began. The first line (the phase it was created in) is not a
 * change, so it is left out: a project made in the system today may truly have been in its phase for months.
 */
export async function latestEntry(projectId: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ toPhase: projectPhaseHistory.toPhase, effectiveDate: projectPhaseHistory.effectiveDate })
    .from(projectPhaseHistory)
    .where(and(eq(projectPhaseHistory.projectId, projectId), isNotNull(projectPhaseHistory.fromPhase)))
    .orderBy(desc(projectPhaseHistory.createdAt), desc(projectPhaseHistory.id))
    .limit(1);
  return row ?? null;
}

export async function setPhase(id: string, expectedVersion: number, phase: string, executor: DbExecutor = db) {
  const [row] = await executor
    .update(projects)
    .set({ lifecyclePhase: phase, updatedAt: new Date(), version: sql`${projects.version} + 1` })
    .where(and(eq(projects.id, id), eq(projects.version, expectedVersion), isNull(projects.deletedAt)))
    .returning({ id: projects.id, lifecyclePhase: projects.lifecyclePhase, version: projects.version });
  return row ?? null;
}

export async function insertEntry(
  values: { projectId: string; fromPhase: string | null; toPhase: string; effectiveDate: string; note: string | null; changedBy: string },
  executor: DbExecutor = db,
) {
  const [row] = await executor.insert(projectPhaseHistory).values(values).returning();
  if (!row) throw new Error('Phase history insert returned no row');
  return row;
}

/** Oldest first, with the name of the person who recorded each change. */
export async function listEntries(projectId: string) {
  return db
    .select({
      id: projectPhaseHistory.id,
      fromPhase: projectPhaseHistory.fromPhase,
      toPhase: projectPhaseHistory.toPhase,
      effectiveDate: projectPhaseHistory.effectiveDate,
      note: projectPhaseHistory.note,
      changedByName: users.fullName,
      recordedAt: projectPhaseHistory.createdAt,
    })
    .from(projectPhaseHistory)
    .leftJoin(users, eq(users.id, projectPhaseHistory.changedBy))
    .where(eq(projectPhaseHistory.projectId, projectId))
    .orderBy(projectPhaseHistory.createdAt, projectPhaseHistory.id);
}
