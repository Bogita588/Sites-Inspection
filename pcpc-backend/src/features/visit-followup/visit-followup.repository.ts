import { and, asc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { instructions, siteVisits, visitFollowupLines } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';
import type { Visibility } from '../../shared/constants/database.js';

/** Instructions that are in force (issued) and not yet finished: what a visit looks at again. 'acknowledged' is only an old state. */
export const FOLLOWUP_OPEN_STATUSES = ['issued', 'acknowledged', 'reopened', 'in_progress', 'submitted_for_verification', 'site_verified'] as const;

export type LineRow = typeof visitFollowupLines.$inferSelect;

export interface FollowupInstruction {
  id: string;
  reference: string;
  title: string;
  status: string;
  dueDate: string | null;
}

export async function findVisit(projectId: string, visitId: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ id: siteVisits.id, reference: siteVisits.reference, status: siteVisits.status })
    .from(siteVisits)
    .where(and(eq(siteVisits.id, visitId), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** The instructions from earlier visits (or written on no visit) that are still open: the rows of this visit's form. Visibility limits what a viewer is shown. */
export async function openInstructions(projectId: string, visitId: string, visibilities: Visibility[] | null, executor: DbExecutor = db): Promise<FollowupInstruction[]> {
  if (visibilities && visibilities.length === 0) return [];
  return executor
    .select({ id: instructions.id, reference: instructions.reference, title: instructions.title, status: instructions.status, dueDate: instructions.dueDate })
    .from(instructions)
    .where(
      and(
        eq(instructions.projectId, projectId),
        isNull(instructions.deletedAt),
        inArray(instructions.status, [...FOLLOWUP_OPEN_STATUSES]),
        or(isNull(instructions.siteVisitId), ne(instructions.siteVisitId, visitId)),
        visibilities ? inArray(instructions.visibility, visibilities) : undefined,
      ),
    )
    .orderBy(asc(instructions.createdAt), asc(instructions.id));
}

export async function findInstruction(projectId: string, id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ id: instructions.id, reference: instructions.reference, status: instructions.status, siteVisitId: instructions.siteVisitId })
    .from(instructions)
    .where(and(eq(instructions.id, id), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listLines(visitId: string, executor: DbExecutor = db) {
  return executor
    .select({ ...lineColumns, filledByName: users.fullName })
    .from(visitFollowupLines)
    .innerJoin(users, eq(users.id, visitFollowupLines.filledBy))
    .where(eq(visitFollowupLines.siteVisitId, visitId))
    .orderBy(asc(visitFollowupLines.createdAt));
}

const lineColumns = {
  id: visitFollowupLines.id,
  instructionId: visitFollowupLines.instructionId,
  status: visitFollowupLines.status,
  note: visitFollowupLines.note,
  filledBy: visitFollowupLines.filledBy,
  reportedByContractor: visitFollowupLines.reportedByContractor,
  updatedAt: visitFollowupLines.updatedAt,
};

/** The instructions of a closed visit's report, as they were looked at (not recomputed). */
export async function reportInstructions(projectId: string, visitId: string, visibilities: Visibility[], executor: DbExecutor = db): Promise<FollowupInstruction[]> {
  if (visibilities.length === 0) return [];
  return executor
    .select({ id: instructions.id, reference: instructions.reference, title: instructions.title, status: instructions.status, dueDate: instructions.dueDate })
    .from(visitFollowupLines)
    .innerJoin(instructions, eq(instructions.id, visitFollowupLines.instructionId))
    .where(and(eq(visitFollowupLines.siteVisitId, visitId), eq(instructions.projectId, projectId), inArray(instructions.visibility, visibilities)))
    .orderBy(asc(instructions.createdAt), asc(instructions.id));
}

export async function upsertLine(
  values: { projectId: string; siteVisitId: string; instructionId: string; status: string; note: string; filledBy: string; reportedByContractor: boolean },
  executor: DbExecutor = db,
): Promise<LineRow> {
  const [row] = await executor
    .insert(visitFollowupLines)
    .values(values)
    .onConflictDoUpdate({
      target: [visitFollowupLines.siteVisitId, visitFollowupLines.instructionId],
      set: { status: values.status, note: values.note, filledBy: values.filledBy, reportedByContractor: values.reportedByContractor, updatedAt: new Date() },
    })
    .returning();
  if (!row) throw new Error('Follow-up line upsert returned no row');
  return row;
}
