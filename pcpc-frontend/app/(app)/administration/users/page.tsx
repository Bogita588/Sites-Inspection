'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { CopyBox } from '@/components/ui/CopyBox';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { PersonDialog } from '@/components/admin/PersonDialog';
import { Modal } from '@/components/ui/Modal';
import { NoAccess } from '@/components/ui/NoAccess';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ASSIGNABLE_ROLES, USER_STATUS_LABEL, USER_STATUS_TONE, formatDateTime } from '@/lib/format';
import { canDo } from '@/lib/portal';
import { useDisciplines, useGrantSystemRole, useInviteUser, useIssuePasswordReset, useResendInvite, useOrganisations, useSetUserStatus, useUsers } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ApiUser, OneTimeLink, UserStatus } from '@/types/api';

interface LinkShown {
  title: string;
  person: string;
  url: string;
  expiresAt: string;
  intro: string;
}

const FILTERS: { value: 'all' | UserStatus; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'active', label: 'Active' },
  { value: 'invited', label: 'Invited' },
  { value: 'disabled', label: 'Disabled' },
];

/** Links are built in the browser so they always point at the address people actually use. */
function linkFor(path: string, link: OneTimeLink): string {
  return `${window.location.origin}${path}?token=${encodeURIComponent(link.token)}`;
}

export default function UsersPage() {
  const { session } = useSession();
  const mayView = canDo(session, 'user:view');
  const mayManage = canDo(session, 'user:manage');
  const users = useUsers({ enabled: mayView });
  const save = useSave();
  const setStatus = useSetUserStatus();
  const reset = useIssuePasswordReset();
  const resend = useResendInvite();
  const [editing, setEditing] = useState<ApiUser | null>(null);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | UserStatus>('all');
  const [inviting, setInviting] = useState(false);
  const [shown, setShown] = useState<LinkShown | null>(null);
  const [toDisable, setToDisable] = useState<ApiUser | null>(null);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users.data ?? []).filter((u) => (filter === 'all' || u.status === filter) && (!q || `${u.fullName} ${u.email} ${u.organisationName}`.toLowerCase().includes(q)));
  }, [users.data, search, filter]);

  if (!mayView) return <NoAccess what="administration" />;

  const me = session?.user.userId;

  async function issueReset(user: ApiUser) {
    await save(async () => {
      const link = await reset.mutateAsync({ userId: user.id });
      setShown({
        title: 'Password reset link',
        person: user.fullName,
        url: linkFor('/reset-password', link),
        expiresAt: link.expiresAt,
        intro: link.emailed
          ? `The link was emailed to ${user.email}. You can also send it yourself. They use it to choose a new password. Their current sessions end when they do.`
          : `Send this link to ${user.fullName}. They use it to choose a new password. Their current sessions end when they do.`,
      });
    }, 'Reset link created.');
  }

  async function newInvite(user: ApiUser) {
    await save(async () => {
      const result = await resend.mutateAsync({ userId: user.id });
      setShown({
        title: 'New invitation link',
        person: user.fullName,
        url: linkFor('/accept-invite', result.invite),
        expiresAt: result.invite.expiresAt,
        intro: result.invite.emailed
          ? `The invitation was emailed to ${user.email}. You can also send the link yourself. The earlier link no longer works.`
          : `Send this link to ${user.fullName}. The earlier link no longer works.`,
      });
    }, 'New invitation created.');
  }

  async function changeStatus(user: ApiUser, status: 'active' | 'disabled') {
    await save(async () => void (await setStatus.mutateAsync({ userId: user.id, status })), status === 'disabled' ? `${user.fullName} is disabled.` : `${user.fullName} can sign in again.`);
  }

  function actions(user: ApiUser) {
    if (!mayManage) return null;
    const button = 'pcpc-btn pcpc-btn-secondary text-xs';
    const edit = <button type="button" className={button} onClick={() => setEditing(user)}>Edit</button>;
    if (user.id === me) return <div className="flex flex-wrap gap-2">{edit}</div>;
    if (user.status === 'invited') {
      return (
        <div className="flex flex-wrap items-center gap-2">
          {edit}
          <button type="button" className={button} onClick={() => void newInvite(user).catch(() => undefined)}>New invitation link</button>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap gap-2">
        {edit}
        {user.status === 'active' && (
          <>
            <button type="button" className={button} onClick={() => void issueReset(user).catch(() => undefined)}>Reset password</button>
            <button type="button" className={`${button} text-danger`} onClick={() => setToDisable(user)}>Disable</button>
          </>
        )}
        {user.status === 'disabled' && (
          <button type="button" className={button} onClick={() => void changeStatus(user, 'active').catch(() => undefined)}>Enable</button>
        )}
      </div>
    );
  }

  const columns: Column<ApiUser>[] = [
    { header: 'Name', cell: (u) => (<><span className="block font-semibold">{u.fullName}</span>{u.jobTitle && <span className="block text-xs">{u.jobTitle}</span>}<span className="block text-xs text-muted-foreground">{u.email}</span></>) },
    { header: 'Organisation', cell: (u) => u.organisationName },
    { header: 'Status', cell: (u) => <Badge tone={USER_STATUS_TONE[u.status]}>{USER_STATUS_LABEL[u.status]}</Badge> },
    { header: 'Last sign-in', cell: (u) => (u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never') },
    { header: 'Actions', cell: (u) => actions(u) },
  ];

  return (
    <>
      <p className="text-sm"><Link href="/administration" className="text-info hover:underline">Administration</Link></p>
      <div className="mt-1 mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl">People</h1>
          <p className="mt-1 text-sm text-muted-foreground">Everyone who can sign in to PCPC.</p>
        </div>
        {mayManage && (
          <button type="button" onClick={() => setInviting(true)} className="pcpc-btn pcpc-btn-primary min-h-11">
            Invite person
          </button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people" aria-label="Search people" className="pcpc-input min-w-0 flex-1 basis-56" />
        <select value={filter} onChange={(e) => setFilter(e.target.value as 'all' | UserStatus)} aria-label="Filter by status" className="pcpc-input w-auto">
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      </div>

      {users.isPending ? (
        <LoadingBlock label="Loading people" />
      ) : users.isError ? (
        <EmptyState title="Could not load people" action={<button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={() => void users.refetch()}>Try again</button>}>
          Check your connection and try again.
        </EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState title={users.data.length === 0 ? 'No people yet' : 'No one matches'}>{users.data.length === 0 ? 'Invite the first person.' : 'Try a different search or filter.'}</EmptyState>
      ) : (
        <ResponsiveList
          label="People"
          rows={rows}
          rowKey={(u) => u.id}
          columns={columns}
          renderCard={(u) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold">{u.fullName}</p>
                  {u.jobTitle && <p className="text-sm">{u.jobTitle}</p>}
                  <p className="truncate text-sm text-muted-foreground">{u.email}</p>
                </div>
                <Badge tone={USER_STATUS_TONE[u.status]}>{USER_STATUS_LABEL[u.status]}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{u.organisationName} &middot; {u.lastLoginAt ? `Last sign-in ${formatDateTime(u.lastLoginAt)}` : 'Never signed in'}</p>
              {actions(u)}
            </div>
          )}
        />
      )}

      {editing && <PersonDialog userId={editing.id} isSelf={editing.id === me} onClose={() => setEditing(null)} />}
      {inviting && <InviteDialog onClose={() => setInviting(false)} onCreated={(link) => { setInviting(false); setShown(link); }} />}

      {toDisable && (
        <Modal title={`Disable ${toDisable.fullName}?`} onClose={() => setToDisable(null)}>
          <p className="text-sm">They are signed out everywhere straight away and cannot sign in until you enable them again. Their records stay as they are.</p>
          <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={() => setToDisable(null)} className="pcpc-btn pcpc-btn-secondary min-h-11">Keep active</button>
            <button
              type="button"
              onClick={() => {
                const user = toDisable;
                void changeStatus(user, 'disabled').then(() => setToDisable(null)).catch(() => undefined);
              }}
              className="pcpc-btn pcpc-btn-danger min-h-11"
            >
              Disable
            </button>
          </div>
        </Modal>
      )}

      {shown && (
        <Modal title={shown.title} onClose={() => setShown(null)}>
          <div className="space-y-4">
            <p className="text-sm">{shown.intro}</p>
            <CopyBox label={`Link for ${shown.person}`} value={shown.url} />
            <div className="rounded-md border border-warning/40 bg-warning-soft p-3 text-xs">
              <p className="font-semibold">Copy it now.</p>
              <p className="mt-1">This link is shown once and cannot be shown again. It expires {formatDateTime(shown.expiresAt)}. PCPC does not send email yet, so send it yourself (for example by WhatsApp or email). Anyone with the link can set the password, so send it only to {shown.person}.</p>
            </div>
            <div className="flex justify-end border-t border-border pt-4">
              <button type="button" onClick={() => setShown(null)} className="pcpc-btn pcpc-btn-primary min-h-11">Done</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function InviteDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (link: LinkShown) => void }) {
  const save = useSave();
  const invite = useInviteUser();
  const grant = useGrantSystemRole();
  const orgs = useOrganisations();
  const disciplines = useDisciplines();
  const [disciplineKey, setDisciplineKey] = useState('');
  const [usualRoleKey, setUsualRoleKey] = useState('');
  const [organisationId, setOrganisationId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [platformRole, setPlatformRole] = useState('');
  const [saving, setSaving] = useState(false);
  const valid = organisationId && fullName.trim().length >= 2 && /.+@.+\..+/.test(email.trim());

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !valid) return;
    setSaving(true);
    try {
      let created: LinkShown | null = null;
      await save(async () => {
        const result = await invite.mutateAsync({ organisationId, fullName: fullName.trim(), email: email.trim(), phone: phone.trim() || undefined, jobTitle: jobTitle.trim() || undefined, primaryDisciplineKey: disciplineKey || undefined, usualRoleKey: usualRoleKey || undefined });
        created = {
          title: 'Invitation link',
          person: result.user.fullName,
          url: linkFor('/accept-invite', result.invite),
          expiresAt: result.invite.expiresAt,
          intro: result.invite.emailed
            ? `${result.user.fullName} is invited, and the invitation was emailed to ${result.user.email}. You can also send them this link; they use it to choose a password and sign in.`
            : `${result.user.fullName} is invited. Send them this link; they use it to choose a password and sign in.`,
        };
        if (platformRole) {
          // The invitation exists now. If the role cannot be given, the link is still shown, with the way to give it by hand.
          try {
            await grant.mutateAsync({ userId: result.user.id, roleKey: platformRole });
          } catch {
            created.intro += ` The platform access could not be set. Open their name in the list and tick it under Platform roles.`;
          }
        }
      }, 'Invitation created.');
      if (created) onCreated(created);
    } catch {
      // The reason was shown. The form stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Invite person" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Organisation" required hint={orgs.data?.length === 0 ? 'Add the organisation first (Administration, Organisations).' : undefined}>
          <select value={organisationId} onChange={(e) => setOrganisationId(e.target.value)} className="pcpc-input" required>
            <option value="">{orgs.isPending ? 'Loading\u2026' : 'Choose an organisation'}</option>
            {(orgs.data ?? []).map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Discipline" hint="Their profession, for example Architect. It is filled in automatically when they write observations and instructions.">
          <select value={disciplineKey} onChange={(e) => setDisciplineKey(e.target.value)} className="pcpc-input">
            <option value="">None</option>
            {(disciplines.data ?? []).map((d) => (
              <option key={d.id} value={d.key}>{d.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Usual role on projects" hint="Optional. It is ticked for them when a project team is chosen, and can be changed for one project.">
          <select value={usualRoleKey} onChange={(e) => setUsualRoleKey(e.target.value)} className="pcpc-input">
            <option value="">None</option>
            {ASSIGNABLE_ROLES.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Platform access" hint="Only for the Project Lead or an administrator. Leave as None for everyone else.">
          <select value={platformRole} onChange={(e) => setPlatformRole(e.target.value)} className="pcpc-input">
            <option value="">None</option>
            <option value="main_consultant">Project Lead (sees every project, read only)</option>
            <option value="ict_admin">ICT administrator (people, projects and settings)</option>
          </select>
        </Field>
        <Field label="Full name" required>
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="pcpc-input" autoComplete="off" required minLength={2} />
        </Field>
        <Field label="Title" hint="Optional, for example Principal Engineer. It is only a label and gives no access.">
          <input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className="pcpc-input" maxLength={80} autoComplete="off" />
        </Field>
        <Field label="Email address" required hint="They sign in with this address.">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="pcpc-input" autoComplete="off" required />
        </Field>
        <Field label="Phone">
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="pcpc-input" autoComplete="off" />
        </Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || !valid} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Creating\u2026' : 'Create invitation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
