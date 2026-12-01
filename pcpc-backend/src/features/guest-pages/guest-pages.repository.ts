import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { guestPageCodes, guestPages } from '../../database/schema/guest-pages.js';
import { projects } from '../../database/schema/projects.js';
import { siteVisits, suggestions } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';

export type GuestPageRow = typeof guestPages.$inferSelect;

export async function insertPage(values: typeof guestPages.$inferInsert, executor: DbExecutor = db): Promise<GuestPageRow> {
  const [row] = await executor.insert(guestPages).values(values).returning();
  if (!row) throw new Error('Guest page insert returned no row');
  return row;
}

export async function findByHash(tokenHash: string, executor: DbExecutor = db): Promise<GuestPageRow | null> {
  const [row] = await executor.select().from(guestPages).where(eq(guestPages.tokenHash, tokenHash)).limit(1);
  return row ?? null;
}

export async function findById(projectId: string, id: string, executor: DbExecutor = db): Promise<GuestPageRow | null> {
  const [row] = await executor.select().from(guestPages).where(and(eq(guestPages.id, id), eq(guestPages.projectId, projectId))).limit(1);
  return row ?? null;
}

export interface VisitFacts {
  id: string;
  projectId: string;
  reference: string;
  purpose: string;
  status: string;
  projectName: string;
  projectReference: string;
}

export async function findVisit(projectId: string, visitId: string, executor: DbExecutor = db): Promise<VisitFacts | null> {
  const [row] = await executor
    .select({ id: siteVisits.id, projectId: siteVisits.projectId, reference: siteVisits.reference, purpose: siteVisits.purpose, status: siteVisits.status, projectName: projects.name, projectReference: projects.reference })
    .from(siteVisits)
    .innerJoin(projects, eq(projects.id, siteVisits.projectId))
    .where(and(eq(siteVisits.id, visitId), eq(siteVisits.projectId, projectId)))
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
      roleKey: sql<string | null>`(SELECT r.key FROM project_members pm JOIN roles r ON r.id = pm.role_id WHERE pm.project_id = ${projectId} AND pm.user_id = "users"."id" AND pm.status = 'active' AND pm.deleted_at IS NULL LIMIT 1)`,
    })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listForVisit(projectId: string, visitId: string, executor: DbExecutor = db) {
  return executor
    .select({
      id: guestPages.id,
      recipientUserId: guestPages.recipientUserId,
      recipientName: users.fullName,
      recipientEmail: users.email,
      audience: guestPages.audience,
      expiresAt: guestPages.expiresAt,
      createdAt: guestPages.createdAt,
      revokedAt: guestPages.revokedAt,
      lastOpenedAt: guestPages.lastOpenedAt,
      openCount: guestPages.openCount,
    })
    .from(guestPages)
    .innerJoin(users, eq(users.id, guestPages.recipientUserId))
    .where(and(eq(guestPages.projectId, projectId), eq(guestPages.siteVisitId, visitId)))
    .orderBy(desc(guestPages.createdAt));
}

/** A new page replaces the earlier one for the same person and inspection: only one works at a time. */
export async function revokeForRecipient(visitId: string, recipientUserId: string, by: string, at: Date, executor: DbExecutor = db): Promise<number> {
  const rows = await executor
    .update(guestPages)
    .set({ revokedAt: at, revokedBy: by })
    .where(and(eq(guestPages.siteVisitId, visitId), eq(guestPages.recipientUserId, recipientUserId), isNull(guestPages.revokedAt)))
    .returning({ id: guestPages.id });
  return rows.length;
}

export async function revokePage(id: string, by: string, at: Date, executor: DbExecutor = db): Promise<void> {
  await executor.update(guestPages).set({ revokedAt: at, revokedBy: by }).where(and(eq(guestPages.id, id), isNull(guestPages.revokedAt)));
}

export async function setExpiry(id: string, expiresAt: Date, executor: DbExecutor = db): Promise<void> {
  await executor.update(guestPages).set({ expiresAt }).where(eq(guestPages.id, id));
}

export async function markOpened(id: string, at: Date, executor: DbExecutor = db): Promise<void> {
  await executor.update(guestPages).set({ lastOpenedAt: at, openCount: sql`${guestPages.openCount} + 1` }).where(eq(guestPages.id, id));
}

/** What this page's holder has sent back as suggestions. They are for PLENG only until decided, so the page shows them from here. */
export async function suggestionsFromPage(pageId: string, executor: DbExecutor = db) {
  return executor
    .select({ id: suggestions.id, reference: suggestions.reference, description: suggestions.description, status: suggestions.status, decisionReason: suggestions.decisionReason, createdAt: suggestions.createdAt })
    .from(suggestions)
    .where(and(eq(suggestions.submittedViaPageId, pageId), isNull(suggestions.deletedAt)))
    .orderBy(desc(suggestions.createdAt));
}

export async function countSuggestionsSince(pageId: string, since: Date, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor.select({ count: sql<number>`count(*)::int` }).from(suggestions).where(and(eq(suggestions.submittedViaPageId, pageId), gte(suggestions.createdAt, since)));
  return Number(row?.count ?? 0);
}

export async function insertCode(values: typeof guestPageCodes.$inferInsert, executor: DbExecutor = db) {
  await executor.insert(guestPageCodes).values(values);
}

export async function countCodesSince(pageId: string, since: Date, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor.select({ count: sql<number>`count(*)::int` }).from(guestPageCodes).where(and(eq(guestPageCodes.pageId, pageId), gte(guestPageCodes.createdAt, since)));
  return Number(row?.count ?? 0);
}

export async function latestUnusedCode(pageId: string, executor: DbExecutor = db) {
  const [row] = await executor.select().from(guestPageCodes).where(and(eq(guestPageCodes.pageId, pageId), isNull(guestPageCodes.usedAt))).orderBy(desc(guestPageCodes.createdAt)).limit(1);
  return row ?? null;
}

export async function addWrongTry(id: string, executor: DbExecutor = db): Promise<void> {
  await executor.update(guestPageCodes).set({ attempts: sql`${guestPageCodes.attempts} + 1` }).where(eq(guestPageCodes.id, id));
}

/** Uses the code up. False when someone else already used it, so one code never gives two passes. */
export async function useCode(id: string, at: Date, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor.update(guestPageCodes).set({ usedAt: at }).where(and(eq(guestPageCodes.id, id), isNull(guestPageCodes.usedAt))).returning({ id: guestPageCodes.id });
  return rows.length === 1;
}
