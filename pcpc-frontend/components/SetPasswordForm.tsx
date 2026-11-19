'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { BrandMark } from '@/components/ui/Brand';
import { Spinner } from '@/components/ui/Spinner';
import { api, isApiError } from '@/lib/api';
import { useHydrated } from '@/lib/use-hydrated';
import { PasswordInput } from '@/components/ui/PasswordInput';

const COPY = {
  invite: {
    path: '/auth/accept-invite',
    title: 'Welcome to Pleng Project Control',
    lead: 'Choose a password to finish setting up your account.',
    button: 'Set password',
    done: 'Your account is ready.',
  },
  reset: {
    path: '/auth/reset-password',
    title: 'Reset your password',
    lead: 'Choose a new password. You will be signed out of every device.',
    button: 'Save new password',
    done: 'Your password has been changed.',
  },
} as const;

export const MIN_PASSWORD_LENGTH = 6;

/** Checked on the device so people get instant feedback. The server checks again. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password !== confirm) return 'The two passwords do not match.';
  return null;
}

export default function SetPasswordForm({ mode }: { mode: 'invite' | 'reset' }) {
  const copy = COPY[mode];
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const hydrated = useHydrated();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    setError(null);
    setSubmitting(true);
    try {
      await api(copy.path, { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (caught) {
      setError(isApiError(caught) ? caught.message : 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <main data-portal="internal" className="pt-safe pb-safe pcpc-safe-x flex min-h-dvh items-center justify-center bg-background py-10">
      <div className="w-full max-w-sm">
        <BrandMark className="mb-6 size-11" />
        {!token ? (
          <>
            <h1 className="text-2xl">Link not valid</h1>
            <p className="mt-2 text-sm text-muted-foreground">This link is missing its code. Ask your administrator to send it again.</p>
          </>
        ) : done ? (
          <>
            <h1 className="text-2xl">{copy.done}</h1>
            <Link href="/login" className="pcpc-btn pcpc-btn-primary mt-6 w-full">Go to sign in</Link>
          </>
        ) : (
          <>
            <h1 className="text-2xl">{copy.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{copy.lead}</p>
            <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
              <fieldset disabled={!hydrated} aria-busy={!hydrated} className="contents space-y-5">
              {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">{error}</p>}
              <div>
                <label htmlFor="new-password" className="mb-1.5 block text-sm font-semibold">New password</label>
                <PasswordInput id="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                <p className="mt-1.5 text-xs text-muted-foreground">At least {MIN_PASSWORD_LENGTH} characters. A short sentence is easy to remember and hard to guess.</p>
              </div>
              <div>
                <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-semibold">Confirm password</label>
                <PasswordInput id="confirm-password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </div>
              <button type="submit" disabled={submitting} className="pcpc-btn pcpc-btn-primary w-full">
                {submitting ? (<><Spinner className="size-4" />Saving…</>) : copy.button}
              </button>
              </fieldset>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
