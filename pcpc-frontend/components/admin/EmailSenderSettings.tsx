'use client';

import { useState } from 'react';

import { canDo } from '@/lib/portal';
import { useSendTestEmail, useSetEmailSender, useSettings } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';

const NAMES = { google: 'Google Workspace', mailgun: 'Mailgun' } as const;

/**
 * Who project email comes from, on the Administration page: the mail service, the name shown, and who replies go to when an email names nobody
 * (an email about a project names that project's project manager). The passwords stay in the server's settings, never here. A test email
 * goes to the administrator, to prove the choice works.
 */
export function EmailSenderSettings() {
  const { session } = useSession();
  const mayManage = canDo(session, 'settings:manage');
  const settings = useSettings({ enabled: canDo(session, 'settings:view') });
  const set = useSetEmailSender();
  const test = useSendTestEmail();
  const save = useSave();
  const [name, setName] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!canDo(session, 'settings:view') || !settings.data) return null;
  const email = settings.data.email;
  const nameValue = name ?? email.fromName;
  const replyValue = reply ?? email.replyToFallback;
  const none = !email.available.google && !email.available.mailgun;

  const update = (patch: Parameters<typeof set.mutateAsync>[0], message: string) => {
    setError(null);
    return save(async () => void (await set.mutateAsync(patch)), message).catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'Could not save.'));
  };

  return (
    <section className="pcpc-card mt-5 max-w-xl p-4 sm:p-5" aria-labelledby="email-sender">
      <h2 id="email-sender" className="pcpc-eyebrow mb-1">Email sender</h2>
      <p className="mb-3 text-sm text-muted-foreground">Who project email comes from. The mail service&rsquo;s password is kept in the server&rsquo;s settings, not here.</p>
      {none && <p role="status" className="mb-3 rounded-md bg-warning-soft p-2 text-sm">No mail service is set up on the server yet, so nothing can be sent.</p>}

      <fieldset className="mb-3">
        <legend className="mb-1 text-sm font-semibold">Mail service</legend>
        <div className="flex flex-wrap gap-2">
          {(['google', 'mailgun'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={email.active === key}
              disabled={!mayManage || !email.available[key] || set.isPending}
              onClick={() => void update({ provider: key }, `Email now goes through ${NAMES[key]}.`)}
              className={`min-h-11 rounded-md border border-border px-3 text-sm font-semibold disabled:opacity-50 ${email.active === key ? 'bg-primary text-primary-foreground' : 'bg-secondary hover:bg-accent'}`}
            >
              {NAMES[key]}
              {!email.available[key] && <span className="block text-xs font-normal">Not set up</span>}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="mb-3 block text-sm font-semibold">
        Sender name
        <input className="pcpc-input mt-1 w-full" value={nameValue} maxLength={80} placeholder="PCPC (PLENG)" disabled={!mayManage} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="mb-3 block text-sm font-semibold">
        Replies go to (when an email names nobody)
        <input className="pcpc-input mt-1 w-full" type="email" value={replyValue} placeholder="ict_team@pleng.net" disabled={!mayManage} onChange={(event) => setReply(event.target.value)} />
      </label>
      {error && <p role="alert" className="mb-2 text-sm font-semibold text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="pcpc-btn pcpc-btn-primary min-h-11"
          disabled={!mayManage || set.isPending || (nameValue === email.fromName && replyValue === email.replyToFallback)}
          onClick={() => void update({ fromName: nameValue, replyToFallback: replyValue }, 'Sender settings saved.').then(() => { setName(null); setReply(null); })}
        >
          Save sender settings
        </button>
        <button
          type="button"
          className="pcpc-btn pcpc-btn-secondary min-h-11"
          disabled={!mayManage || test.isPending || !email.enabled || none}
          onClick={() => void save(async () => void (await test.mutateAsync()), 'Test email sent to you.').catch(() => undefined)}
        >
          Send me a test email
        </button>
      </div>
      {!email.enabled && !none && <p className="mt-2 text-xs text-muted-foreground">Turn email on above to send a test.</p>}
    </section>
  );
}
