import { z } from 'zod';
import { ALERT_RULE_KEYS, type AlertRuleKey } from '../../shared/constants/database.js';

// The platform's alert switches and numbers, kept as one setting. Every field has a default, so a fresh install alerts sensibly
// and the administrator only changes what they want changed.

/** What each alert's number means. The unit is fixed per alert so the page can say it in words. */
export const ALERT_UNITS: Record<AlertRuleKey, 'hours' | 'days'> = {
  unacknowledged: 'hours',
  due_soon: 'days',
  overdue: 'days',
  verification_waiting: 'hours',
  question_unanswered: 'hours',
};

export interface AlertRuleSetting {
  enabled: boolean;
  /** Hours or days, by alert (see ALERT_UNITS). For "overdue" it is how many days apart the reminders are. */
  value: number;
}

export interface AlertSettings {
  enabled: boolean;
  rules: Record<AlertRuleKey, AlertRuleSetting>;
  /** Nairobi time, 24-hour "HH:MM". No alerts are produced from `from` until `to`. */
  quietHours: { from: string; to: string };
  /** 0 = Sunday ... 6 = Saturday. No alerts on these days. */
  quietDays: number[];
  summary: { enabled: boolean; time: string };
  /** The chase after an email to the contractor was prepared and never confirmed as sent (Drop C). */
  unconfirmedReminder: { enabled: boolean; hours: number };
}

export const ALERT_DEFAULTS: AlertSettings = {
  enabled: true,
  rules: {
    unacknowledged: { enabled: true, value: 24 },
    due_soon: { enabled: true, value: 2 },
    overdue: { enabled: true, value: 7 },
    verification_waiting: { enabled: true, value: 48 },
    question_unanswered: { enabled: true, value: 24 },
  },
  quietHours: { from: '19:00', to: '07:00' },
  quietDays: [],
  summary: { enabled: true, time: '07:00' },
  unconfirmedReminder: { enabled: true, hours: 24 },
};

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 07:00');
const ruleValue = (key: AlertRuleKey) => (ALERT_UNITS[key] === 'hours' ? z.number().int().min(1).max(168) : z.number().int().min(1).max(30));
const rulePatch = (key: AlertRuleKey) => z.object({ enabled: z.boolean().optional(), value: ruleValue(key).optional() }).strict();

/** What the administrator may send: any part of the settings. */
export const updateAlertsBody = z
  .object({
    enabled: z.boolean(),
    rules: z.object(Object.fromEntries(ALERT_RULE_KEYS.map((key) => [key, rulePatch(key).optional()]))).strict(),
    quietHours: z.object({ from: time, to: time }).strict(),
    quietDays: z.array(z.number().int().min(0).max(6)).max(7),
    summary: z.object({ enabled: z.boolean().optional(), time: time.optional() }).strict(),
    unconfirmedReminder: z.object({ enabled: z.boolean().optional(), hours: z.number().int().min(1).max(168).optional() }).strict(),
  })
  .partial()
  .strict();
export type UpdateAlertsInput = z.infer<typeof updateAlertsBody>;

/** The saved settings over the defaults, so a missing or older value never leaves a hole. */
export function withDefaults(saved: unknown): AlertSettings {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<AlertSettings>;
  const rules = Object.fromEntries(ALERT_RULE_KEYS.map((key) => [key, { ...ALERT_DEFAULTS.rules[key], ...(s.rules?.[key] ?? {}) }])) as Record<AlertRuleKey, AlertRuleSetting>;
  return {
    enabled: s.enabled ?? ALERT_DEFAULTS.enabled,
    rules,
    quietHours: { ...ALERT_DEFAULTS.quietHours, ...(s.quietHours ?? {}) },
    quietDays: s.quietDays ?? ALERT_DEFAULTS.quietDays,
    summary: { ...ALERT_DEFAULTS.summary, ...(s.summary ?? {}) },
    unconfirmedReminder: { ...ALERT_DEFAULTS.unconfirmedReminder, ...(s.unconfirmedReminder ?? {}) },
  };
}

/** Puts a change over the current settings. */
export function applyUpdate(current: AlertSettings, patch: UpdateAlertsInput): AlertSettings {
  const rules = { ...current.rules };
  for (const key of ALERT_RULE_KEYS) rules[key] = { ...rules[key], ...(patch.rules?.[key] ?? {}) };
  return {
    enabled: patch.enabled ?? current.enabled,
    rules,
    quietHours: patch.quietHours ?? current.quietHours,
    quietDays: patch.quietDays ? [...new Set(patch.quietDays)].sort() : current.quietDays,
    summary: { ...current.summary, ...(patch.summary ?? {}) },
    unconfirmedReminder: { ...current.unconfirmedReminder, ...(patch.unconfirmedReminder ?? {}) },
  };
}
