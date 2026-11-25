import { logger } from '../../config/logger.js';
import { withTransaction } from '../../database/transaction.js';
import { ALERT_RULE_KEYS, type AlertRuleKey } from '../../shared/constants/database.js';
import { createAlertNotification } from '../notifications/index.js';
import { getAlertSettings, isEmailEnabled, type AlertSettings } from '../settings/index.js';
import { ALERT_EVENT, ALERT_RULES, SUMMARY_EVENT } from './alerts.rules.js';
import * as repo from './alerts.repository.js';
import { addDays, dayText, daysBetween, isQuiet, nairobi, nairobiDayStart, toMinutes } from './alerts.time.js';

const SECOND_ALERT_NOTE = 'Open it to see what has happened.';

function wording(rule: AlertRuleKey, c: repo.Candidate, today: string): string {
  const what = `${c.title}`;
  switch (rule) {
    case 'unacknowledged':
      return `${what}. No contractor representative has opened it yet.`;
    case 'due_soon':
      return `${what}. Due ${c.dueDate ? dayText(c.dueDate) : 'soon'}, and the work has not been sent for checking.`;
    case 'overdue': {
      const late = c.dueDate ? daysBetween(c.dueDate, today) : 0;
      return `${what}. It was due ${c.dueDate ? dayText(c.dueDate) : ''}, ${late} day${late === 1 ? '' : 's'} ago.`;
    }
    case 'verification_waiting':
      return `${what}. The work has been sent for checking and nobody has acted on it yet.`;
    case 'question_unanswered':
      return `${c.text ? `“${c.text.length > 140 ? `${c.text.slice(0, 140)}…` : c.text}”` : what} ${SECOND_ALERT_NOTE}`;
  }
}

/** The people an alert goes to. Contractors are never alerted: the team reminds them with a prepared email. */
async function audienceFor(rule: AlertRuleKey, c: repo.Candidate): Promise<string[]> {
  const kind = ALERT_RULES[rule].audience;
  let ids: string[];
  if (kind === 'issuer_and_manager') {
    ids = [c.issuerId, ...(await repo.activeWithRole(c.projectId, 'project_manager'))];
  } else if (c.status === 'site_verified') {
    ids = await repo.activeWithRole(c.projectId, 'project_manager');
  } else {
    const cow = await repo.activeWithRole(c.projectId, 'clerk_of_works');
    ids = cow.length > 0 ? cow : await repo.activeWithRole(c.projectId, 'project_manager');
  }
  return repo.stillActiveOnProject(c.projectId, [...new Set(ids)]);
}

/** Looks for work that needs a nudge and tells the right people, each alert once. Returns how many alerts it sent. */
export async function sweep(now = new Date()): Promise<number> {
  const settings = await getAlertSettings();
  if (!settings.enabled || isQuiet(now, settings)) return 0;
  const today = nairobi(now).date;
  let sent = 0;
  for (const rule of ALERT_RULE_KEYS) {
    const setting = settings.rules[rule];
    if (!setting.enabled) continue;
    const found = await repo.findCandidates(rule, setting.value, now, today, (days) => addDays(today, days));
    for (const { candidate } of found) {
      const occurrence = rule === 'overdue' && candidate.dueDate ? Math.floor((daysBetween(candidate.dueDate, today) - 1) / setting.value) : 0;
      const people = await audienceFor(rule, candidate);
      const preferences = await repo.preferencesFor(people);
      for (const userId of people) {
        const preference = preferences.get(userId);
        if (preference?.mutedRules.includes(rule)) continue;
        // Snoozed people are skipped without a note in the log, so the alert still comes when the snooze ends.
        if (preference?.snoozedUntil && preference.snoozedUntil > now) continue;
        const delivery = preference?.delivery ?? 'summary';
        const created = await withTransaction(async (tx) => {
          const fresh = await repo.logAlert({ ruleKey: rule, subjectId: candidate.subjectId, userId, occurrence, projectId: candidate.projectId }, tx);
          if (!fresh) return false;
          await createAlertNotification(tx, {
            userId,
            projectId: candidate.projectId,
            event: ALERT_EVENT(rule),
            entityType: 'instruction',
            entityId: candidate.instructionId,
            title: ALERT_RULES[rule].title(candidate.reference),
            body: wording(rule, candidate, today),
            emailNow: delivery === 'each',
          });
          return true;
        });
        if (created) sent += 1;
      }
    }
  }
  return sent;
}

function summaryBody(items: repo.SummaryItem[]): { title: string; body: string; projectId: string } {
  const lines: string[] = [];
  const byProject = new Map<string, repo.SummaryItem[]>();
  for (const item of items) byProject.set(item.projectReference, [...(byProject.get(item.projectReference) ?? []), item]);
  for (const [reference, list] of byProject) {
    lines.push(reference);
    for (const item of list) lines.push(`  • ${item.title}${item.body ? `: ${item.body}` : ''}`);
    lines.push('');
  }
  return { title: `${items.length} thing${items.length === 1 ? '' : 's'} need${items.length === 1 ? 's' : ''} your attention`, body: lines.join('\n').trim(), projectId: items[0]!.projectId };
}

/** One email each morning to people on the summary, covering the alerts since their last one. Nothing is sent when there is nothing to say. */
export async function sendMorningSummaries(now = new Date(), settings?: AlertSettings): Promise<number> {
  const config = settings ?? (await getAlertSettings());
  if (!config.enabled || !config.summary.enabled) return 0;
  const clock = nairobi(now);
  if (clock.minutes < toMinutes(config.summary.time) || config.quietDays.includes(clock.weekday)) return 0;
  const dayStart = nairobiDayStart(now);
  const emailOn = await isEmailEnabled();
  // Daily people get one when there was none today; weekly people (the default) when the last was a week ago or more.
  const WEEK = 7 * 86_400_000;
  const recipients = (await repo.summaryRecipients()).filter((r) => (r.frequency === 'daily' ? !r.lastSummaryAt || r.lastSummaryAt < dayStart : !r.lastSummaryAt || r.lastSummaryAt.getTime() <= dayStart.getTime() - WEEK + 86_400_000));
  if (recipients.length === 0) return 0;
  const firstWindow = (r: (typeof recipients)[number]) => new Date(dayStart.getTime() - (r.frequency === 'daily' ? 86_400_000 : WEEK));
  const earliest = new Date(Math.min(...recipients.map((r) => (r.lastSummaryAt ?? firstWindow(r)).getTime())));
  const items = await repo.alertsSince(recipients.map((r) => r.userId), earliest);
  let sent = 0;
  for (const recipient of recipients) {
    const since = recipient.lastSummaryAt ?? firstWindow(recipient);
    const mine = items.filter((i) => i.userId === recipient.userId && i.createdAt > since);
    await withTransaction(async (tx) => {
      await repo.savePreference(recipient.userId, { lastSummaryAt: now }, tx);
      if (mine.length === 0 || !emailOn) return;
      const text = summaryBody(mine);
      await createAlertNotification(tx, { userId: recipient.userId, projectId: text.projectId, event: SUMMARY_EVENT, entityType: 'project', entityId: text.projectId, title: text.title, body: text.body, emailNow: true, alreadyRead: true });
      sent += 1;
    });
  }
  return sent;
}

/** Looks for alerts every ten minutes, for as long as the API runs. Returns a function that stops it. */
export function startAlertSweep(intervalMs = 600_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    (async () => {
      await sweep();
      await sendMorningSummaries();
    })()
      .catch((error: unknown) => logger.error({ err: error }, 'The alert sweep failed'))
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
