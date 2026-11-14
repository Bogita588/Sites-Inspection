'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useState, type FormEvent } from 'react';

import { BrandMark } from '@/components/ui/Brand';
import { Spinner } from '@/components/ui/Spinner';
import { isApiError } from '@/lib/api';
import { safeNext } from '@/lib/safe-next';
import { useHydrated } from '@/lib/use-hydrated';
import { useSession } from '@/lib/session';

const HIGHLIGHTS = [
  { title: 'Inspections and instructions', text: 'Open inspections, record observations and issue instructions, then follow them through to verification.' },
  { title: 'Evidence from site', text: 'Capture photos on site and keep them with the instruction until the work is verified closed.' },
  { title: 'One controlled record', text: 'Drawings, progress reports and instructions, with a full history of who did what and when.' },
] as const;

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
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const hydrated = useHydrated();

  // Already signed in (for example after tapping an old bookmark): go straight in.
  useEffect(() => {
    if (!isLoading && session) router.replace(next);
  }, [isLoading, session, next, router]);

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
    <div data-portal="internal" className="flex min-h-dvh bg-background">
      {/* Wide screens only: the navy engineering panel from the design system */}
      <aside className="relative hidden overflow-hidden bg-navy-900 text-white dark:bg-sidebar lg:flex lg:w-[46%] xl:w-1/2">
        <div aria-hidden="true" className="bg-blueprint-grid blueprint-inverse blueprint-fade absolute inset-0" />
        <div className="relative z-10 flex w-full flex-col justify-between p-12 xl:p-16">
          <div className="flex items-center gap-3">
            <BrandMark className="size-10" />
            <div>
              <p className="text-xl leading-none font-extrabold tracking-tight">PLENG LIMITED</p>
              <p className="mt-1.5 text-2xs leading-none font-bold tracking-[0.08em] text-navy-300 uppercase">Site Project Control</p>
            </div>
          </div>
          <div className="max-w-lg">
            <h2 className="text-4xl leading-[1.1] font-extrabold !text-white xl:text-5xl">
              Every site, observation and instruction in <span className="text-blue-400">one controlled record.</span>
            </h2>
            <ol className="mt-10 space-y-6">
              {HIGHLIGHTS.map((item, index) => (
                <li key={item.title} className="flex gap-4">
                  <span className="num pt-0.5 text-sm text-navy-300">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <p className="font-bold">{item.title}</p>
                    <p className="mt-1 text-sm text-navy-200">{item.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <dl className="grid max-w-md grid-cols-3 border border-white/15 font-mono text-2xs">
            {[['System', 'PCPC'], ['Revision', '1.0'], ['Access', 'Authorised']].map(([term, value], i) => (
              <div key={term} className={`px-3 py-2 ${i > 0 ? 'border-l border-white/15' : ''}`}>
                <dt className="tracking-[0.08em] text-navy-300 uppercase">{term}</dt>
                <dd className="mt-0.5 text-sm text-white">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </aside>

      <main className="pt-safe pb-safe pcpc-safe-x flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark className="size-11" />
            <div>
              <p className="text-lg leading-none font-extrabold tracking-tight">PLENG LIMITED</p>
              <p className="mt-1.5 text-2xs leading-none font-bold tracking-[0.08em] text-muted-foreground uppercase">Site Project Control</p>
            </div>
          </div>

          <h1 className="text-2xl">Sign in</h1>
          <p className="mt-1 text-sm text-muted-foreground">Use the email address your administrator registered for you.</p>

          <form onSubmit={onSubmit} noValidate className="mt-8">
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
                <div className="relative">
                  <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={error ? true : undefined} className="pcpc-input pr-16" />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} aria-pressed={showPassword} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute top-1/2 right-1 flex min-h-10 -translate-y-1/2 items-center rounded-sm px-3 text-xs font-bold text-muted-foreground hover:text-foreground">
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            </div>
            <button type="submit" disabled={submitting || !email || !password} className="pcpc-btn pcpc-btn-primary mt-7 w-full">
              {submitting ? (<><Spinner className="size-4" />Signing in…</>) : 'Sign in'}
            </button>
            </fieldset>
          </form>

          <p className="mt-6 text-center text-xs text-muted-foreground">Forgotten your password? Ask your administrator for a reset link.</p>
          <p className="mt-10 text-center text-xs text-muted-foreground">&copy; Pleng Limited</p>
        </div>
      </main>
    </div>
  );
}
