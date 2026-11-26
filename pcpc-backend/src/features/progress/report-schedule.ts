/**
 * Every Monday each project with a clerk of works asks for that week's report (Monday to Saturday, due Saturday), so nobody has to
 * remember to. It stands in the project manager's name, appears under "Waiting on you" for the clerk, and is created once per week
 * however often this runs. The project manager can still ask for a special report by hand.
 */
import { logger } from '../../config/logger.js';
import { withTransaction } from '../../database/transaction.js';
import { recordAudit } from '../audit-logs/index.js';
import { notifyReport } from '../notifications/index.js';
import { addDays } from './progress.calc.js';
import * as repo from './progress.repository.js';
import { requestNotice } from './report-notices.js';

const NAIROBI_OFFSET_MS = 3 * 60 * 60 * 1000;

/** The date in Nairobi, and whether it is a Monday there. */
export function nairobiDay(now: Date): { date: string; isMonday: boolean } {
  const local = new Date(now.getTime() + NAIROBI_OFFSET_MS);
  return { date: local.toISOString().slice(0, 10), isMonday: local.getUTCDay() === 1 };
}

/** Creates this week's request where it is missing. Returns how many were created. Does nothing except on a Monday. */
export async function createWeeklyRequests(now = new Date()): Promise<number> {
  const today = nairobiDay(now);
  if (!today.isMonday) return 0;
  const periodEnd = addDays(today.date, 5);
  let created = 0;
  for (const { projectId, managerId } of await repo.projectsNeedingWeeklyRequest()) {
    if (await repo.weeklyRequestExists(projectId, today.date)) continue;
    await withTransaction(async (tx) => {
      const request = await repo.insertRequest(
        { projectId, requestedFromRole: 'clerk_of_works', kind: 'weekly', periodStart: today.date, periodEnd, dueDate: periodEnd, note: 'Asked for automatically every Monday.', createdBy: managerId },
        tx,
      );
      await recordAudit(tx, { actorUserId: managerId, action: 'report_request.created', entityType: 'report_request', entityId: request.id, projectId, newValue: { kind: 'weekly', periodStart: today.date, automatic: true }, requestId: 'system:monday-request' });
      await notifyReport(tx, requestNotice(request, managerId, projectId));
    });
    created += 1;
  }
  return created;
}

/** Looks every hour, for as long as the API runs. Returns a function that stops it. */
export function startWeeklyRequestSweep(intervalMs = 3_600_000): () => void {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    createWeeklyRequests()
      .catch((error: unknown) => logger.error({ err: error }, 'The Monday report request failed'))
      .finally(() => {
        running = false;
      });
  };
  const timer = setInterval(run, intervalMs);
  timer.unref();
  setTimeout(run, 30_000).unref();
  return () => clearInterval(timer);
}
