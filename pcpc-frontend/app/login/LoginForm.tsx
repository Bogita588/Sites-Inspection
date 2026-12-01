'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useState, type FormEvent } from 'react';

import { SiteScene } from '@/components/login/SiteScene';
import { BrandMark } from '@/components/ui/Brand';
import { Spinner } from '@/components/ui/Spinner';
import { isApiError } from '@/lib/api';
import { safeNext } from '@/lib/safe-next';
import { useHydrated } from '@/lib/use-hydrated';
import { useSession } from '@/lib/session';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { DemoLogins } from '@/components/DemoLogins';

const HIGHLIGHTS = [
  { title: 'Inspect', text: 'Open an inspection, record what you see and attach photos from site.' },
  { title: 'Instruct', text: 'Issue clear instructions and follow each one until the work is done.' },
  { title: 'Verify', text: 'Check finished work with your own photo. Every step stays on record.' },
] as const;

/** The yellow-and-navy hazard tape that marks a site, drawn as a stripe. */
const HAZARD_STRIPES = { backgroundImage: 'repeating-linear-gradient(135deg, #f5b301 0 14px, #0e1438 14px 28px)' } as const;

/** A hard hat: the one thing everyone on a site wears. */
function HardHat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={className} fill="currentColor">
      <path d="M4 22a12 12 0 0 1 8-11.3V7a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3.7A12 12 0 0 1 28 22v1H4v-1Z" />
      <rect x="2" y="24" width="28" height="4" rx="2" />
      <rect x="14.5" y="8" width="3" height="11" rx="1" fill="#f5b301" opacity="0.9" />
    </svg>
  );
}

function messageFor(error: unknown): string {
  if (!isApiError(error)) return 'Sign-in failed. Please try again.';
  if (error.isNetworkError || error.code === 'SESSION_NOT_STARTED') return error.message;
  if (error.status === 429) return 'Too many attempts. Wait a few minutes and try again.';
  if (error.status === 401) return 'Incorrect email or password.';
  if (error.status === 400) return 'Enter your email address and password.';
  return error.message;
}

export default function LoginForm() {
  const { session, isLoading, login } = useSession();
  const router = useRouter();
  const search = useSearchParams();
  const next = safeNext(search.get('next'));
  const passwordChanged = search.get('passwordChanged') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const hydrated = useHydrated();

  // Already signed in (for example after tapping an old bookmark): go straight in.
  useEffect(() => {
    if (!isLoading && session) router.replace(next);
  }, [isLoading, session, next, router]);

  async function signIn(address: string, secret: string) {
    setError(null);
    setSubmitting(true);
    try {
      await login(address, secret);
      router.replace(next);
    } catch (caught) {
      setError(messageFor(caught));
      setSubmitting(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      router.replace(next);
    } catch (caught) {
      setError(messageFor(caught));
      setSubmitting(false);
    }
  }

  return (
    <div data-portal="internal" className="flex min-h-dvh flex-col bg-background lg:flex-row">
      {/* Phones and tablets: a short banner with the site picture */}
      <header className="relative shrink-0 overflow-hidden bg-navy-900 text-white lg:hidden">
        <div className="pt-safe pcpc-safe-x flex items-center gap-3 px-5 pt-5 pb-3">
          <BrandMark className="size-10" />
          <div>
            <p className="text-lg leading-none font-extrabold tracking-tight">PLENG LIMITED</p>
            <p className="mt-1.5 text-2xs leading-none font-bold tracking-[0.08em] text-navy-300 uppercase">Site inspection</p>
          </div>
        </div>
        <div className="relative h-32">
          <SiteScene fit="slice" className="absolute inset-0 size-full" />
        </div>
        <div aria-hidden="true" className="h-2" style={HAZARD_STRIPES} />
      </header>

      {/* Wide screens: the site, the promise, and what the app is for */}
      <aside className="relative hidden overflow-hidden bg-navy-900 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[46%] lg:self-start xl:w-1/2">
        <div aria-hidden="true" className="bg-blueprint-grid blueprint-inverse blueprint-fade absolute inset-0" />
        <div className="relative z-10 flex w-full flex-col p-10 pb-12 xl:p-14 xl:pb-14">
          <div className="flex items-center gap-3">
            <BrandMark className="size-11" />
            <div>
              <p className="text-xl leading-none font-extrabold tracking-tight">PLENG LIMITED</p>
              <p className="mt-1.5 text-2xs leading-none font-bold tracking-[0.08em] text-navy-300 uppercase">Site inspection &amp; project control</p>
            </div>
          </div>
          <h2 className="mt-9 max-w-xl text-4xl leading-[1.1] font-extrabold !text-white xl:text-5xl">
            From the first site visit <span className="text-sky-300">to handover.</span>
          </h2>
          <p className="mt-3 text-base text-navy-200">Inspections, instructions and photo evidence, on one record.</p>
          <div className="relative my-4 min-h-64 flex-1">
            <SiteScene className="absolute inset-0 size-full overflow-visible" />
          </div>
          <ol className="relative z-10 grid grid-cols-3 gap-4">
            {HIGHLIGHTS.map((item, index) => (
              <li key={item.title} className="flex flex-col gap-2">
                <span className="flex size-8 items-center justify-center rounded bg-amber-400 text-sm font-extrabold text-navy-900">{index + 1}</span>
                <p className="font-bold">{item.title}</p>
                <p className="text-sm leading-snug text-navy-200">{item.text}</p>
              </li>
            ))}
          </ol>
        </div>
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 z-10 h-2.5" style={HAZARD_STRIPES} />
      </aside>

      <main className="pcpc-safe-x flex flex-1 items-center justify-center px-5">
        <div className="w-full max-w-sm py-10">
          <div className="flex size-14 items-center justify-center rounded-full bg-amber-400 text-navy-900 shadow-sm">
            <HardHat className="size-8" />
          </div>
          <h1 className="mt-5 text-3xl">Sign in</h1>
          <p className="mt-1 text-base text-muted-foreground">Welcome back. Pick up the site where you left it.</p>

          <form onSubmit={onSubmit} noValidate className="mt-7">
            {passwordChanged && !error && (
              <p role="status" className="mb-5 rounded-md border border-success/30 bg-success-soft px-3 py-2.5 text-sm font-medium text-success">
                Your password was changed. Sign in with your new password.
              </p>
            )}
            {error && (
              <p id={errorId} role="alert" className="mb-5 rounded-md border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
                {error}
              </p>
            )}
            <fieldset disabled={!hydrated} aria-busy={!hydrated} className="contents">
            <div className="space-y-5">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-semibold">Email</label>
                <input id="email" name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} className="pcpc-input" />
              </div>
              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">Password</label>
                <PasswordInput id="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={error ? true : undefined} />
              </div>
            </div>
            <button type="submit" disabled={submitting || !email || !password} className="pcpc-btn pcpc-btn-primary mt-7 w-full">
              {submitting ? (<><Spinner className="size-4" />Signing in…</>) : 'Sign in'}
            </button>
            </fieldset>
          </form>

          <p className="mt-6 rounded-md border border-border bg-secondary px-3 py-2.5 text-sm text-foreground">
            <span className="font-bold">Contractor, client or beneficiary?</span> You do not need an account. Use the link your project manager sent you.
          </p>

          <DemoLogins disabled={submitting || !hydrated} onPick={signIn} />

          <p className="mt-6 text-center text-xs text-muted-foreground">
            <Link href="/forgot-password" className="font-semibold underline">Forgotten your password?</Link> If no email arrives, ask your administrator for a reset link instead.
          </p>
          <p className="mt-8 text-center text-xs text-muted-foreground">&copy; Pleng Limited</p>
        </div>
      </main>
    </div>
  );
}
