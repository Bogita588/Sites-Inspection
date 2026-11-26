'use client';

import { useState } from 'react';

import { TeamPicker } from '@/components/admin/TeamPicker';
import { AddSitePersonDialog, InvitationDialog } from '@/components/people/AddSitePersonDialog';
import { AddMemberDialog } from '@/components/admin/AddMemberDialog';
import { ChangeManagerDialog } from '@/components/admin/ChangeManagerDialog';
import { EditProjectDialog } from '@/components/admin/EditProjectDialog';
import { AddProjectOrganisationDialog } from '@/components/admin/AddProjectOrganisationDialog';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ORG_ROLE_LABEL, roleLabel } from '@/lib/format';
import { canCreateOrganisation, canDo, canLookUpPeople, isAdmin } from '@/lib/portal';
import { useChangeProjectManager, useEndMember, useMembers, useProject, useRenewSiteInvite, useSetEmailDelivery } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ProjectMember } from '@/types/api';
import { ProjectAlerts } from '@/components/projects/ProjectAlerts';
import { ProjectEmailSwitches } from '@/components/projects/ProjectEmailSwitches';
import { useProjectId } from '@/lib/project-route';

const OUTSIDE_ROLES = ['contractor_representative', 'client_representative', 'beneficiary_representative'];

export default function TeamPage() {
  const projectId = useProjectId();
  const { session } = useSession();
  const { data, isPending, isError } = useMembers(projectId);
  const project = useProject(projectId);
  const save = useSave();
  const endMember = useEndMember(projectId);
  const setDelivery = useSetEmailDelivery(projectId);
  const changeManager = useChangeProjectManager(projectId);
  const renew = useRenewSiteInvite(projectId);
  const [invitation, setInvitation] = useState<{ fullName: string; token: string; emailed: boolean } | null>(null);
  // Only an administrator puts someone else in charge of a project (the manager is on leave, or has left).
  const mayChangeManager = canDo(session, 'project:change_manager', projectId);
  const [changingManager, setChangingManager] = useState(false);

  // The project manager changes who is on the project and edits its details, as the Project Lead and the ICT administrator do.
  const mayManage = canDo(session, 'project:manage_members', projectId);
  const mayEdit = canDo(session, 'project:edit', projectId);
  // Choosing people and organisations needs the list of registered people, which a project manager can load.
  const mayAdd = mayManage && canLookUpPeople(session);
  const [editing, setEditing] = useState(false);
  const [addingPerson, setAddingPerson] = useState(false);
  const [addingPeople, setAddingPeople] = useState(false);
  const [addingOnSite, setAddingOnSite] = useState(false);
  const mayAddOnSite = canDo(session, 'project:add_site_person', projectId);
  const [addingOrg, setAddingOrg] = useState(false);
  const [toEnd, setToEnd] = useState<ProjectMember | null>(null);

  const columns: Column<ProjectMember>[] = [
    { header: 'Name', cell: (m) => (<>{m.fullName}{m.jobTitle && <span className="block text-xs text-muted-foreground">{m.jobTitle}</span>}</>) },
    { header: 'Role', cell: (m) => roleLabel(m.role) },
    { header: 'Organisation', cell: (m) => m.organisationName },
    { header: 'Email', cell: (m) => m.email },
    { header: 'Instruction email', cell: (m) => deliveryControl(m) },
    { header: 'Status', cell: (m) => statusBadge(m) },
    ...(mayManage || mayAddOnSite ? [{ header: '', cell: (m: ProjectMember) => <>{invitationButton(m)}{mayManage && endButton(m)}</> }] : []),
  ];

  /** Outside representatives either receive their own email about an instruction, or are only copied on a colleague's. */
  function deliveryControl(member: ProjectMember) {
    if (!OUTSIDE_ROLES.includes(member.role) || member.status !== 'active') return <span className="text-muted-foreground">Not applicable</span>;
    const mode = member.emailDelivery ?? 'receives';
    if (!mayManage) return <span>{mode === 'copy_only' ? 'Copy only' : 'Receives email'}</span>;
    return (
      <select
        aria-label={`Instruction email for ${member.fullName}`}
        className="pcpc-input min-h-11 text-xs"
        value={mode}
        onChange={(event) => {
          const next = event.target.value === 'copy_only' ? 'copy_only' : 'receives';
          void save(async () => void (await setDelivery.mutateAsync({ memberId: member.id, mode: next })), next === 'copy_only' ? `${member.fullName} is now copied only.` : `${member.fullName} now receives their own email.`).catch(() => undefined);
        }}
      >
        <option value="receives">Receives email</option>
        <option value="copy_only">Copy only</option>
      </select>
    );
  }

  function statusBadge(member: ProjectMember) {
    if (member.status === 'active' && member.invitationPending) return <Badge tone="warning">Invited</Badge>;
    return <Badge tone={member.status === 'active' ? 'success' : 'neutral'}>{member.status === 'active' ? 'Active' : 'Ended'}</Badge>;
  }

  /** For a person added on site who has not set a password: a new QR code and link, since the first is shown only once. */
  function invitationButton(member: ProjectMember) {
    if (member.status !== 'active' || !member.invitationPending || !mayAddOnSite) return null;
    if (!mayEdit && member.role !== 'contractor_representative') return null;
    return (
      <button
        type="button"
        disabled={renew.isPending}
        onClick={() => void save(async () => { const result = await renew.mutateAsync(member.id); setInvitation({ fullName: result.fullName, token: result.invite.token, emailed: result.invite.emailed }); }, 'A new invitation is ready.').catch(() => undefined)}
        className="pcpc-btn pcpc-btn-secondary mr-2 min-h-11 text-xs"
      >
        Show invitation
      </button>
    );
  }

  function endButton(member: ProjectMember) {
    if (member.status !== 'active' || member.userId === session?.user.userId) return null;
    return (
      <button type="button" onClick={() => setToEnd(member)} className="pcpc-btn pcpc-btn-secondary text-xs text-danger">
        End membership
      </button>
    );
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl">Team</h1>
          <p className="mt-1 text-sm text-muted-foreground">People and organisations on this project.</p>
          {!mayManage && <p className="mt-1 text-xs text-muted-foreground">The project manager changes who is on the project; the Project Lead and ICT change its details.</p>}
        </div>
        {(mayAdd || mayEdit || mayChangeManager) && (
          <div className="flex flex-wrap gap-2">
            {mayChangeManager && <button type="button" onClick={() => setChangingManager(true)} className="pcpc-btn pcpc-btn-secondary min-h-11">Change project manager</button>}
            {mayEdit && project.data && <button type="button" onClick={() => setEditing(true)} className="pcpc-btn pcpc-btn-secondary min-h-11">Edit project details</button>}
            {mayAdd && <button type="button" onClick={() => setAddingOrg(true)} className="pcpc-btn pcpc-btn-secondary min-h-11">Add organisation</button>}
            {mayAddOnSite && <button type="button" onClick={() => setAddingOnSite(true)} className="pcpc-btn pcpc-btn-secondary min-h-11">Add person on site</button>}
            {mayAdd && <button type="button" onClick={() => setAddingPerson(true)} className="pcpc-btn pcpc-btn-secondary min-h-11">Add person</button>}
            {mayAdd && <button type="button" onClick={() => setAddingPeople(true)} className="pcpc-btn pcpc-btn-primary min-h-11">Add people</button>}
          </div>
        )}
      </div>

      {mayManage && project.data && <ProjectEmailSwitches project={project.data} />}
      {mayManage && project.data && <ProjectAlerts project={project.data} />}

      {project.data && project.data.organisations.length > 0 && (
        <ul className="mb-5 flex flex-wrap gap-2" aria-label="Organisations on this project">
          {project.data.organisations.map((o) => (
            <li key={o.id} className="pcpc-card flex items-center gap-2 px-3 py-2 text-sm">
              <span className="font-semibold">{o.organisationName}</span>
              <Badge>{ORG_ROLE_LABEL[o.projectRole]}</Badge>
            </li>
          ))}
        </ul>
      )}

      {isPending ? (
        <LoadingBlock label="Loading team" />
      ) : isError ? (
        <EmptyState title="Could not load the team">You may not have access to this list.</EmptyState>
      ) : data.length === 0 ? (
        <EmptyState title="No members yet">{mayAdd ? 'Add the first organisation, then the people on it.' : 'Ask the project manager to add people to this project.'}</EmptyState>
      ) : (
        <ResponsiveList
          label="Team"
          rows={data}
          rowKey={(m) => m.id}
          columns={columns}
          renderCard={(m) => (
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold">{m.fullName}</p>
                  {m.jobTitle && <p className="text-sm">{m.jobTitle}</p>}
                </div>
                {statusBadge(m)}
              </div>
              <p className="text-sm">{roleLabel(m.role)} &middot; {ORG_ROLE_LABEL[m.organisationRole]}</p>
              <p className="truncate text-sm text-muted-foreground">{m.organisationName}</p>
              {OUTSIDE_ROLES.includes(m.role) && m.status === 'active' && <div className="pt-1 text-sm">{deliveryControl(m)}</div>}
              <a href={`mailto:${m.email}`} className="inline-block text-sm text-info underline-offset-2 hover:underline">{m.email}</a>
              {(mayManage || mayAddOnSite) && <div className="flex flex-wrap gap-2 pt-1">{invitationButton(m)}{mayManage && endButton(m)}</div>}
            </div>
          )}
        />
      )}

      {addingPeople && (
        <Modal title="Add people to this project" onClose={() => setAddingPeople(false)}>
          <TeamPicker
            projectId={projectId}
            alreadyOnProject={new Set((data ?? []).filter((m) => m.status === 'active').map((m) => m.userId))}
            onSecondary={() => setAddingPeople(false)}
            onDone={() => setAddingPeople(false)}
          />
        </Modal>
      )}
      {invitation && <InvitationDialog title="Invitation" fullName={invitation.fullName} token={invitation.token} emailed={invitation.emailed} onClose={() => setInvitation(null)} />}
      {addingOnSite && project.data && <AddSitePersonDialog project={project.data} allKinds={mayEdit} onClose={() => setAddingOnSite(false)} />}
      {addingPerson && project.data && <AddMemberDialog project={project.data} members={data ?? []} onClose={() => setAddingPerson(false)} />}
      {addingOrg && project.data && (
        <AddProjectOrganisationDialog projectId={projectId} attachedOrganisationIds={project.data.organisations.map((o) => o.organisationId)} mayCreate={canCreateOrganisation(session)} isAdministrator={isAdmin(session)} onClose={() => setAddingOrg(false)} />
      )}

      {changingManager && (
        <ChangeManagerDialog
          members={data ?? []}
          onClose={() => setChangingManager(false)}
          onConfirm={async (userId, reason) => save(async () => void (await changeManager.mutateAsync({ userId, reason })), 'The project manager has been changed.')}
        />
      )}

      {editing && project.data && <EditProjectDialog project={project.data} onClose={() => setEditing(false)} />}

      {toEnd && (
        <Modal title={`End ${toEnd.fullName}\u2019s membership?`} onClose={() => setToEnd(null)}>
          <p className="text-sm">They lose access to this project straight away. Everything they recorded stays, with their name on it.</p>
          <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={() => setToEnd(null)} className="pcpc-btn pcpc-btn-secondary min-h-11">Keep them</button>
            <button
              type="button"
              onClick={() => {
                const member = toEnd;
                void save(async () => void (await endMember.mutateAsync({ memberId: member.id })), `${member.fullName} has left the project.`).then(() => setToEnd(null)).catch(() => undefined);
              }}
              className="pcpc-btn pcpc-btn-danger min-h-11"
            >
              End membership
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
