import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import { isEmailEnabled } from '../settings/index.js';
import * as repo from './admin.repository.js';

const DAY = 86_400_000;
export const STALE_INVITE_DAYS = 7;

/** One look at how the platform is doing, and what needs the administrator's attention. Read-only. */
export async function overview(now: Date = new Date()) {
  const [users, staleInvites, locked, projects, organisations, noManager, noClerk, emails, activity, emailOn] = await Promise.all([
    repo.userCounts(now),
    repo.staleInvites(new Date(now.getTime() - STALE_INVITE_DAYS * DAY)),
    repo.lockedUsers(now),
    repo.projectCounts(),
    repo.organisationCounts(),
    repo.activeProjectsWithout('project_manager'),
    repo.activeProjectsWithout('clerk_of_works'),
    repo.emailCounts(new Date(now.getTime() - DAY)),
    repo.recentActivity(15),
    isEmailEnabled(),
  ]);

  return {
    generatedAt: now.toISOString(),
    people: { ...users.byStatus, locked: users.locked },
    projects,
    organisations,
    email: { enabled: emailOn, waiting: emails.waiting, last24h: emails.last24h },
    attention: {
      staleInvites: staleInvites.map((u) => ({ ...u, invitedAt: u.invitedAt.toISOString() })),
      lockedAccounts: locked.map((u) => ({ ...u, lockedUntil: u.lockedUntil?.toISOString() ?? null })),
      failedEmails: emails.last24h['failed'] ?? 0,
      projectsWithoutManager: noManager,
      projectsWithoutClerk: noClerk,
    },
    activity: activity.map((a) => ({ ...a, occurredAt: a.occurredAt.toISOString() })),
    staleInviteDays: STALE_INVITE_DAYS,
  };
}

export async function projectsTable(now: Date = new Date()) {
  const rows = await repo.allProjects(now.toISOString().slice(0, 10));
  return rows.map((row) => ({ ...row, needsManager: row.status === 'active' && !row.managerName }));
}

export async function emailLog(query: { status?: string | undefined; limit: number; offset: number }) {
  const { rows, total, byStatus } = await repo.listEmails({ status: query.status }, { limit: query.limit, offset: query.offset });
  return { items: rows, total, byStatus };
}

/** A failed email goes back in the queue. It is sent when email is on, like any other. */
export async function retryEmail(actor: AuthContext, id: string, meta: { requestId: string }) {
  const delivery = await repo.findDelivery(id);
  if (!delivery) throw new NotFoundError('Email not found');
  if (delivery.status !== 'failed') throw new ConflictError('Only an email that failed can be tried again');
  await withTransaction(async (tx) => {
    if (!(await repo.requeueDelivery(id, new Date(), tx))) throw new ConflictError('Only an email that failed can be tried again');
    await recordAudit(tx, { actorUserId: actor.userId, action: 'email.retry_requested', entityType: 'notification_delivery', entityId: id, previousValue: { status: 'failed', attempts: delivery.attempts }, newValue: { status: 'pending' }, requestId: meta.requestId });
  });
}
