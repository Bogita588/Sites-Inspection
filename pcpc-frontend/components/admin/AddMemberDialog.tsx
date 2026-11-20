'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ASSIGNABLE_ROLES, ORG_ROLE_LABEL } from '@/lib/format';
import { useAddMember, useDisciplines, useUsers } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ProjectDetail, ProjectMember } from '@/types/api';

/** Puts a person on the project in a role, under one of the project's organisations. */
export function AddMemberDialog({ project, members, onClose }: { project: ProjectDetail; members: ProjectMember[]; onClose: () => void }) {
  const save = useSave();
  const users = useUsers();
  const add = useAddMember(project.id);
  const disciplines = useDisciplines();
  const [disciplineKey, setDisciplineKey] = useState('');
  const [userId, setUserId] = useState('');
  const [projectOrganisationId, setProjectOrganisationId] = useState('');
  const [roleKey, setRoleKey] = useState('consultant');
  const [saving, setSaving] = useState(false);

  const onProject = new Set(members.filter((m) => m.status === 'active').map((m) => m.userId));
  const people = (users.data ?? []).filter((u) => u.status !== 'disabled' && !onProject.has(u.id));

  function choosePerson(id: string) {
    setUserId(id);
    // Start from the organisation the person already belongs to, if it is on this project.
    const person = people.find((u) => u.id === id);
    const match = project.organisations.find((o) => o.organisationId === person?.organisationId);
    setDisciplineKey((disciplines.data ?? []).find((d) => d.id === person?.primaryDisciplineId)?.key ?? '');
    // The clerk of works is placed under the CLIENT's organisation whatever organisation they work for, so that choice stays.
    if (match && roleKey !== 'clerk_of_works') setProjectOrganisationId(match.id);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !userId || !projectOrganisationId) return;
    setSaving(true);
    try {
      await save(async () => void (await add.mutateAsync({ userId, roleKey, projectOrganisationId, disciplineKey: disciplineKey || undefined })), 'Person added to the project.');
      onClose();
    } catch {
      // The reason was shown. The form stays open.
    } finally {
      setSaving(false);
    }
  }

  if (project.organisations.length === 0) {
    return (
      <Modal title="Add person" onClose={onClose}>
        <p className="text-sm">This project has no organisations yet. Add the consultant, contractor and client organisations first, then add people under them.</p>
        <div className="mt-5 flex justify-end border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-primary min-h-11">OK</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Add person to this project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Person" required hint={!users.isPending && people.length === 0 ? 'Everyone is already on this project, or no one has been invited yet.' : undefined}>
          <select value={userId} onChange={(e) => choosePerson(e.target.value)} className="pcpc-input" required>
            <option value="">{users.isPending ? 'Loading\u2026' : 'Choose a person'}</option>
            {people.map((u) => (
              <option key={u.id} value={u.id}>{u.fullName} ({u.organisationName}){u.status === 'invited' ? ' \u2013 invited' : ''}</option>
            ))}
          </select>
        </Field>
        <Field label="Organisation on this project" required>
          <select value={projectOrganisationId} onChange={(e) => setProjectOrganisationId(e.target.value)} className="pcpc-input" required>
            <option value="">Choose an organisation</option>
            {project.organisations.map((o) => (
              <option key={o.id} value={o.id}>{o.organisationName} ({ORG_ROLE_LABEL[o.projectRole]})</option>
            ))}
          </select>
        </Field>
        <Field label="Role" required hint={roleKey === 'clerk_of_works' ? "The clerk of works works for PLENG and is placed under the client's organisation: the client's eyes on site." : roleKey === 'beneficiary_representative' ? "Choose the beneficiary's organisation. Add it to the project first, as a beneficiary, if it is not listed." : 'What they may do comes from the role.'}>
          <select
            value={roleKey}
            onChange={(e) => {
              setRoleKey(e.target.value);
              if (e.target.value === 'clerk_of_works') {
                const client = project.organisations.find((o) => o.projectRole === 'client');
                if (client) setProjectOrganisationId(client.id);
              }
              if (e.target.value === 'beneficiary_representative') {
                const beneficiary = project.organisations.find((o) => o.projectRole === 'beneficiary');
                if (beneficiary) setProjectOrganisationId(beneficiary.id);
              }
            }}
            className="pcpc-input"
          >
            {ASSIGNABLE_ROLES.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Discipline on this project" hint="Optional. Starts from the person's own discipline.">
          <select value={disciplineKey} onChange={(e) => setDisciplineKey(e.target.value)} className="pcpc-input">
            <option value="">None</option>
            {(disciplines.data ?? []).map((d) => (
              <option key={d.id} value={d.key}>{d.name}</option>
            ))}
          </select>
        </Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || !userId || !projectOrganisationId} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Adding\u2026' : 'Add person'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
