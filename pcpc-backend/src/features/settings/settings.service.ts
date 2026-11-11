import { withTransaction } from '../../database/transaction.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import * as repo from './settings.repository.js';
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
