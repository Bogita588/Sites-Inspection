'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ORG_ROLE_LABEL, ORG_TYPE_LABEL } from '@/lib/format';
import { creatableOrganisationTypes } from '@/lib/project-edit';
import { useAddProjectOrganisation, useCreateOrganisation, useOrganisations } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ApiOrganisation, OrganisationRole, OrganisationType } from '@/types/api';

const ROLES: OrganisationRole[] = ['consultant', 'contractor', 'client', 'beneficiary'];
/** A sensible starting role for an organisation, which the project manager can change. */
const DEFAULT_ROLE: Record<OrganisationType, OrganisationRole> = { pleng: 'consultant', client: 'client', contractor: 'contractor', other: 'consultant' };
const TYPE_ORDER: OrganisationType[] = ['client', 'contractor', 'pleng', 'other'];

interface Props {
  projectId: string;
  attachedOrganisationIds: string[];
  /** May this person create a new organisation here? (A project manager, or an administrator.) */
  mayCreate: boolean;
  /** Administrators may also create PLENG's own organisations. */
  isAdministrator?: boolean;
  onClose: () => void;
}

/**
 * Puts an organisation on the project. Choose one already in the list, or (for a project manager) type a new one: it is saved once
 * and appears in the list for every project from then on, so a client entered for one project is there the next time.
 */
export function AddProjectOrganisationDialog({ projectId, attachedOrganisationIds, mayCreate, isAdministrator = false, onClose }: Props) {
  const save = useSave();
  const orgs = useOrganisations();
  const create = useCreateOrganisation();
  const add = useAddProjectOrganisation(projectId);
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [organisationId, setOrganisationId] = useState('');
  const [role, setRole] = useState<OrganisationRole>('contractor');
  const [name, setName] = useState('');
  const [type, setType] = useState<OrganisationType>('client');
  // If the organisation was created but putting it on the project failed, it must not be created a second time on the retry.
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const available = (orgs.data ?? []).filter((o) => !attachedOrganisationIds.includes(o.id));
  const groups = TYPE_ORDER.map((groupType) => ({ type: groupType, items: available.filter((o) => o.type === groupType) })).filter((group) => group.items.length > 0);
  const types = creatableOrganisationTypes(isAdministrator);

  function chooseExisting(id: string) {
    setOrganisationId(id);
    const org = available.find((o) => o.id === id);
    if (org) setRole(DEFAULT_ROLE[org.type]);
  }

  /** Switching to a new organisation: its role must follow the kind that is showing, or a new client would be added as a contractor. */
  function switchMode(choice: 'existing' | 'new') {
    setMode(choice);
    if (choice === 'new') setRole(DEFAULT_ROLE[type]);
  }

  function chooseType(next: OrganisationType) {
    setType(next);
    setRole(DEFAULT_ROLE[next]);
  }

  const ready = mode === 'existing' ? Boolean(organisationId) : createdId !== null || name.trim().length >= 2;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !ready) return;
    setSaving(true);
    try {
      await save(async () => {
        let id = mode === 'existing' ? organisationId : createdId;
        if (!id) {
          const created: ApiOrganisation = await create.mutateAsync({ name: name.trim(), type });
          id = created.id;
          setCreatedId(id);
        }
        await add.mutateAsync({ organisationId: id, projectRole: role });
      }, mode === 'new' ? 'Organisation created and added to the project.' : 'Organisation added to the project.');
      onClose();
    } catch {
      // The reason was shown. The form stays open.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Add organisation to this project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {mayCreate && (
          <div role="group" aria-label="Which organisation" className="flex gap-2">
            {(['existing', 'new'] as const).map((choice) => (
              <button key={choice} type="button" aria-pressed={mode === choice} onClick={() => switchMode(choice)} className={`pcpc-btn min-h-11 flex-1 text-xs ${mode === choice ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
                {choice === 'existing' ? 'Choose from the list' : 'Add a new one'}
              </button>
            ))}
          </div>
        )}

        {mode === 'existing' ? (
          <Field
            label="Organisation"
            required
            hint={!orgs.isPending && available.length === 0 ? (mayCreate ? 'Every organisation on the list is already on this project. Add a new one.' : 'Every organisation is already on this project. Ask the project manager to add a new one.') : undefined}
          >
            <select value={organisationId} onChange={(event) => chooseExisting(event.target.value)} className="pcpc-input" required>
              <option value="">{orgs.isPending ? 'Loading\u2026' : 'Choose an organisation'}</option>
              {groups.map((group) => (
                <optgroup key={group.type} label={`${ORG_TYPE_LABEL[group.type]}s`}>
                  {group.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </optgroup>
              ))}
            </select>
          </Field>
        ) : (
          <>
            <Field label="Organisation name" required hint="Saved once, so it is in the list for every project from now on.">
              <input className="pcpc-input" value={name} maxLength={200} disabled={createdId !== null} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Field label="What kind of organisation is it?" required>
              <select className="pcpc-input" value={type} disabled={createdId !== null} onChange={(event) => chooseType(event.target.value as OrganisationType)}>
                {types.map((choice) => <option key={choice} value={choice}>{ORG_TYPE_LABEL[choice]}</option>)}
              </select>
            </Field>
            {createdId !== null && <p role="status" className="text-xs text-muted-foreground">The organisation was created. Only adding it to the project is left.</p>}
          </>
        )}

        <Field label="Its role on this project" required>
          <select value={role} onChange={(event) => setRole(event.target.value as OrganisationRole)} className="pcpc-input">
            {ROLES.map((choice) => <option key={choice} value={choice}>{ORG_ROLE_LABEL[choice]}</option>)}
          </select>
        </Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || !ready} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Adding\u2026' : mode === 'new' ? 'Create and add' : 'Add organisation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
