'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ASSIGNABLE_ROLES } from '@/lib/format';
import { useDisciplines, useOrganisations, useSetSystemRole, useUpdateUser, useUserDetail } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ApiUserDetail } from '@/types/api';

const PLATFORM_ROLES = [
  { key: 'ict_admin', label: 'ICT administrator', hint: 'Manages people, projects and settings. No engineering authority.' },
  { key: 'main_consultant', label: 'Project Lead', hint: 'Sees every project, creates and edits projects, and sets their phase. Does not write or issue instructions.' },
];

/** Edit a person, see their projects, and give or remove platform roles. */
export function PersonDialog({ userId, isSelf, onClose }: { userId: string; isSelf: boolean; onClose: () => void }) {
  const detail = useUserDetail(userId);
  return (
    <Modal title={detail.data?.fullName ?? 'Person'} onClose={onClose}>
      {detail.isPending ? <LoadingBlock label="Loading person" /> : detail.isError ? <p className="text-sm">Could not load this person.</p> : <Body person={detail.data} isSelf={isSelf} onClose={onClose} />}
    </Modal>
  );
}

function Body({ person, isSelf, onClose }: { person: ApiUserDetail; isSelf: boolean; onClose: () => void }) {
  const save = useSave();
  const update = useUpdateUser(person.id);
  const setRole = useSetSystemRole(person.id);
  const orgs = useOrganisations();
  const disciplines = useDisciplines();
  const [fullName, setFullName] = useState(person.fullName);
  const [email, setEmail] = useState(person.email);
  const [phone, setPhone] = useState(person.phone ?? '');
  const [jobTitle, setJobTitle] = useState(person.jobTitle ?? '');
  const [organisationId, setOrganisationId] = useState(person.organisationId);
  const [disciplineKey, setDisciplineKey] = useState((disciplines.data ?? []).find((d) => d.id === person.primaryDisciplineId)?.key ?? '');
  const [usualRoleKey, setUsualRoleKey] = useState(person.usualRoleKey ?? '');
  const [saving, setSaving] = useState(false);
  const onProjects = person.memberships.length > 0;
  const roles = person.systemRoles ?? [];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || fullName.trim().length < 2) return;
    setSaving(true);
    try {
      await save(
        async () =>
          void (await update.mutateAsync({
            fullName: fullName.trim(),
            ...(email.trim().toLowerCase() !== person.email ? { email: email.trim() } : {}),
            phone: phone.trim() || null,
            jobTitle: jobTitle.trim() || null,
            primaryDisciplineKey: disciplineKey || null,
            usualRoleKey: usualRoleKey || null,
            ...(organisationId !== person.organisationId ? { organisationId } : {}),
          })),
        'Changes saved.',
      );
      onClose();
    } catch {
      // The reason was shown. The form stays open.
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name" required>
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="pcpc-input" required minLength={2} />
        </Field>
        {isSelf ? (
          <p className="text-xs text-muted-foreground">Email: {person.email} (your own sign-in address. Another administrator can change it.)</p>
        ) : (
          <Field
            label="Email (sign-in address)"
            hint={person.status === 'active'
              ? 'Changing it signs them out everywhere and cancels any link already sent. They sign in with the new address and their same password.'
              : 'Changing it cancels the invitation already sent. Use Resend invite afterwards to send a new one.'}
          >
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="pcpc-input" required maxLength={320} />
          </Field>
        )}
        <Field label="Title" hint="Optional, for example Principal Engineer. It is shown beside their name and gives no access.">
          <input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className="pcpc-input" maxLength={80} />
        </Field>
        <Field label="Phone">
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="pcpc-input" />
        </Field>
        <Field label="Discipline" hint="Their profession, for example Architect.">
          <select value={disciplineKey} onChange={(e) => setDisciplineKey(e.target.value)} className="pcpc-input">
            <option value="">None</option>
            {(disciplines.data ?? []).map((d) => (
              <option key={d.id} value={d.key}>{d.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Usual role on projects" hint="Ticked for them when a project team is chosen. It can be changed for one project.">
          <select value={usualRoleKey} onChange={(e) => setUsualRoleKey(e.target.value)} className="pcpc-input">
            <option value="">None</option>
            {ASSIGNABLE_ROLES.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Organisation" hint={onProjects ? 'Locked while they are on active projects. Remove them from those projects first.' : undefined}>
          <select value={organisationId} onChange={(e) => setOrganisationId(e.target.value)} className="pcpc-input" disabled={onProjects}>
            {(orgs.data ?? []).map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>

      <section aria-label="Platform roles">
        <h3 className="text-sm font-bold">Platform roles</h3>
        <ul className="mt-2 space-y-2">
          {PLATFORM_ROLES.map((r) => {
            const has = roles.includes(r.key);
            return (
              <li key={r.key} className="flex items-start justify-between gap-3 text-sm">
                <span><span className="font-semibold">{r.label}</span><span className="block text-xs text-muted-foreground">{r.hint}</span></span>
                <button
                  type="button"
                  disabled={isSelf && has}
                  title={isSelf && has ? 'You cannot remove your own role' : undefined}
                  className="pcpc-btn pcpc-btn-secondary text-xs disabled:opacity-50"
                  onClick={() => void save(async () => void (await setRole.mutateAsync({ roleKey: r.key, grant: !has })), has ? `${r.label} removed.` : `${r.label} given.`).catch(() => undefined)}
                >
                  {has ? 'Remove' : 'Give'}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Projects">
        <h3 className="text-sm font-bold">Projects</h3>
        {onProjects ? (
          <ul className="mt-2 space-y-1 text-sm">
            {person.memberships.map((m) => (
              <li key={`${m.projectId}-${m.roleKey}`}>{m.projectReference} {m.projectName} &middot; {m.roleName}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Not on any project.</p>
        )}
      </section>
    </div>
  );
}
