import { sql, type SQL } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';

// Read-only queries behind the management view. Nothing here is stored: every figure is worked out from the instructions and from the
// audit trail, which already holds when each step happened. Overdue follows the rule used everywhere else (Rule 1): it is computed.

const ids = (projectIds: string[]): SQL => sql.join(projectIds.map((id) => sql`${id}::uuid`), sql`, `);
const at = (value: Date): SQL => sql`${value.toISOString()}::timestamptz`;

async function rows<T>(query: SQL, executor: DbExecutor = db): Promise<T[]> {
  const result = await executor.execute(query);
  return result.rows as T[];
}

/** Every project that is not deleted: for the people who see all of them (the main consultant). */
export async function allProjectIds(executor: DbExecutor = db): Promise<string[]> {
  return (await rows<{ id: string }>(sql`SELECT id FROM projects WHERE deleted_at IS NULL`, executor)).map((row) => row.id);
}

export interface OverdueRow {
  id: string;
  reference: string;
  title: string;
  projectId: string;
  projectReference: string;
  projectName: string;
  contractor: string | null;
  dueDate: string;
  status: string;
  daysLate: number;
}

/** Issued work past its due date and not yet closed, most late first. Drafts, completed and withdrawn instructions are never overdue. */
export function overdue(projectIds: string[], today: string, executor: DbExecutor = db): Promise<OverdueRow[]> {
  if (projectIds.length === 0) return Promise.resolve([]);
  return rows<OverdueRow>(
    sql`
      SELECT i.id, i.reference, i.title, i.project_id AS "projectId", p.reference AS "projectReference", p.name AS "projectName",
             o.name AS contractor, i.due_date::text AS "dueDate", i.status, (${today}::date - i.due_date)::int AS "daysLate"
      FROM instructions i
      JOIN projects p ON p.id = i.project_id
      LEFT JOIN project_organisations po ON po.id = i.assigned_project_organisation_id
      LEFT JOIN organisations o ON o.id = po.organisation_id
      WHERE i.project_id IN (${ids(projectIds)}) AND i.deleted_at IS NULL
        AND i.status NOT IN ('draft', 'completed', 'withdrawn') AND i.due_date < ${today}::date
      ORDER BY "daysLate" DESC, i.reference`,
    executor,
  );
}

export interface ContractorRow {
  contractor: string;
  issued: number;
  medianHoursToAcknowledge: number | null;
  medianHoursToSubmit: number | null;
}

/** Per contractor, for instructions issued in the month: how many, and the median time from issue to acknowledgement and to first submission. */
export function contractorTimes(projectIds: string[], from: Date, to: Date, executor: DbExecutor = db): Promise<ContractorRow[]> {
  if (projectIds.length === 0) return Promise.resolve([]);
  return rows<ContractorRow>(
    sql`
      WITH firsts AS (
        SELECT entity_id,
               min(occurred_at) FILTER (WHERE action = 'instruction.acknowledged') AS acknowledged,
               min(occurred_at) FILTER (WHERE action = 'instruction.submitted_for_verification') AS submitted
        FROM audit_logs
        WHERE entity_type = 'instruction' AND project_id IN (${ids(projectIds)})
        GROUP BY entity_id
      )
      SELECT COALESCE(o.name, 'Unassigned') AS contractor, count(*)::int AS issued,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (f.acknowledged - i.issued_at)) / 3600) AS "medianHoursToAcknowledge",
             percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (f.submitted - i.issued_at)) / 3600) AS "medianHoursToSubmit"
      FROM instructions i
      LEFT JOIN firsts f ON f.entity_id = i.id
      LEFT JOIN project_organisations po ON po.id = i.assigned_project_organisation_id
      LEFT JOIN organisations o ON o.id = po.organisation_id
      WHERE i.project_id IN (${ids(projectIds)}) AND i.deleted_at IS NULL AND i.issued_at >= ${at(from)} AND i.issued_at < ${at(to)}
      GROUP BY COALESCE(o.name, 'Unassigned')`,
    executor,
  );
}

/** Per contractor: issued instructions they have not yet acknowledged (now, whenever they were issued). */
export function unacknowledgedNow(projectIds: string[], executor: DbExecutor = db): Promise<{ contractor: string; n: number }[]> {
  if (projectIds.length === 0) return Promise.resolve([]);
  return rows(
    sql`
      SELECT COALESCE(o.name, 'Unassigned') AS contractor, count(*)::int AS n
      FROM instructions i
      LEFT JOIN project_organisations po ON po.id = i.assigned_project_organisation_id
      LEFT JOIN organisations o ON o.id = po.organisation_id
      WHERE i.project_id IN (${ids(projectIds)}) AND i.deleted_at IS NULL AND i.status = 'issued'
      GROUP BY COALESCE(o.name, 'Unassigned')`,
    executor,
  );
}

/** Per contractor: work a verifier sent back to them during the month. */
export function sentBackByContractor(projectIds: string[], from: Date, to: Date, executor: DbExecutor = db): Promise<{ contractor: string; n: number }[]> {
  if (projectIds.length === 0) return Promise.resolve([]);
  return rows(
    sql`
      SELECT COALESCE(o.name, 'Unassigned') AS contractor, count(*)::int AS n
      FROM audit_logs a
      JOIN instructions i ON i.id = a.entity_id
      LEFT JOIN project_organisations po ON po.id = i.assigned_project_organisation_id
      LEFT JOIN organisations o ON o.id = po.organisation_id
      WHERE a.entity_type = 'instruction' AND a.action IN ('instruction.in_progress', 'instruction.acknowledged')
        AND a.previous_value ->> 'status' IN ('submitted_for_verification', 'site_verified')
        AND a.project_id IN (${ids(projectIds)}) AND a.occurred_at >= ${at(from)} AND a.occurred_at < ${at(to)}
      GROUP BY COALESCE(o.name, 'Unassigned')`,
    executor,
  );
}

export interface WaitingRow {
  id: string;
  reference: string;
  title: string;
  projectId: string;
  projectReference: string;
  projectName: string;
  contractor: string | null;
  status: 'submitted_for_verification' | 'site_verified';
  since: Date;
}

/** Work waiting to be verified right now, and since when (the last time it entered that status). */
export function waitingForVerification(projectIds: string[], executor: DbExecutor = db): Promise<WaitingRow[]> {
  if (projectIds.length === 0) return Promise.resolve([]);
  return rows<WaitingRow>(
    sql`
      SELECT i.id, i.reference, i.title, i.project_id AS "projectId", p.reference AS "projectReference", p.name AS "projectName",
             o.name AS contractor, i.status,
             COALESCE((SELECT max(a.occurred_at) FROM audit_logs a WHERE a.entity_type = 'instruction' AND a.entity_id = i.id AND a.action = 'instruction.' || i.status), i.updated_at) AS since
      FROM instructions i
      JOIN projects p ON p.id = i.project_id
      LEFT JOIN project_organisations po ON po.id = i.assigned_project_organisation_id
      LEFT JOIN organisations o ON o.id = po.organisation_id
      WHERE i.project_id IN (${ids(projectIds)}) AND i.deleted_at IS NULL AND i.status IN ('submitted_for_verification', 'site_verified')`,
    executor,
  );
}

/**
 * The median hours a verification step took, for steps that ended in the month: from the last time the instruction entered `entryAction`
 * to the `exitAction` that ended it. `fromStatus` (optional) limits the exits to those that left a given status.
 */
export async function medianStepHours(
  projectIds: string[],
  step: { entryAction: string; exitAction: string; fromStatus?: string },
  from: Date,
  to: Date,
  executor: DbExecutor = db,
): Promise<{ hours: number | null; n: number }> {
  if (projectIds.length === 0) return { hours: null, n: 0 };
  const [row] = await rows<{ hours: number | null; n: number }>(
    sql`
      SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (a.occurred_at - s.entered)) / 3600) AS hours, count(*)::int AS n
      FROM audit_logs a
      JOIN LATERAL (
        SELECT max(b.occurred_at) AS entered FROM audit_logs b
        WHERE b.entity_type = 'instruction' AND b.entity_id = a.entity_id AND b.action = ${step.entryAction} AND b.occurred_at <= a.occurred_at
      ) s ON s.entered IS NOT NULL
      WHERE a.entity_type = 'instruction' AND a.action = ${step.exitAction}
        ${step.fromStatus ? sql`AND a.previous_value ->> 'status' = ${step.fromStatus}` : sql``}
        AND a.project_id IN (${ids(projectIds)}) AND a.occurred_at >= ${at(from)} AND a.occurred_at < ${at(to)}`,
    executor,
  );
  return { hours: row?.hours ?? null, n: row?.n ?? 0 };
}

export interface MonthlyRow {
  projectId: string;
  reference: string;
  name: string;
  issued: number;
  closed: number;
  sentBack: number;
  openNow: number;
  previousIssued: number;
  previousClosed: number;
}

/** Per project: what was issued, closed and sent back in the month, what is open now, and last month's issued and closed beside it. */
export function monthlyByProject(projectIds: string[], from: Date, to: Date, previousFrom: Date, executor: DbExecutor = db): Promise<MonthlyRow[]> {
  if (projectIds.length === 0) return Promise.resolve([]);
  const issued = (start: Date, end: Date) =>
    sql`(SELECT count(*) FROM instructions i WHERE i.project_id = p.id AND i.deleted_at IS NULL AND i.issued_at >= ${at(start)} AND i.issued_at < ${at(end)})::int`;
  const closed = (start: Date, end: Date) =>
    sql`(SELECT count(DISTINCT a.entity_id) FROM audit_logs a WHERE a.project_id = p.id AND a.entity_type = 'instruction' AND a.action = 'instruction.completed' AND a.occurred_at >= ${at(start)} AND a.occurred_at < ${at(end)})::int`;
  return rows<MonthlyRow>(
    sql`
      SELECT p.id AS "projectId", p.reference, p.name,
             ${issued(from, to)} AS issued,
             ${closed(from, to)} AS closed,
             (SELECT count(*) FROM audit_logs a WHERE a.project_id = p.id AND a.entity_type = 'instruction' AND a.action IN ('instruction.in_progress', 'instruction.acknowledged')
                AND a.previous_value ->> 'status' IN ('submitted_for_verification', 'site_verified') AND a.occurred_at >= ${at(from)} AND a.occurred_at < ${at(to)})::int AS "sentBack",
             (SELECT count(*) FROM instructions i WHERE i.project_id = p.id AND i.deleted_at IS NULL AND i.status NOT IN ('draft', 'completed', 'withdrawn'))::int AS "openNow",
             ${issued(previousFrom, from)} AS "previousIssued",
             ${closed(previousFrom, from)} AS "previousClosed"
      FROM projects p
      WHERE p.id IN (${ids(projectIds)}) AND p.deleted_at IS NULL
      ORDER BY p.reference`,
    executor,
  );
}
