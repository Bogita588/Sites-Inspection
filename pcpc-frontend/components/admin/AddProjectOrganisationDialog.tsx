'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ORG_ROLE_LABEL, ORG_TYPE_LABEL } from '@/lib/format';
import { useAddProjectOrganisation, useOrganisations } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { OrganisationRole, OrganisationType } from '@/types/api';

const ROLES: OrganisationRole[] = ['consultant', 'contractor', 'client'];
/** A sensible starting role for an organisation, which the administrator can change. */
const DEFAULT_ROLE: Record<OrganisationType, OrganisationRole> = { pleng: 'consultant', client: 'client', contractor: 'contractor', other: 'consultant' };

export function AddProjectOrganisationDialog({ projectId, attachedOrganisationIds, onClose }: { projectId: string; attachedOrganisationIds: string[]; onClose: () => void }) {
  const save = useSave();
  const orgs = useOrganisations();
  const add = useAddProjectOrganisation(projectId);
  const [organisationId, setOrganisationId] = useState('');
  const [role, setRole] = useState<OrganisationRole>('contractor');
  const [saving, setSaving] = useState(false);

  const available = (orgs.data ?? []).filter((o) => !attachedOrganisationIds.includes(o.id));

  function choose(id: string) {
    setOrganisationId(id);
    const org = available.find((o) => o.id === id);
    if (org) setRole(DEFAULT_ROLE[org.type]);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !organisationId) return;
    setSaving(true);
    try {
      await save(async () => void (await add.mutateAsync({ organisationId, projectRole: role })), 'Organisation added to the project.');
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
        <Field label="Organisation" required hint={!orgs.isPending && available.length === 0 ? 'Every organisation is already on this project. Add a new one under Administration, Organisations.' : undefined}>
          <select value={organisationId} onChange={(e) => choose(e.target.value)} className="pcpc-input" required>
            <option value="">{orgs.isPending ? 'Loading\u2026' : 'Choose an organisation'}</option>
            {available.map((o) => (
              <option key={o.id} value={o.id}>{o.name} ({ORG_TYPE_LABEL[o.type]})</option>
            ))}
          </select>
        </Field>
        <Field label="Its role on this project" required>
          <select value={role} onChange={(e) => setRole(e.target.value as OrganisationRole)} className="pcpc-input">
            {ROLES.map((r) => (
              <option key={r} value={r}>{ORG_ROLE_LABEL[r]}</option>
            ))}
          </select>
        </Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || !organisationId} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Adding\u2026' : 'Add organisation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
