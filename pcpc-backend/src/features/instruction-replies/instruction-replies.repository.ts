import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { roles } from '../../database/schema/access-control.js';
import { projectMembers } from '../../database/schema/projects.js';
import { instructionReplies, instructionReplyReviews, instructions } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';
import type { ReplyDecision, ReplyStatus } from '../../shared/constants/database.js';
import type { Member } from './instruction-replies.rules.js';

export type ReplyRow = typeof instructionReplies.$inferSelect;

export async function instructionFacts(projectId: string, id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ id: instructions.id, reference: instructions.reference, status: instructions.status, createdBy: instructions.createdBy, disciplineKey: disciplines.key })
    .from(instructions)
    .leftJoin(disciplines, eq(disciplines.id, instructions.disciplineId))
    .where(and(eq(instructions.id, id), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Everyone active on the project, with their role and discipline. */
export async function activeMembers(projectId: string, executor: DbExecutor = db): Promise<(Member & { fullName: string })[]> {
  const rows = await executor
    .select({ userId: users.id, fullName: users.fullName, role: roles.key, disciplineKey: sql<string | null>`(select d.key from disciplines d where d.id = coalesce(${projectMembers.disciplineId}, ${users.primaryDisciplineId}))` })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), isNull(users.deletedAt)));
  return rows;
}

export async function insertReply(values: { projectId: string; instructionId: string; type: string; body: string; amount: string | null; newDueDate: string | null; authorUserId: string }, executor: DbExecutor = db): Promise<ReplyRow> {
  const [row] = await executor.insert(instructionReplies).values(values).returning();
  if (!row) throw new Error('Reply insert returned no row');
  return row;
}

export async function insertReviews(replyId: string, reviewers: { userId: string; required: boolean }[], executor: DbExecutor = db): Promise<void> {
  if (reviewers.length === 0) return;
  await executor.insert(instructionReplyReviews).values(reviewers.map((reviewer) => ({ replyId, ...reviewer }))).onConflictDoNothing();
}

export async function findReply(instructionId: string, replyId: string, executor: DbExecutor = db): Promise<ReplyRow | null> {
  const [row] = await executor.select().from(instructionReplies).where(and(eq(instructionReplies.id, replyId), eq(instructionReplies.instructionId, instructionId))).limit(1);
  return row ?? null;
}

export async function listReplies(instructionId: string, executor: DbExecutor = db) {
  return executor
    .select({ ...columns, authorName: users.fullName })
    .from(instructionReplies)
    .innerJoin(users, eq(users.id, instructionReplies.authorUserId))
    .where(eq(instructionReplies.instructionId, instructionId))
    .orderBy(asc(instructionReplies.createdAt), asc(instructionReplies.id));
}
const columns = {
  id: instructionReplies.id,
  type: instructionReplies.type,
  body: instructionReplies.body,
  amount: instructionReplies.amount,
  newDueDate: instructionReplies.newDueDate,
  status: instructionReplies.status,
  authorUserId: instructionReplies.authorUserId,
  createdAt: instructionReplies.createdAt,
};

export async function listReviews(replyIds: string[], executor: DbExecutor = db) {
  if (replyIds.length === 0) return [];
  return executor
    .select({ replyId: instructionReplyReviews.replyId, userId: instructionReplyReviews.userId, required: instructionReplyReviews.required, decision: instructionReplyReviews.decision, note: instructionReplyReviews.note, decidedAt: instructionReplyReviews.decidedAt, fullName: users.fullName })
    .from(instructionReplyReviews)
    .innerJoin(users, eq(users.id, instructionReplyReviews.userId))
    .where(inArray(instructionReplyReviews.replyId, replyIds))
    .orderBy(asc(instructionReplyReviews.createdAt));
}

export async function recordDecision(replyId: string, userId: string, decision: ReplyDecision, note: string | null, executor: DbExecutor = db): Promise<void> {
  await executor
    .insert(instructionReplyReviews)
    .values({ replyId, userId, required: false, decision, note, decidedAt: new Date() })
    .onConflictDoUpdate({ target: [instructionReplyReviews.replyId, instructionReplyReviews.userId], set: { decision, note, decidedAt: new Date() } });
}

export async function setStatus(replyId: string, status: ReplyStatus, executor: DbExecutor = db): Promise<ReplyRow> {
  const [row] = await executor.update(instructionReplies).set({ status, updatedAt: new Date() }).where(eq(instructionReplies.id, replyId)).returning();
  if (!row) throw new Error('Reply not found');
  return row;
}
