import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';

export type AlertRuleKey = 'unacknowledged' | 'due_soon' | 'overdue' | 'verification_waiting' | 'question_unanswered';
export type AlertDelivery = 'summary' | 'each' | 'bell';

export const ALERT_RULE_KEYS: AlertRuleKey[] = ['unacknowledged', 'due_soon', 'overdue', 'verification_waiting', 'question_unanswered'];

/** What each alert is called, what its number means, and a sentence for the administrator. */
export const ALERT_RULE_INFO: Record<AlertRuleKey, { label: string; unit: 'hours' | 'days'; before: string; text: string }> = {
  unacknowledged: { label: 'Not acknowledged', unit: 'hours', before: 'After', text: 'The contractor has not acknowledged an issued instruction.' },
  due_soon: { label: 'Due soon', unit: 'days', before: 'Before the due date by', text: 'An instruction is nearly due and the work has not been sent for checking.' },
  overdue: { label: 'Overdue', unit: 'days', before: 'Repeat every', text: 'An instruction is past its due date. Told the day after, then again at this interval.' },
  verification_waiting: { label: 'Waiting for verification', unit: 'hours', before: 'After', text: 'Finished work is waiting for someone to check it.' },
  question_unanswered: { label: 'Question not answered', unit: 'hours', before: 'After', text: 'The contractor asked a question and nobody has answered.' },
};

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface AlertSettings {
  enabled: boolean;
  rules: Record<AlertRuleKey, { enabled: boolean; value: number }>;
  quietHours: { from: string; to: string };
  quietDays: number[];
  summary: { enabled: boolean; time: string };
  unconfirmedReminder: { enabled: boolean; hours: number };
}
export type AlertSettingsPatch = {
  enabled?: boolean;
  rules?: Partial<Record<AlertRuleKey, { enabled?: boolean; value?: number }>>;
  quietHours?: { from: string; to: string };
  quietDays?: number[];
  summary?: { enabled?: boolean; time?: string };
  unconfirmedReminder?: { enabled?: boolean; hours?: number };
};

const SETTINGS_KEY = ['settings', 'alerts'] as const;

export function useAlertSettings(enabled = true) {
  return useQuery({ queryKey: SETTINGS_KEY, queryFn: () => api<AlertSettings>('/settings/alerts'), enabled, staleTime: 30_000 });
}

export function useAlertSettingsActions() {
  const client = useQueryClient();
  const keep = (data: AlertSettings) => client.setQueryData(SETTINGS_KEY, data);
  const update = useMutation({ mutationFn: (patch: AlertSettingsPatch) => api<AlertSettings>('/settings/alerts', { method: 'PATCH', body: patch }), onSuccess: keep });
  const reset = useMutation({ mutationFn: () => api<AlertSettings>('/settings/alerts/reset', { method: 'POST', body: {} }), onSuccess: keep });
  const testEmail = useMutation({ mutationFn: () => api<{ sentTo: string; mode: string }>('/settings/test-email', { method: 'POST', body: {} }) });
  return { update, reset, testEmail };
}

export type SummaryFrequency = 'daily' | 'weekly';

export interface AlertPreferences {
  delivery: AlertDelivery;
  /** How often the summary email comes. Weekly unless the person chose every morning. */
  summaryFrequency: SummaryFrequency;
  mutedRules: AlertRuleKey[];
  snoozedUntil: string | null;
  platformAlertsOn: boolean;
  rules: { key: AlertRuleKey; label: string; platformOn: boolean }[];
}
const PREFS_KEY = ['alert-preferences'] as const;

export function useAlertPreferences() {
  return useQuery({ queryKey: PREFS_KEY, queryFn: () => api<AlertPreferences>('/me/alert-preferences'), staleTime: 60_000 });
}

export function useSaveAlertPreferences() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { delivery?: AlertDelivery; summaryFrequency?: SummaryFrequency; mutedRules?: AlertRuleKey[]; snoozeDays?: 0 | 1 | 3 | 7 }) => api<AlertPreferences>('/me/alert-preferences', { method: 'PUT', body }),
    onSuccess: (data) => client.setQueryData(PREFS_KEY, data),
  });
}
