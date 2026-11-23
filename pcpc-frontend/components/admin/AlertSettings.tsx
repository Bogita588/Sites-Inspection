'use client';

import { useState } from 'react';

import { Switch } from '@/components/ui/Switch';
import { ALERT_RULE_INFO, ALERT_RULE_KEYS, WEEKDAYS, useAlertSettings, useAlertSettingsActions, type AlertSettings as Settings } from '@/lib/alerts';
import { canDo } from '@/lib/portal';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';

const input = 'min-h-11 rounded-md border border-border bg-card px-3 text-sm';

/**
 * Administration: when the platform nudges people. Everything is changed here and saved together. A project manager can still pause one
 * project and each person can mute or snooze, but nothing a person or project chooses can turn on what is off here.
 */
export function AlertSettings() {
  const { session } = useSession();
  const mayManage = canDo(session, 'settings:manage');
  const loaded = useAlertSettings(canDo(session, 'settings:view'));
  const { update, reset, testEmail } = useAlertSettingsActions();
  const save = useSave();
  // What the administrator has typed but not saved yet; until then the saved settings show.
  const [edited, setDraft] = useState<Settings | null>(null);
  const draft = edited ?? loaded.data ?? null;
  if (!canDo(session, 'settings:view')) return null;

  const change = (patch: Partial<Settings>) => draft && setDraft({ ...draft, ...patch });
  const setRule = (key: (typeof ALERT_RULE_KEYS)[number], patch: Partial<Settings['rules'][typeof key]>) =>
    draft && setDraft({ ...draft, rules: { ...draft.rules, [key]: { ...draft.rules[key], ...patch } } });
  const dirty = Boolean(edited && loaded.data && JSON.stringify(edited) !== JSON.stringify(loaded.data));

  return (
    <section className="pcpc-card mt-5 max-w-2xl p-4 sm:p-5" aria-labelledby="alerts-heading">
      <h2 id="alerts-heading" className="pcpc-eyebrow mb-1">Alerts</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Alerts tell the PLENG team when an instruction needs a nudge. They never go to contractors directly: the team prepares a reminder email for them. Project managers can pause a project, and each person can mute or snooze, but nobody can turn on here what you have switched off.
      </p>
      {!draft ? (
        <p className="text-sm text-muted-foreground">Loading{'…'}</p>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-semibold">{draft.enabled ? 'Alerts are on' : 'Alerts are off'}</span>
            <Switch on={draft.enabled} label="Send alerts" disabled={!mayManage} onChange={(on) => change({ enabled: on })} />
          </div>

          <fieldset disabled={!mayManage || !draft.enabled} className="space-y-1 disabled:opacity-60">
            <legend className="mb-1 text-sm font-bold">Each alert</legend>
            <ul className="divide-y divide-border">
              {ALERT_RULE_KEYS.map((key) => {
                const info = ALERT_RULE_INFO[key];
                const rule = draft.rules[key];
                return (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">{info.label}</div>
                      <div className="text-xs text-muted-foreground">{info.text}</div>
                    </div>
                    <label className="flex items-center gap-2 text-xs">
                      <span>{info.before}</span>
                      <input
                        type="number"
                        min={1}
                        max={info.unit === 'hours' ? 168 : 30}
                        className={`${input} w-20`}
                        value={rule.value}
                        aria-label={`${info.label}: ${info.before.toLowerCase()} (${info.unit})`}
                        onChange={(event) => setRule(key, { value: Number(event.target.value) })}
                      />
                      <span>{info.unit}</span>
                    </label>
                    <Switch on={rule.enabled} label={`Send the ${info.label.toLowerCase()} alert`} onChange={(on) => setRule(key, { enabled: on })} />
                  </li>
                );
              })}
            </ul>
          </fieldset>

          <fieldset disabled={!mayManage} className="space-y-3">
            <legend className="mb-1 text-sm font-bold">Quiet times (Nairobi time)</legend>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                No alerts from
                <input type="time" className={input} value={draft.quietHours.from} onChange={(event) => change({ quietHours: { ...draft.quietHours, from: event.target.value } })} />
              </label>
              <label className="flex items-center gap-2">
                until
                <input type="time" className={input} value={draft.quietHours.to} onChange={(event) => change({ quietHours: { ...draft.quietHours, to: event.target.value } })} />
              </label>
            </div>
            <div className="flex flex-wrap gap-3" role="group" aria-label="Days with no alerts">
              {WEEKDAYS.map((name, day) => (
                <label key={name} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.quietDays.includes(day)}
                    onChange={(event) => change({ quietDays: event.target.checked ? [...draft.quietDays, day] : draft.quietDays.filter((entry) => entry !== day) })}
                  />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset disabled={!mayManage} className="space-y-3">
            <legend className="mb-1 text-sm font-bold">Emails about alerts</legend>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm">One morning summary email for people who chose it</span>
              <div className="flex items-center gap-2 text-sm">
                <input type="time" className={input} aria-label="Morning summary time" value={draft.summary.time} onChange={(event) => change({ summary: { ...draft.summary, time: event.target.value } })} />
                <Switch on={draft.summary.enabled} label="Send the morning summary" onChange={(on) => change({ summary: { ...draft.summary, enabled: on } })} />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm">Remind the sender when a prepared email was never confirmed as sent, after</span>
              <div className="flex items-center gap-2 text-sm">
                <input
                  type="number"
                  min={1}
                  max={168}
                  className={`${input} w-20`}
                  aria-label="Hours before the sender is reminded"
                  value={draft.unconfirmedReminder.hours}
                  onChange={(event) => change({ unconfirmedReminder: { ...draft.unconfirmedReminder, hours: Number(event.target.value) } })}
                />
                hours
                <Switch on={draft.unconfirmedReminder.enabled} label="Remind about unconfirmed emails" onChange={(on) => change({ unconfirmedReminder: { ...draft.unconfirmedReminder, enabled: on } })} />
              </div>
            </div>
          </fieldset>

          {mayManage && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="pcpc-btn pcpc-btn-primary min-h-11"
                disabled={!dirty || update.isPending}
                onClick={() => void save(async () => {
                    await update.mutateAsync(draft);
                    setDraft(null);
                  }, 'Alert settings saved.').catch(() => undefined)}
              >
                Save changes
              </button>
              <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" disabled={reset.isPending} onClick={() => void save(async () => {
                    await reset.mutateAsync();
                    setDraft(null);
                  }, 'Alert settings are back to the defaults.').catch(() => undefined)}>
                Reset to defaults
              </button>
              <button
                type="button"
                className="pcpc-btn pcpc-btn-secondary min-h-11"
                disabled={testEmail.isPending}
                onClick={() => void save(async () => void (await testEmail.mutateAsync()), 'A test email is on its way to you.').catch(() => undefined)}
              >
                Send me a test email
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
