'use client';

import { Switch } from '@/components/ui/Switch';
import { useAlertPreferences, useSaveAlertPreferences, type AlertDelivery, type SummaryFrequency } from '@/lib/alerts';
import { formatDateTime } from '@/lib/format';
import { useSave } from '@/lib/use-save';

const DELIVERY: { value: AlertDelivery; label: string; text: string }[] = [
  { value: 'summary', label: 'One summary email', text: 'Everything that needs attention, in one email at about 07:00. It is never sent when there is nothing to say.' },
  { value: 'each', label: 'An email for each alert', text: 'As soon as it happens, during the day.' },
  { value: 'bell', label: 'The bell only', text: 'No emails about alerts.' },
];

const FREQUENCY: { value: SummaryFrequency; label: string }[] = [
  { value: 'weekly', label: 'Once a week' },
  { value: 'daily', label: 'Every morning there is something' },
];

/** "Alerts" on My account: how the person is told, which alerts they do not want, and a pause when they are away. */
export function AlertPreferences() {
  const prefs = useAlertPreferences();
  const set = useSaveAlertPreferences();
  const save = useSave();
  const run = (body: Parameters<typeof set.mutateAsync>[0], done: string) => void save(async () => void (await set.mutateAsync(body)), done).catch(() => undefined);

  return (
    <section className="pcpc-card mt-5 max-w-xl p-4 sm:p-5" aria-labelledby="alert-prefs">
      <h2 id="alert-prefs" className="pcpc-eyebrow mb-1">Alerts</h2>
      <p className="mb-3 text-sm text-muted-foreground">Nudges when an instruction has gone quiet, is nearly due, is overdue, or is waiting for you. They always appear in the bell.</p>
      {prefs.isPending ? (
        <p className="text-sm text-muted-foreground">Loading{'…'}</p>
      ) : prefs.isError ? (
        <div className="flex items-center justify-between gap-3">
          <p role="alert" className="text-sm font-semibold text-danger">Your alert settings could not be loaded.</p>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => void prefs.refetch()}>Try again</button>
        </div>
      ) : (
        <div className="space-y-5">
          {!prefs.data.platformAlertsOn && <p className="text-sm font-semibold">An administrator has switched alerts off for everyone at the moment.</p>}
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-bold">How should I be told by email?</legend>
            {DELIVERY.map((option) => (
              <label key={option.value} className="flex min-h-11 flex-wrap items-start gap-x-3 text-sm">
                <input type="radio" name="alert-delivery" className="mt-1" checked={prefs.data.delivery === option.value} disabled={set.isPending} onChange={() => run({ delivery: option.value }, 'Saved.')} />
                <span className="font-semibold">{option.label}</span>
                <span className="basis-full pl-7 text-xs text-muted-foreground">{option.text}</span>
              </label>
            ))}
          </fieldset>
          {prefs.data.delivery === 'summary' && (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-bold">How often is the summary sent?</legend>
              {FREQUENCY.map((option) => (
                <label key={option.value} className="flex min-h-11 items-center gap-3 text-sm">
                  <input type="radio" name="summary-frequency" checked={prefs.data.summaryFrequency === option.value} disabled={set.isPending} onChange={() => run({ summaryFrequency: option.value }, 'Saved.')} />
                  <span className="font-semibold">{option.label}</span>
                </label>
              ))}
            </fieldset>
          )}
          <div>
            <h3 className="mb-1 text-sm font-bold">Which alerts do I want?</h3>
            <ul className="divide-y divide-border">
              {prefs.data.rules.map((rule) => {
                const wanted = !prefs.data.mutedRules.includes(rule.key);
                return (
                  <li key={rule.key} className="flex items-center justify-between gap-4 py-2">
                    <span className="text-sm">
                      {rule.label}
                      {!rule.platformOn && <span className="block text-xs text-muted-foreground">Switched off by an administrator</span>}
                    </span>
                    <Switch
                      on={wanted}
                      label={`Tell me: ${rule.label.toLowerCase()}`}
                      disabled={set.isPending}
                      onChange={(on) => run({ mutedRules: on ? prefs.data.mutedRules.filter((key) => key !== rule.key) : [...prefs.data.mutedRules, rule.key] }, on ? 'Switched on.' : 'Switched off.')}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-bold">Away?</h3>
            {prefs.data.snoozedUntil ? (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span>No alerts for you until {formatDateTime(prefs.data.snoozedUntil)}.</span>
                <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={set.isPending} onClick={() => run({ snoozeDays: 0 }, 'Alerts are back on.')}>Turn them back on</button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Pause my alerts">
                {([1, 3, 7] as const).map((days) => (
                  <button key={days} type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={set.isPending} onClick={() => run({ snoozeDays: days }, `No alerts for ${days} day${days === 1 ? '' : 's'}.`)}>
                    Pause for {days} day{days === 1 ? '' : 's'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
