import { sql, type SQL } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';

// Read-only queries behind a project's Overview page. Nothing is stored here: counts and lists are worked out from the records, and
// every query is already limited to the audiences the viewer may see. Overdue is computed from the due date (Rule 1).

const list = (values: string[]): SQL => sql.join(values.map((value) => sql`${value}`), sql`, `);

async function rows<T>(query: SQL, executor: DbExecutor = db): Promise<T[]> {
  const result = await executor.execute(query);
  return result.rows as T[];
}

export interface InstructionItem {
  id: string;
  reference: string;
  title: string;
  status: string;
  dueDate: string | null;
}

/** How many instructions of the project are in each status, drafts left out. */
export async function instructionCounts(projectId: string, visibilities: string[], executor: DbExecutor = db): Promise<Record<string, number>> {
  if (visibilities.length === 0) return {};
  const found = await rows<{ status: string; n: number }>(
    sql`SELECT status, count(*)::int AS n FROM instructions
        WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL AND status <> 'draft' AND visibility IN (${list(visibilities)})
        GROUP BY status`,
    executor,
  );
  return Object.fromEntries(found.map((row) => [row.status, Number(row.n)]));
}

/** Issued work past its due date and not yet closed. Drafts, completed and withdrawn instructions are never overdue. */
export async function overdueInstructions(projectId: string, visibilities: string[], today: string, executor: DbExecutor = db): Promise<number> {
  if (visibilities.length === 0) return 0;
  const [row] = await rows<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM instructions
        WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL AND visibility IN (${list(visibilities)})
          AND status NOT IN ('draft', 'completed', 'withdrawn') AND due_date < ${today}::date`,
    executor,
  );
  return Number(row?.n ?? 0);
}

/** Instructions in these statuses, the earliest due first (undated last). */
export async function instructionsIn(projectId: string, statuses: string[], visibilities: string[], limit: number, executor: DbExecutor = db): Promise<InstructionItem[]> {
  if (statuses.length === 0 || visibilities.length === 0) return [];
  return rows<InstructionItem>(
    sql`SELECT id, reference, title, status, due_date::text AS "dueDate" FROM instructions
        WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL AND status IN (${list(statuses)}) AND visibility IN (${list(visibilities)})
        ORDER BY due_date ASC NULLS LAST, created_at DESC LIMIT ${limit}`,
    executor,
  );
}

/** Instructions this person wrote or issued, in these statuses: finished work they may verify and close. */
export async function writtenByIn(projectId: string, authorId: string, statuses: string[], visibilities: string[], executor: DbExecutor = db): Promise<InstructionItem[]> {
  if (statuses.length === 0 || visibilities.length === 0) return [];
  return rows<InstructionItem>(
    sql`SELECT i.id, i.reference, i.title, i.status, i.due_date::text AS "dueDate" FROM instructions i
        WHERE i.project_id = ${projectId}::uuid AND (i.created_by = ${authorId}::uuid OR i.issued_by = ${authorId}::uuid) AND i.deleted_at IS NULL
          AND i.status IN (${list(statuses)}) AND i.visibility IN (${list(visibilities)})
        ORDER BY i.due_date ASC NULLS LAST LIMIT 50`,
    executor,
  );
}

/** Instructions this person wrote where the contractor's latest message is a question or a decline nobody has answered yet. */
export async function openClarifications(projectId: string, authorId: string, visibilities: string[], excludeStatuses: string[], executor: DbExecutor = db): Promise<InstructionItem[]> {
  if (visibilities.length === 0) return [];
  return rows<InstructionItem>(
    sql`SELECT i.id, i.reference, i.title, i.status, i.due_date::text AS "dueDate" FROM instructions i
        WHERE i.project_id = ${projectId}::uuid AND i.created_by = ${authorId}::uuid AND i.deleted_at IS NULL AND i.visibility IN (${list(visibilities)})
          AND i.status NOT IN ('draft', 'withdrawn', 'completed')
          ${excludeStatuses.length > 0 ? sql`AND i.status NOT IN (${list(excludeStatuses)})` : sql``}
          AND (SELECT r.kind FROM instruction_responses r WHERE r.instruction_id = i.id AND r.kind IN ('clarification_request', 'clarification_reply', 'decline') ORDER BY r.created_at DESC, r.id DESC LIMIT 1) IN ('clarification_request', 'decline')
        ORDER BY i.due_date ASC NULLS LAST LIMIT 50`,
    executor,
  );
}

/** The ids of instructions (of these statuses) where the contractor's last word is a question or a decline nobody has answered: the ball is with PLENG. */
export async function blockedOnPleng(projectId: string, statuses: string[], visibilities: string[], executor: DbExecutor = db): Promise<string[]> {
  if (statuses.length === 0 || visibilities.length === 0) return [];
  const found = await rows<{ id: string }>(
    sql`SELECT i.id FROM instructions i
        WHERE i.project_id = ${projectId}::uuid AND i.deleted_at IS NULL AND i.status IN (${list(statuses)}) AND i.visibility IN (${list(visibilities)})
          AND (SELECT r.kind FROM instruction_responses r WHERE r.instruction_id = i.id AND r.kind IN ('clarification_request', 'clarification_reply', 'decline') ORDER BY r.created_at DESC, r.id DESC LIMIT 1) IN ('clarification_request', 'decline')`,
    executor,
  );
  return found.map((row) => row.id);
}

/** The instructions that changed most recently, drafts left out: what the Project Lead and the client are shown as "Latest". */
export async function latestInstructions(projectId: string, visibilities: string[], limit: number, executor: DbExecutor = db): Promise<(InstructionItem & { updatedAt: Date })[]> {
  if (visibilities.length === 0) return [];
  return rows<InstructionItem & { updatedAt: Date }>(
    sql`SELECT id, reference, title, status, due_date::text AS "dueDate", updated_at AS "updatedAt" FROM instructions
        WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL AND status <> 'draft' AND visibility IN (${list(visibilities)})
        ORDER BY updated_at DESC, id DESC LIMIT ${limit}`,
    executor,
  );
}

const OPEN_VISITS = sql`('open', 'requested', 'approved')`;

export interface VisitItem {
  id: string;
  reference: string;
  purpose: string;
  scheduledAt: Date | null;
}

/** Open inspections (soonest date first, undated after), how many there are, and when the last one was closed. */
export async function inspections(projectId: string, executor: DbExecutor = db): Promise<{ open: number; newest: VisitItem | null; lastClosedAt: Date | null }> {
  const [counts] = await rows<{ open: number; lastClosedAt: Date | null }>(
    sql`SELECT count(*) FILTER (WHERE status IN ${OPEN_VISITS})::int AS open,
               max(completed_at) FILTER (WHERE status NOT IN ${OPEN_VISITS}) AS "lastClosedAt"
        FROM site_visits WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL`,
    executor,
  );
  const [newest] = await rows<VisitItem>(
    sql`SELECT id, reference, purpose, scheduled_at AS "scheduledAt" FROM site_visits
        WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL AND status IN ${OPEN_VISITS}
        ORDER BY scheduled_at ASC NULLS LAST, created_at DESC LIMIT 1`,
    executor,
  );
  return { open: Number(counts?.open ?? 0), newest: newest ?? null, lastClosedAt: counts?.lastClosedAt ?? null };
}

export async function observationCount(projectId: string, visibilities: string[], executor: DbExecutor = db): Promise<number> {
  if (visibilities.length === 0) return 0;
  const [row] = await rows<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM observations WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL AND visibility IN (${list(visibilities)})`,
    executor,
  );
  return Number(row?.n ?? 0);
}

export interface SuggestionItem {
  id: string;
  reference: string;
  title: string;
}

/** Client suggestions still waiting for a decision. */
export async function suggestionsToDecide(projectId: string, userId: string, decider: boolean, visibilities: string[], limit: number, executor: DbExecutor = db): Promise<{ total: number; items: SuggestionItem[] }> {
  if (visibilities.length === 0) return { total: 0, items: [] };
  const unwritten = sql`NOT EXISTS (SELECT 1 FROM instructions i WHERE i.suggestion_id = suggestions.id AND i.deleted_at IS NULL AND i.status <> 'withdrawn')`;
  const toWrite = decider
    ? sql`(status = 'accepted' AND ${unwritten} AND (writer_id IS NULL OR writer_id = ${userId}::uuid))`
    : sql`(status = 'accepted' AND ${unwritten} AND writer_id = ${userId}::uuid)`;
  const where = sql`project_id = ${projectId}::uuid AND deleted_at IS NULL AND ${decider ? sql`(status = 'submitted' OR ${toWrite})` : toWrite} AND visibility IN (${list(visibilities)})`;
  const [count] = await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM suggestions WHERE ${where}`, executor);
  const items = await rows<SuggestionItem>(sql`SELECT id, reference, left(description, 80) AS title FROM suggestions WHERE ${where} ORDER BY created_at ASC LIMIT ${limit}`, executor);
  return { total: Number(count?.n ?? 0), items };
}

/** What may be shown as activity: only steps that were taken on records people already see. Drafts and edits never appear. */
export const ACTIVITY_ACTIONS = [
  'instruction.issued',
  'instruction.acknowledged',
  'instruction.submitted',
  'instruction.site_verified',
  'instruction.completed',
  'instruction.reopened',
  'instruction.withdrawn',
  'progress_report.submitted',
  'progress_report.signed_off',
  'progress_report.returned',
  'site_visit.opened',
  'site_visit.closed',
] as const;

export interface ActivityScope {
  /** Audiences for instructions; null when the person may not see instructions at all. */
  instructions: string[] | null;
  /** Reports: the audiences, and whether the viewer writes reports (and so sees only their own). Null when they may not see reports. */
  reports: { visibilities: string[]; viewerId: string; ownOnly: boolean } | null;
  visits: boolean;
}

export interface ActivityRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  reference: string | null;
  title: string | null;
  actorName: string | null;
  occurredAt: Date;
}

/**
 * The newest steps taken on the project, limited to records the viewer may see. The audit trail holds no audience of its own, so
 * each entry is joined to its record and shown only if the record would be shown in its own list (reports follow the same
 * rule as the Reports screen: the contractor and the clerk of works see only their own).
 */
export async function activity(projectId: string, scope: ActivityScope, limit: number, executor: DbExecutor = db): Promise<ActivityRow[]> {
  const visible: SQL[] = [];
  if (scope.instructions && scope.instructions.length > 0) {
    visible.push(sql`(i.id IS NOT NULL AND i.deleted_at IS NULL AND i.status <> 'draft' AND i.visibility IN (${list(scope.instructions)}))`);
  }
  if (scope.reports) {
    const { visibilities, viewerId, ownOnly } = scope.reports;
    const rule = ownOnly
      ? sql`r.created_by = ${viewerId}::uuid`
      : sql`((r.status IN ('submitted', 'signed_off') AND r.visibility IN (${list(visibilities.length > 0 ? visibilities : ['none'])})) OR r.created_by = ${viewerId}::uuid)`;
    visible.push(sql`(r.id IS NOT NULL AND r.deleted_at IS NULL AND ${rule})`);
  }
  if (scope.visits) visible.push(sql`(v.id IS NOT NULL AND v.deleted_at IS NULL)`);
  if (visible.length === 0) return [];

  return rows<ActivityRow>(
    sql`SELECT a.id, a.action, a.entity_type AS "entityType", a.entity_id AS "entityId", a.occurred_at AS "occurredAt", u.full_name AS "actorName",
               coalesce(i.reference, r.reference, v.reference) AS reference, coalesce(i.title, v.purpose) AS title
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.actor_user_id
        LEFT JOIN instructions i ON a.entity_type = 'instruction' AND i.id = a.entity_id
        LEFT JOIN progress_reports r ON a.entity_type = 'progress_report' AND r.id = a.entity_id
        LEFT JOIN site_visits v ON a.entity_type = 'site_visit' AND v.id = a.entity_id
        WHERE a.project_id = ${projectId}::uuid AND a.action IN (${list([...ACTIVITY_ACTIONS])}) AND (${sql.join(visible, sql` OR `)})
        ORDER BY a.occurred_at DESC, a.id DESC LIMIT ${limit}`,
    executor,
  );
}

/** The phase a project is in now. */
export async function projectPhase(projectId: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await rows<{ phase: string }>(sql`SELECT lifecycle_phase AS phase FROM projects WHERE id = ${projectId}::uuid AND deleted_at IS NULL`, executor);
  return row?.phase ?? null;
}

/** Whether any site work (an inspection, an observation or an issued instruction) has been recorded on the project. */
export async function siteWorkStarted(projectId: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await rows<{ started: boolean }>(
    sql`SELECT (EXISTS (SELECT 1 FROM site_visits WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL)
             OR EXISTS (SELECT 1 FROM observations WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL)
             OR EXISTS (SELECT 1 FROM instructions WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL AND status <> 'draft')) AS started`,
    executor,
  );
  return Boolean(row?.started);
}

/** The verified percentage of the most recently signed-off report, or null when none has been signed off. */
export async function latestVerifiedPercent(projectId: string, executor: DbExecutor = db): Promise<number | null> {
  const [row] = await rows<{ percent: string | null }>(
    sql`SELECT verified_percent AS percent FROM progress_reports
        WHERE project_id = ${projectId}::uuid AND deleted_at IS NULL AND status = 'signed_off'
        ORDER BY decided_at DESC NULLS LAST, created_at DESC LIMIT 1`,
    executor,
  );
  return row?.percent == null ? null : Number(row.percent);
}
