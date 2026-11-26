import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { withTransaction } from '../../database/transaction.js';
import { availableProviders, getEmailSender, type EmailSender } from '../../infrastructure/email/index.js';
import { buildEmail, linkFor } from './notifications.email.js';
import { threadHeaders } from './notifications.thread.js';
import { isEmailEnabled } from '../settings/index.js';
import * as repo from './notifications.repository.js';

/** After the first try fails, wait this long before each retry; when these run out the email is marked failed. */
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 12 * 3_600_000] as const;
/** How long a worker may hold an email before another may take it (it covers a slow send and a worker that died). */
export const LEASE_MS = 5 * 60_000;
const BATCH = 20;

/** Where links in emails point: APP_BASE_URL, else the web app's own address (the first of CORS_ORIGINS). */
export const appBaseUrl = (): string => (env.APP_BASE_URL ?? env.CORS_ORIGINS[0] ?? 'http://localhost:3000').replace(/\/+$/, '');

/**
 * Gives a person who has never signed in a link that opens the record without a password, or null when the person is not one to reach that
 * way (their email is then skipped as before). Handed in by the server, so this feature does not depend on how links are made.
 */
export type EmailLinkProvider = (input: {
  deliveryId: string;
  userId: string;
  userStatus: string;
  roleKey: string | null;
  projectId: string;
  entityType: string;
  entityId: string;
}) => Promise<string | null>;

export interface DeliveryCounts {
  sent: number;
  skipped: number;
  retrying: number;
  failed: number;
}

/**
 * Sends the emails that are due. Safe to run from several places at once. A failure to send never touches the notification or the
 * change that caused it: it is recorded on the email's own row and tried again later.
 */
export async function deliverDue(sender: EmailSender, options: { now?: Date; baseUrl?: string; linkProvider?: EmailLinkProvider } = {}): Promise<DeliveryCounts> {
  const now = options.now ?? new Date();
  const baseUrl = options.baseUrl ?? appBaseUrl();
  const counts: DeliveryCounts = { sent: 0, skipped: 0, retrying: 0, failed: 0 };

  // The administrator's master switch. While it is off nothing is sent or claimed; emails already waiting are kept and go out when it is turned on.
  if (!(await isEmailEnabled())) return counts;

  const ids = await withTransaction((tx) => repo.claimDue(now, BATCH, LEASE_MS, tx));
  for (const row of await repo.loadForSend(ids)) {
    try {
      // The person may have left the project, or been disabled, since the email was queued.
      const gone = row.roleKey === null;
      // Someone who was invited but has never signed in is still reached when the record can be opened from the email itself.
      const token = row.userStatus === 'invited' && !gone && options.linkProvider ? await options.linkProvider({ deliveryId: row.id, userId: row.userId, userStatus: row.userStatus, roleKey: row.roleKey, projectId: row.projectId, entityType: row.entityType, entityId: row.entityId }) : null;
      if ((row.userStatus !== 'active' && token === null) || gone) {
        await repo.markSkipped(row.id, row.userStatus !== 'active' ? 'The person is not an active user' : 'The person is no longer on the project', now);
        counts.skipped++;
        continue;
      }
      // The person's own choice of how their project emails are grouped in their mail app.
      const thread = threadHeaders({
        // A report email stands alone: it is not a part of the Site Instruction Book's conversation.
        mode: row.entityType === 'progress_report' || row.entityType === 'report_request' ? 'separate' : await repo.threadModeOf(row.userId),
        deliveryId: row.id,
        projectId: row.projectId,
        projectLabel: `${row.projectReference} ${row.projectName}`,
        inspection: await repo.inspectionOf(row.entityType, row.entityId),
        baseUrl,
      });
      const email = buildEmail({
        ...(thread.subject ? { subject: thread.subject } : {}),
        recipientName: row.fullName,
        projectName: row.projectName,
        projectReference: row.projectReference,
        title: row.title,
        body: row.body,
        link: token ? `${baseUrl}/l/${token}` : linkFor(baseUrl, row),
        ...(token ? { emailOnly: true } : { settingsLink: `${baseUrl}/account` }),
      });
      // A reply to a project's email goes to that project's project manager (not to the person themselves); when there is none, the administrator's fallback applies.
      const replyTo = await repo.projectManagerEmail(row.projectId, row.userId);
      const result = await sender.send({ to: row.email, toName: row.fullName, ...email, messageId: thread.messageId, ...(thread.inReplyTo ? { inReplyTo: thread.inReplyTo, references: thread.references ?? [] } : {}), ...(replyTo ? { replyTo } : {}) });
      const attempts = row.attempts + 1;
      if (result.kind === 'sent') {
        await repo.markSent(row.id, attempts, result.messageId, now);
        counts.sent++;
      } else if (result.kind === 'skipped') {
        await repo.markSkipped(row.id, result.reason, now);
        counts.skipped++;
      } else if (result.retry && attempts <= RETRY_DELAYS_MS.length) {
        await repo.markRetry(row.id, attempts, new Date(now.getTime() + RETRY_DELAYS_MS[attempts - 1]!), result.reason);
        counts.retrying++;
      } else {
        await repo.markFailed(row.id, attempts, result.reason);
        counts.failed++;
      }
    } catch (error) {
      // One bad row must not stop the others; it stays leased and comes round again.
      logger.error({ err: error, deliveryId: row.id }, 'Sending one email failed unexpectedly');
    }
  }
  return counts;
}

/** Checks for due emails every few seconds, for as long as the API runs. Returns a function that stops it. */
export function startDeliveryWorker(intervalMs = 5_000, options: { linkProvider?: EmailLinkProvider } = {}): () => void {
  const sender = getEmailSender();
  const available = availableProviders();
  logger.info({ available }, available.google || available.mailgun ? 'Email delivery started' : 'Email delivery started in log-only mode: nothing will be sent');
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    deliverDue(sender, options)
      .catch((error: unknown) => logger.error({ err: error }, 'Email delivery pass failed'))
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
