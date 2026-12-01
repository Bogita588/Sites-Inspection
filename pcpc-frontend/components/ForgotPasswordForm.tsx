'use client';

import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';

import { BrandMark } from '@/components/ui/Brand';
import { Spinner } from '@/components/ui/Spinner';
import { api, isApiError } from '@/lib/api';
import { useHydrated } from '@/lib/use-hydrated';

/** The server answers the same way whether or not the address has an account, so this message is always the one shown: it never says
 * which addresses are registered, and never claims to know that an email was actually sent. */
const SENT_MESSAGE = "If that address has an account, we've sent a link to reset the password. It works once and lasts a day.";

function messageFor(error: unknown): string {
  if (!isApiError(error)) return 'Something went wrong. Please try again.';
  if (error.isNetworkError) return error.message;
  if (error.status === 429) return 'Too many attempts. Wait a few minutes and try again.';
  if (error.status === 400) return 'Enter your email address.';
  return error.message;
}

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const errorId = useId();
  const hydrated = useHydrated();

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api('/auth/forgot-password', { method: 'POST', body: { email } });
      setSent(true);
    } catch (caught) {
      setError(messageFor(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main data-portal="internal" className="pt-safe pb-safe pcpc-safe-x flex min-h-dvh items-center justify-center bg-background py-10">
      <div className="w-full max-w-sm">
        <BrandMark className="mb-6 size-11" />
        {sent ? (
          <>
            <h1 className="text-2xl">Check your email</h1>
            <p role="status" className="mt-2 text-sm text-muted-foreground">{SENT_MESSAGE}</p>
            <Link href="/login" className="pcpc-btn pcpc-btn-primary mt-6 w-full">Back to sign in</Link>
          </>
        ) : (
          <>
            <h1 className="text-2xl">Forgotten your password?</h1>
            <p className="mt-1 text-sm text-muted-foreground">Enter the email address you sign in with. If it has an account, we will send a link to choose a new password.</p>
            <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
              <fieldset disabled={!hydrated} aria-busy={!hydrated} className="contents space-y-5">
                {error && <p id={errorId} role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">{error}</p>}
                <div>
                  <label htmlFor="forgot-email" className="mb-1.5 block text-sm font-semibold">Email</label>
                  <input
                    id="forgot-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className="pcpc-input"
                  />
                </div>
                <button type="submit" disabled={submitting || !email} className="pcpc-btn pcpc-btn-primary w-full">
                  {submitting ? (<><Spinner className="size-4" />Sending…</>) : 'Send me a link'}
                </button>
              </fieldset>
            </form>
            <p className="mt-6 text-center text-xs text-muted-foreground">
              <Link href="/login" className="font-semibold underline">Back to sign in</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
