import { and, eq, gte, inArray, isNull, lt, lte, notExists, notInArray, or, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { roles } from '../../database/schema/access-control.js';
import { alertLog, alertPreferences, notifications } from '../../database/schema/notifications.js';
import { projectMembers, projects } from '../../database/schema/projects.js';
import { instructionResponses, instructions } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';
import type { AlertDeliveryMode, AlertRuleKey } from '../../shared/constants/database.js';

export interface Candidate {
  /** What the alert is about: the instruction, or (for a question) the question itself, so each question alerts once. */
  subjectId: string;
  instructionId: string;
  projectId: string;
  projectReference: string;
  reference: string;
  title: string;
  status: string;
  dueDate: string | null;
  issuerId: string;
  /** The moment the wait began: when it was issued, sent for verification, or asked. */
  since: Date | null;
  /** The question's words, for a question. */
  text: string | null;
}

const OPEN_WORK = ['issued', 'acknowledged', 'in_progress', 'reopened'];
const CLOSED = ['draft', 'withdrawn', 'completed'];

/** Projects that may alert today: switched on, and not paused through today. */
const projectMayAlert = (today: string) => and(eq(projects.alertsEnabled, true), isNull(projects.deletedAt), or(isNull(projects.alertsPausedUntil), lt(projects.alertsPausedUntil, today)));

const columns = {
  instructionId: instructions.id,
  projectId: instructions.projectId,
  projectReference: projects.reference,
  reference: instructions.reference,
  title: instructions.title,
  status: instructions.status,
  dueDate: instructions.dueDate,
  issuer: instructions.issuedBy,
  creator: instructions.createdBy,
  issuedAt: instructions.issuedAt,
  updatedAt: instructions.updatedAt,
};

type Row = { instructionId: string; projectId: string; projectReference: string; reference: string; title: string; status: string; dueDate: string | null; issuer: string | null; creator: string; issuedAt: Date | null; updatedAt: Date };
const toCandidate = (row: Row, since: Date | null, extra: { subjectId?: string; text?: string } = {}): Candidate => ({
  subjectId: extra.subjectId ?? row.instructionId,
  instructionId: row.instructionId,
  projectId: row.projectId,
  projectReference: row.projectReference,
  reference: row.reference,
  title: row.title,
  status: row.status,
  dueDate: row.dueDate,
  issuerId: row.issuer ?? row.creator,
  since,
  text: extra.text ?? null,
});

/** What each alert is looking for. `value` is the administrator's number of hours or days; `today` is the Nairobi day (2026-11-23). */
export async function findCandidates(rule: AlertRuleKey, value: number, now: Date, today: string, plusDays: (days: number) => string, executor: DbExecutor = db): Promise<{ candidate: Candidate; dueLateDays?: number }[]> {
  const live = and(isNull(instructions.deletedAt), projectMayAlert(today));
  const hoursAgo = new Date(now.getTime() - value * 3_600_000);
  switch (rule) {
    // Nobody acknowledges an instruction any more: it is in force when issued. This alert (its key is kept so settings and old alerts
    // still read) now means "issued, and no contractor representative has opened it or been at the closing meeting".
    case 'unacknowledged': {
      const rows = await executor.select(columns).from(instructions).innerJoin(projects, eq(projects.id, instructions.projectId)).where(and(live, eq(instructions.status, 'issued'), isNull(instructions.contractorFirstSeenAt), lte(instructions.issuedAt, hoursAgo)));
      return rows.map((row) => ({ candidate: toCandidate(row, row.issuedAt) }));
    }
    case 'due_soon': {
      const rows = await executor.select(columns).from(instructions).innerJoin(projects, eq(projects.id, instructions.projectId)).where(and(live, inArray(instructions.status, OPEN_WORK), gte(instructions.dueDate, today), lte(instructions.dueDate, plusDays(value))));
      return rows.map((row) => ({ candidate: toCandidate(row, null) }));
    }
    case 'overdue': {
      const rows = await executor.select(columns).from(instructions).innerJoin(projects, eq(projects.id, instructions.projectId)).where(and(live, inArray(instructions.status, OPEN_WORK), lt(instructions.dueDate, today)));
      return rows.map((row) => ({ candidate: toCandidate(row, null) }));
    }
    case 'verification_waiting': {
      const rows = await executor.select(columns).from(instructions).innerJoin(projects, eq(projects.id, instructions.projectId)).where(and(live, inArray(instructions.status, ['submitted_for_verification', 'site_verified']), lte(instructions.updatedAt, hoursAgo)));
      return rows.map((row) => ({ candidate: toCandidate(row, row.updatedAt) }));
    }
    case 'question_unanswered': {
      const rows = await executor
        .select({ ...columns, responseId: instructionResponses.id, asked: instructionResponses.createdAt, question: instructionResponses.body })
        .from(instructionResponses)
        .innerJoin(instructions, eq(instructions.id, instructionResponses.instructionId))
        .innerJoin(projects, eq(projects.id, instructions.projectId))
        .where(
          and(
            live,
            eq(instructionResponses.kind, 'clarification_request'),
            lte(instructionResponses.createdAt, hoursAgo),
            notInArray(instructions.status, CLOSED),
            notExists(
              executor
                .select({ one: sql`1` })
                .from(sql`instruction_responses r2`)
                .where(sql`r2.instruction_id = ${instructionResponses.instructionId} AND r2.kind = 'clarification_reply' AND r2.created_at > ${instructionResponses.createdAt}`),
            ),
          ),
        );
      return rows.map((row) => ({ candidate: toCandidate(row, row.asked, { subjectId: row.responseId, text: row.question }) }));
    }
  }
}

/* ---------------------------------- who is told ---------------------------------- */

/** Active people holding a role on the project. */
export async function activeWithRole(projectId: string, roleKey: string, executor: DbExecutor = db): Promise<string[]> {
  const rows = await executor
    .selectDistinct({ userId: projectMembers.userId })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), eq(roles.key, roleKey), notInArray(users.status, ['disabled']), isNull(users.deletedAt)));
  return rows.map((row) => row.userId);
}

/** Only people who are still active users and still on the project. */
export async function stillActiveOnProject(projectId: string, userIds: string[], executor: DbExecutor = db): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await executor
    .selectDistinct({ userId: projectMembers.userId })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), inArray(projectMembers.userId, userIds), notInArray(users.status, ['disabled', 'invited']), isNull(users.deletedAt)));
  return rows.map((row) => row.userId);
}

/* ---------------------------------- preferences ---------------------------------- */

export interface Preference {
  userId: string;
  delivery: AlertDeliveryMode;
  summaryFrequency: 'daily' | 'weekly';
  mutedRules: string[];
  snoozedUntil: Date | null;
  lastSummaryAt: Date | null;
}

export async function preferencesFor(userIds: string[], executor: DbExecutor = db): Promise<Map<string, Preference>> {
  if (userIds.length === 0) return new Map();
  const rows = await executor.select().from(alertPreferences).where(inArray(alertPreferences.userId, userIds));
  return new Map(rows.map((row) => [row.userId, { userId: row.userId, delivery: row.delivery as AlertDeliveryMode, summaryFrequency: row.summaryFrequency === 'daily' ? 'daily' : 'weekly', mutedRules: row.mutedRules, snoozedUntil: row.snoozedUntil, lastSummaryAt: row.lastSummaryAt }]));
}

export async function savePreference(userId: string, values: { delivery?: string; summaryFrequency?: string; mutedRules?: string[]; snoozedUntil?: Date | null; lastSummaryAt?: Date }, executor: DbExecutor = db): Promise<void> {
  const now = new Date();
  await executor
    .insert(alertPreferences)
    .values({ userId, ...values, updatedAt: now })
    .onConflictDoUpdate({ target: alertPreferences.userId, set: { ...values, updatedAt: now } });
}

/* ------------------------------------- the log ------------------------------------- */

/** Notes that this alert went to this person. False when it already had, so it is never sent twice. */
export async function logAlert(entry: { ruleKey: AlertRuleKey; subjectId: string; userId: string; occurrence: number; projectId: string }, executor: DbExecutor): Promise<boolean> {
  const rows = await executor.insert(alertLog).values(entry).onConflictDoNothing().returning({ id: alertLog.id });
  return rows.length === 1;
}

/* --------------------------------- the morning summary --------------------------------- */

export interface SummaryItem {
  userId: string;
  projectId: string;
  projectReference: string;
  title: string;
  body: string | null;
  createdAt: Date;
}

/** The alerts a person has had since the last summary, which only people who chose the morning summary are sent. */
export async function alertsSince(userIds: string[], since: Date, executor: DbExecutor = db): Promise<SummaryItem[]> {
  if (userIds.length === 0) return [];
  return executor
    .select({ userId: notifications.userId, projectId: notifications.projectId, projectReference: projects.reference, title: notifications.title, body: notifications.body, createdAt: notifications.createdAt })
    .from(notifications)
    .innerJoin(projects, eq(projects.id, notifications.projectId))
    .where(and(inArray(notifications.userId, userIds), sql`${notifications.event} LIKE 'alert.%'`, sql`${notifications.event} <> 'alert.summary'`, gte(notifications.createdAt, since)))
    .orderBy(notifications.createdAt);
}

/** Everyone who is on the morning summary: those who chose it, and those who never chose anything (the default, once a week). */
export async function summaryRecipients(executor: DbExecutor = db): Promise<{ userId: string; lastSummaryAt: Date | null; frequency: 'daily' | 'weekly' }[]> {
  const rows = await executor
    .select({ userId: users.id, delivery: alertPreferences.delivery, frequency: alertPreferences.summaryFrequency, lastSummaryAt: alertPreferences.lastSummaryAt, snoozedUntil: alertPreferences.snoozedUntil })
    .from(users)
    .leftJoin(alertPreferences, eq(alertPreferences.userId, users.id))
    .where(and(eq(users.status, 'active'), isNull(users.deletedAt)));
  return rows.filter((row) => (row.delivery ?? 'summary') === 'summary').map((row) => ({ userId: row.userId, lastSummaryAt: row.lastSummaryAt, frequency: row.frequency === 'daily' ? ('daily' as const) : ('weekly' as const) }));
}
