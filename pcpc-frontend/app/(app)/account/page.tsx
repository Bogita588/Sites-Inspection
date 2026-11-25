'use client';

import { useState } from 'react';

import { AlertPreferences } from '@/components/account/AlertPreferences';
import { EmailGrouping } from '@/components/account/EmailGrouping';
import { EmailPreferences } from '@/components/account/EmailPreferences';
import { passwordProblem } from '@/components/SetPasswordForm';
import { Field } from '@/components/ui/Field';
import { roleLabel } from '@/lib/format';
import { systemRoleLabel } from '@/lib/portal';
import { useChangePassword } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import { PasswordInput } from '@/components/ui/PasswordInput';

export default function AccountPage() {
  const { session, logout } = useSession();
  const save = useSave();
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!session) return null;
  const roles = [...new Set(session.access.memberships.map((m) => roleLabel(m.role)))];
  const systemRole = systemRoleLabel(session);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const issue = passwordProblem(next, confirm) ?? (next === current ? 'Choose a password different from your current one.' : null);
    setProblem(issue);
    if (issue) return;
    setSaving(true);
    try {
      await save(async () => void (await change.mutateAsync({ currentPassword: current, newPassword: next })), 'Password changed.');
      // The server ends every session when a password changes, this one included. Say so and go
      // to sign-in now, instead of leaving the person to be thrown out on their next tap.
      await logout();
      // A full page load on purpose: it also wipes everything the app kept in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/login?passwordChanged=1';
    } catch {
      // The reason was shown (for example, the current password is wrong). Nothing is cleared.
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <h1 className="text-xl md:text-2xl">My account</h1>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">Your details, email settings and password.</p>

      <section className="pcpc-card max-w-xl p-4 sm:p-5" aria-labelledby="who">
        <h2 id="who" className="pcpc-eyebrow mb-3">You</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Name</dt><dd className="font-semibold">{session.user.fullName}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Email</dt><dd className="min-w-0 truncate font-semibold">{session.user.email}</dd></div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Role</dt>
            <dd className="text-right font-semibold">{systemRole || (roles.length > 0 ? roles.join(', ') : 'No project role yet')}</dd>
          </div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Projects</dt><dd className="font-semibold">{session.access.memberships.length}</dd></div>
        </dl>
      </section>

      <EmailPreferences email={session.user.email} />
      <EmailGrouping />
      <AlertPreferences />

      <section className="pcpc-card mt-5 max-w-xl p-4 sm:p-5" aria-labelledby="pw">
        <h2 id="pw" className="pcpc-eyebrow mb-3">Change password</h2>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Current password" required>
            <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </Field>
          <Field label="New password" required hint="At least 6 characters. You will be signed out everywhere and asked to sign in again with the new password.">
            <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
          </Field>
          <Field label="Repeat new password" required>
            <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
          </Field>
          {problem && <p role="alert" className="text-sm font-semibold text-danger">{problem}</p>}
          <div className="flex justify-end">
            <button type="submit" disabled={saving || !current || !next || !confirm} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
              {saving ? 'Saving\u2026' : 'Change password'}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
