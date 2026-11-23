import { withTransaction } from '../../database/transaction.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import * as repo from './settings.repository.js';
import { getEmailSender } from '../../infrastructure/email/index.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ALERT_DEFAULTS, applyUpdate, withDefaults, type AlertSettings, type UpdateAlertsInput } from './settings.alerts.js';
import type { UpdateEmailInput } from './settings.validation.js';

export interface RequestMeta {
  requestId: string;
}

const EMAIL_KEY = 'email_enabled';
// The audit trail needs an entity id for every entry. System settings are one "entity", with this fixed id.
export const SETTINGS_ENTITY_ID = '00000000-0000-7000-8000-000000000001';

/** Email is OFF until an administrator turns it on, so nothing is sent by accident. */
export async function isEmailEnabled(): Promise<boolean> {
  const row = await repo.findSetting(EMAIL_KEY);
  return row?.value === true;
}

export async function getSettings() {
  const row = await repo.findSetting(EMAIL_KEY);
  return { email: { enabled: row?.value === true, updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null } };
}

export async function setEmailEnabled(actor: AuthContext, input: UpdateEmailInput, meta: RequestMeta) {
  const before = await repo.findSetting(EMAIL_KEY);
  const wasEnabled = before?.value === true;

  await withTransaction(async (tx) => {
    await repo.upsertSetting(EMAIL_KEY, input.enabled, actor.userId, tx);
    // Audited even when the value did not change: someone pressed the switch.
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'settings.email_changed',
      entityType: 'settings',
      entityId: SETTINGS_ENTITY_ID,
      previousValue: { enabled: wasEnabled },
      newValue: { enabled: input.enabled },
      requestId: meta.requestId,
    });
  });
  return getSettings();
}

const ALERTS_KEY = 'alerts';

/** The alert switches and numbers, with defaults for anything never set. */
export async function getAlertSettings(): Promise<AlertSettings> {
  return withDefaults((await repo.findSetting(ALERTS_KEY))?.value);
}

export async function updateAlertSettings(actor: AuthContext, patch: UpdateAlertsInput, meta: RequestMeta): Promise<AlertSettings> {
  const before = await getAlertSettings();
  const after = applyUpdate(before, patch);
  await withTransaction(async (tx) => {
    await repo.upsertSetting(ALERTS_KEY, after, actor.userId, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'settings.alerts_changed', entityType: 'settings', entityId: SETTINGS_ENTITY_ID, previousValue: before, newValue: after, requestId: meta.requestId });
  });
  return after;
}

export async function resetAlertSettings(actor: AuthContext, meta: RequestMeta): Promise<AlertSettings> {
  const before = await getAlertSettings();
  await withTransaction(async (tx) => {
    await repo.upsertSetting(ALERTS_KEY, ALERT_DEFAULTS, actor.userId, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'settings.alerts_reset', entityType: 'settings', entityId: SETTINGS_ENTITY_ID, previousValue: before, newValue: ALERT_DEFAULTS, requestId: meta.requestId });
  });
  return ALERT_DEFAULTS;
}

/** Sends one email to the administrator, to show that mail works. It refuses while email is switched off, so the switch means what it says. */
export async function sendTestEmail(actor: AuthContext): Promise<{ sentTo: string; mode: string }> {
  if (!(await isEmailEnabled())) throw new ConflictError('Email is switched off. Turn it on first, then send the test.');
  const sender = getEmailSender();
  const result = await sender.send({
    to: actor.email,
    toName: actor.fullName,
    subject: 'Test email from Pleng Project Control',
    text: 'This is a test. If you can read it, email from the platform is working.',
    html: '<p>This is a test. If you can read it, email from the platform is working.</p>',
  });
  if (result.kind === 'skipped') throw new ConflictError(`The platform is not set up to send email yet (${result.reason}).`);
  if (result.kind !== 'sent') throw new ConflictError('The mail service did not accept the test email. Check the mail settings and try again.');
  return { sentTo: actor.email, mode: sender.mode };
}
