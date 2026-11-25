'use client';

import { useEmailPreferences, useSetThreadMode, type ThreadMode } from '@/lib/queries';
import { useSave } from '@/lib/use-save';

const OPTIONS: { value: ThreadMode; label: string; text: string }[] = [
  { value: 'inspection', label: 'One conversation per inspection', text: 'The closing email starts it, and later emails about that inspection\u2019s instructions join it. Emails about no inspection go in the project\u2019s conversation.' },
  { value: 'project', label: 'One conversation per project', text: 'Every email of a project in one conversation, with one fixed subject.' },
  { value: 'separate', label: 'Separate emails', text: 'Each email on its own, with its own subject.' },
];

/** "How my emails are grouped" on My account: how the person\u2019s mail app joins the emails PCPC sends them. */
export function EmailGrouping() {
  const prefs = useEmailPreferences();
  const set = useSetThreadMode();
  const save = useSave();

  return (
    <section className="pcpc-card mt-5 max-w-xl p-4 sm:p-5" aria-labelledby="email-grouping">
      <h2 id="email-grouping" className="pcpc-eyebrow mb-1">How my emails are grouped</h2>
      <p className="mb-3 text-sm text-muted-foreground">Your mail app can show related emails as one conversation. Choose how.</p>
      {prefs.isPending ? (
        <p className="text-sm text-muted-foreground">Loading{'\u2026'}</p>
      ) : prefs.isError ? (
        <div className="flex items-center justify-between gap-3">
          <p role="alert" className="text-sm font-semibold text-danger">Your choice could not be loaded.</p>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => void prefs.refetch()}>Try again</button>
        </div>
      ) : (
        <fieldset className="space-y-2">
          <legend className="sr-only">How my emails are grouped</legend>
          {OPTIONS.map((option) => (
            <label key={option.value} className="flex min-h-11 flex-wrap items-start gap-x-3 text-sm">
              <input type="radio" name="thread-mode" className="mt-1" checked={prefs.data.threadMode === option.value} disabled={set.isPending} onChange={() => void save(async () => void (await set.mutateAsync(option.value)), 'Saved.').catch(() => undefined)} />
              <span className="font-semibold">{option.label}</span>
              <span className="basis-full pl-7 text-xs text-muted-foreground">{option.text}</span>
            </label>
          ))}
        </fieldset>
      )}
    </section>
  );
}
