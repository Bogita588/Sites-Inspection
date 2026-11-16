'use client';

import { canDo } from '@/lib/portal';
import { useSetEmailEnabled, useSettings } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';

/**
 * The master switch for email, on the Administration page. While it is off nothing is emailed to anyone (the bell still works), and the
 * emails already waiting are held until it is turned on again. It starts off, so nothing is sent until an administrator decides.
 */
export function EmailSwitch() {
  const { session } = useSession();
  const mayManage = canDo(session, 'settings:manage');
  const settings = useSettings({ enabled: canDo(session, 'settings:view') });
  const set = useSetEmailEnabled();
  const save = useSave();
  if (!canDo(session, 'settings:view')) return null;
  const enabled = settings.data?.email.enabled === true;

  return (
    <section className="pcpc-card mt-5 max-w-xl p-4 sm:p-5" aria-labelledby="email-switch">
      <h2 id="email-switch" className="pcpc-eyebrow mb-1">Email</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Sends the bell messages to people&rsquo;s email as well. Turn it off at any time to stop all email; emails already waiting are kept and go out when it is turned on again.
      </p>
      {settings.isPending ? (
        <p className="text-sm text-muted-foreground">Loading{'…'}</p>
      ) : settings.isError ? (
        <div className="flex items-center justify-between gap-3">
          <p role="alert" className="text-sm font-semibold text-danger">The email setting could not be loaded.</p>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => void settings.refetch()}>Try again</button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-semibold">{enabled ? 'Email is on' : 'Email is off'}</span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Send email"
            disabled={!mayManage || set.isPending}
            onClick={() => void save(async () => void (await set.mutateAsync(!enabled)), enabled ? 'Email switched off.' : 'Email switched on.').catch(() => undefined)}
            className={`relative inline-flex h-7 min-h-11 w-12 shrink-0 items-center rounded-full border border-border transition-colors disabled:opacity-60 ${enabled ? 'bg-primary' : 'bg-muted'}`}
          >
            <span className={`absolute left-1 size-5 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-5' : ''}`} />
          </button>
        </div>
      )}
    </section>
  );
}
