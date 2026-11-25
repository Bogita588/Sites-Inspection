import { ALERT_RULE_KEYS } from '../../shared/constants/database.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { getAlertSettings } from '../settings/index.js';
import { ALERT_RULES } from './alerts.rules.js';
import * as repo from './alerts.repository.js';
import type { PreferencesInput } from './alerts.validation.js';

/** What the person has chosen, with the list of alerts they can mute and what the platform currently has switched off. */
export async function getPreferences(actor: AuthContext) {
  const [preference] = [(await repo.preferencesFor([actor.userId])).get(actor.userId)];
  const settings = await getAlertSettings();
  const snoozed = preference?.snoozedUntil && preference.snoozedUntil > new Date() ? preference.snoozedUntil : null;
  return {
    delivery: preference?.delivery ?? 'summary',
    summaryFrequency: preference?.summaryFrequency ?? 'weekly',
    mutedRules: preference?.mutedRules ?? [],
    snoozedUntil: snoozed,
    platformAlertsOn: settings.enabled,
    rules: ALERT_RULES_LIST.map((key) => ({ key, label: ALERT_RULES[key].label, platformOn: settings.rules[key].enabled })),
  };
}
const ALERT_RULES_LIST = ALERT_RULE_KEYS;

export async function savePreferences(actor: AuthContext, input: PreferencesInput) {
  const values: Parameters<typeof repo.savePreference>[1] = {};
  if (input.delivery) values.delivery = input.delivery;
  if (input.summaryFrequency) values.summaryFrequency = input.summaryFrequency;
  if (input.mutedRules) values.mutedRules = [...new Set(input.mutedRules)];
  if (input.snoozeDays !== undefined) values.snoozedUntil = input.snoozeDays === 0 ? null : new Date(Date.now() + input.snoozeDays * 86_400_000);
  await repo.savePreference(actor.userId, values);
  return getPreferences(actor);
}
