import type { AlertRuleKey } from '../../shared/constants/database.js';

/** Who an alert goes to. The sweep works the people out from the instruction. */
export type AlertAudience = 'issuer_and_manager' | 'verifier' | 'manager';

export interface AlertRuleText {
  audience: AlertAudience;
  /** The name a person sees when muting it. */
  label: string;
  title: (reference: string) => string;
}

// What each alert says. Edit here to change the words; the numbers (hours and days) are the administrator's, in the settings.
export const ALERT_RULES: Record<AlertRuleKey, AlertRuleText> = {
  unacknowledged: { audience: 'issuer_and_manager', label: 'Not seen by the contractor', title: (r) => `${r} has not been seen by the contractor` },
  due_soon: { audience: 'issuer_and_manager', label: 'Due soon', title: (r) => `${r} is due soon` },
  overdue: { audience: 'issuer_and_manager', label: 'Overdue', title: (r) => `${r} is overdue` },
  verification_waiting: { audience: 'verifier', label: 'Waiting for verification', title: (r) => `${r} is waiting for verification` },
  question_unanswered: { audience: 'issuer_and_manager', label: 'Question not answered', title: (r) => `${r}: a question is waiting for an answer` },
};

export const ALERT_EVENT = (key: AlertRuleKey) => `alert.${key}`;
export const SUMMARY_EVENT = 'alert.summary';
