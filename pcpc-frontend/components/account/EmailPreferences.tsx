'use client';

import { useNotificationPreferences, useSetNotificationPreference } from '@/lib/queries';
import { useSave } from '@/lib/use-save';

/**
 * "Email notifications" on My account: one switch per kind of message. The bell always shows everything; these only decide what is also
 * sent to the person's email address. No saved choice means on.
 */
export function EmailPreferences({ email }: { email: string }) {
  const prefs = useNotificationPreferences();
  const set = useSetNotificationPreference();
  const save = useSave();

  return (
    <section className="pcpc-card mt-5 max-w-xl p-4 sm:p-5" aria-labelledby="mail">
      <h2 id="mail" className="pcpc-eyebrow mb-1">Email notifications</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Messages in the bell always appear. These switches decide which are also emailed to <span className="font-semibold">{email}</span>.
      </p>
      {prefs.isPending ? (
        <p className="text-sm text-muted-foreground">Loading{'…'}</p>
      ) : prefs.isError ? (
        <div className="flex items-center justify-between gap-3">
          <p role="alert" className="text-sm font-semibold text-danger">Your email settings could not be loaded.</p>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => void prefs.refetch()}>Try again</button>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {prefs.data.categories.map((item) => (
            <li key={item.category} className="flex items-center justify-between gap-4 py-3">
              <span className="text-sm font-semibold">{item.label}</span>
              <button
                type="button"
                role="switch"
                aria-checked={item.emailEnabled}
                aria-label={`Email me ${item.label.toLowerCase()}`}
                disabled={set.isPending}
                onClick={() =>
                  void save(
                    async () => void (await set.mutateAsync({ category: item.category, emailEnabled: !item.emailEnabled })),
                    item.emailEnabled ? 'Email switched off.' : 'Email switched on.',
                  ).catch(() => undefined)
                }
                className={`relative inline-flex h-7 min-h-11 w-12 shrink-0 items-center rounded-full border border-border transition-colors disabled:opacity-60 ${item.emailEnabled ? 'bg-primary' : 'bg-muted'}`}
              >
                <span className={`absolute left-1 size-5 rounded-full bg-white shadow transition-transform ${item.emailEnabled ? 'translate-x-5' : ''}`} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
