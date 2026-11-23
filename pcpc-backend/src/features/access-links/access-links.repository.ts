import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { accessLinkCodes, accessLinks } from '../../database/schema/access-links.js';
import { auditLogs } from '../../database/schema/cross-cutting.js';
import { projects } from '../../database/schema/projects.js';
import { instructionResponses, instructions } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';

export type AccessLinkRow = typeof accessLinks.$inferSelect;

export async function insertLink(values: typeof accessLinks.$inferInsert, executor: DbExecutor = db): Promise<AccessLinkRow> {
  const [row] = await executor.insert(accessLinks).values(values).returning();
  if (!row) throw new Error('Link insert returned no row');
  return row;
}

export async function findByHash(tokenHash: string, executor: DbExecutor = db): Promise<AccessLinkRow | null> {
  const [row] = await executor.select().from(accessLinks).where(eq(accessLinks.tokenHash, tokenHash)).limit(1);
  return row ?? null;
}

/** Withdraws the links an earlier try of the same email made (a retried send gets a new link, and only that one works). */
export async function revokeForDelivery(deliveryId: string, at: Date, executor: DbExecutor = db): Promise<number> {
  const rows = await executor
    .update(accessLinks)
    .set({ revokedAt: at })
    .where(and(eq(accessLinks.deliveryId, deliveryId), isNull(accessLinks.revokedAt)))
    .returning({ id: accessLinks.id });
  return rows.length;
}

/** Withdraws every working link one person has to one instruction. Returns how many it withdrew. */
export async function revokeForContact(instructionId: string, userId: string, revokedBy: string, at: Date, executor: DbExecutor = db): Promise<number> {
  const rows = await executor
    .update(accessLinks)
    .set({ revokedAt: at, revokedBy })
    .where(and(eq(accessLinks.recordType, 'instruction'), eq(accessLinks.recordId, instructionId), eq(accessLinks.recipientUserId, userId), isNull(accessLinks.revokedAt)))
    .returning({ id: accessLinks.id });
  return rows.length;
}

export async function markOpened(id: string, at: Date, executor: DbExecutor = db): Promise<void> {
  await executor.update(accessLinks).set({ lastOpenedAt: at, openCount: sql`${accessLinks.openCount} + 1` }).where(eq(accessLinks.id, id));
}

export async function markRenewalRequested(id: string, at: Date, executor: DbExecutor = db): Promise<void> {
  await executor.update(accessLinks).set({ renewalRequestedAt: at }).where(eq(accessLinks.id, id));
}

export interface InstructionFacts {
  id: string;
  projectId: string;
  reference: string;
  title: string;
  body: string;
  dueDate: string | null;
  status: string;
  visibility: string;
  instructionType: string | null;
  issuedAt: Date | null;
  updatedAt: Date;
  issuedByName: string | null;
  projectName: string;
  projectReference: string;
}

/** The instruction a link points at, with the few words around it that the page shows. Null when it is gone. */
export async function findInstructionFacts(instructionId: string, executor: DbExecutor = db): Promise<InstructionFacts | null> {
  const [row] = await executor
    .select({
      id: instructions.id,
      projectId: instructions.projectId,
      reference: instructions.reference,
      title: instructions.title,
      body: instructions.body,
      dueDate: instructions.dueDate,
      status: instructions.status,
      visibility: instructions.visibility,
      instructionType: instructions.instructionType,
      issuedAt: instructions.issuedAt,
      updatedAt: instructions.updatedAt,
      issuedByName: sql<string | null>`(SELECT u.full_name FROM users u WHERE u.id = ${instructions.issuedBy})`,
      projectName: projects.name,
      projectReference: projects.reference,
    })
    .from(instructions)
    .innerJoin(projects, eq(projects.id, instructions.projectId))
    .where(and(eq(instructions.id, instructionId), isNull(instructions.deletedAt)))
    .limit(1);
  return row ?? null;
}

export interface Recipient {
  userId: string;
  organisationId: string;
  fullName: string;
  email: string;
  userStatus: string;
  /** The person's role on the project now; null when they have left it. */
  roleKey: string | null;
}

export async function findRecipient(userId: string, projectId: string, executor: DbExecutor = db): Promise<Recipient | null> {
  const [row] = await executor
    .select({
      userId: users.id,
      organisationId: users.organisationId,
      fullName: users.fullName,
      email: users.email,
      userStatus: users.status,
      roleKey: sql<string | null>`(SELECT r.key FROM project_members pm JOIN roles r ON r.id = pm.role_id WHERE pm.project_id = ${projectId} AND pm.user_id = "users"."id" AND pm.status = 'active' AND pm.deleted_at IS NULL ORDER BY r.key LIMIT 1)`,
    })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}

export interface ContactLinkSummary {
  userId: string;
  fullName: string;
  email: string;
  roleKey: string | null;
  userStatus: string;
  linksSent: number;
  workingLinks: number;
  lastSentAt: Date | null;
  lastOpenedAt: Date | null;
  openCount: number;
}

/** One line per person who has been sent a link to this instruction. */
export async function summariseForInstruction(instructionId: string, projectId: string, executor: DbExecutor = db): Promise<ContactLinkSummary[]> {
  const rows = await executor
    .select({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      userStatus: users.status,
      roleKey: sql<string | null>`(SELECT r.key FROM project_members pm JOIN roles r ON r.id = pm.role_id WHERE pm.project_id = ${projectId} AND pm.user_id = "users"."id" AND pm.status = 'active' AND pm.deleted_at IS NULL ORDER BY r.key LIMIT 1)`,
      linksSent: sql<number>`count(${accessLinks.id})::int`,
      workingLinks: sql<number>`count(${accessLinks.id}) FILTER (WHERE ${accessLinks.revokedAt} IS NULL)::int`,
      lastSentAt: sql<Date | null>`max(${accessLinks.createdAt})`,
      lastOpenedAt: sql<Date | null>`max(${accessLinks.lastOpenedAt})`,
      openCount: sql<number>`coalesce(sum(${accessLinks.openCount}), 0)::int`,
    })
    .from(accessLinks)
    .innerJoin(users, eq(users.id, accessLinks.recipientUserId))
    .where(and(eq(accessLinks.recordType, 'instruction'), eq(accessLinks.recordId, instructionId)))
    .groupBy(users.id)
    .orderBy(desc(sql`max(${accessLinks.createdAt})`));
  return rows.map((row) => ({ ...row, lastSentAt: row.lastSentAt ? new Date(row.lastSentAt) : null, lastOpenedAt: row.lastOpenedAt ? new Date(row.lastOpenedAt) : null }));
}

/* ----------------------------------- codes ----------------------------------- */

export async function insertCode(values: typeof accessLinkCodes.$inferInsert, executor: DbExecutor = db) {
  await executor.insert(accessLinkCodes).values(values);
}

export async function countCodesSince(linkId: string, since: Date, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor.select({ count: sql<number>`count(*)::int` }).from(accessLinkCodes).where(and(eq(accessLinkCodes.linkId, linkId), gte(accessLinkCodes.createdAt, since)));
  return Number(row?.count ?? 0);
}

/** The newest code that has not been used. It may have run out; the caller checks. */
export async function latestUnusedCode(linkId: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select()
    .from(accessLinkCodes)
    .where(and(eq(accessLinkCodes.linkId, linkId), isNull(accessLinkCodes.usedAt)))
    .orderBy(desc(accessLinkCodes.createdAt))
    .limit(1);
  return row ?? null;
}

export async function addWrongTry(id: string, executor: DbExecutor = db): Promise<void> {
  await executor.update(accessLinkCodes).set({ attempts: sql`${accessLinkCodes.attempts} + 1` }).where(eq(accessLinkCodes.id, id));
}

/** Uses the code up. False when someone else already used it (so one code never gives two passes). */
export async function useCode(id: string, at: Date, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor.update(accessLinkCodes).set({ usedAt: at }).where(and(eq(accessLinkCodes.id, id), isNull(accessLinkCodes.usedAt))).returning({ id: accessLinkCodes.id });
  return rows.length === 1;
}

/* ------------------------------ what the page shows ------------------------------ */

export async function listConversation(instructionId: string, executor: DbExecutor = db) {
  const recorder = alias(users, 'recorder');
  return executor
    .select({
      id: instructionResponses.id,
      kind: instructionResponses.kind,
      body: instructionResponses.body,
      createdAt: instructionResponses.createdAt,
      authorUserId: instructionResponses.authorUserId,
      authorName: users.fullName,
      recordedByName: recorder.fullName,
      recordedMethod: instructionResponses.recordedMethod,
      happenedAt: instructionResponses.happenedAt,
    })
    .from(instructionResponses)
    .innerJoin(users, eq(users.id, instructionResponses.authorUserId))
    .leftJoin(recorder, eq(recorder.id, instructionResponses.recordedBy))
    .where(eq(instructionResponses.instructionId, instructionId))
    .orderBy(asc(instructionResponses.createdAt), asc(instructionResponses.id));
}

/** Who acknowledged the instruction, and when. Null while nobody has. */
export async function findAcknowledgement(instructionId: string, executor: DbExecutor = db): Promise<{ name: string; at: Date; recordedByName: string | null; recordedMethod: string | null; happenedAt: string | null } | null> {
  const [found] = await executor
    .select({ name: users.fullName, at: auditLogs.occurredAt, metadata: auditLogs.metadata })
    .from(auditLogs)
    .innerJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(and(eq(auditLogs.entityType, 'instruction'), eq(auditLogs.entityId, instructionId), eq(auditLogs.action, 'instruction.acknowledged')))
    .orderBy(desc(auditLogs.occurredAt))
    .limit(1);
  if (!found) return null;
  const m = found.metadata as { channel?: string; recordedByName?: string; method?: string; happenedAt?: string } | null;
  const recorded = m?.channel === 'recorded';
  return { name: found.name, at: found.at, recordedByName: recorded ? (m?.recordedByName ?? null) : null, recordedMethod: recorded ? (m?.method ?? null) : null, happenedAt: recorded ? (m?.happenedAt ?? null) : null };
}

/** Withdraws these links (the ones a replaced email carried). Returns how many were still working. */
export async function revokeByIds(ids: string[], revokedBy: string, at: Date, executor: DbExecutor = db): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await executor.update(accessLinks).set({ revokedAt: at, revokedBy }).where(and(inArray(accessLinks.id, ids), isNull(accessLinks.revokedAt))).returning({ id: accessLinks.id });
  return rows.length;
}
