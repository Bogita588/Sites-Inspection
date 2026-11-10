'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { NoAccess } from '@/components/ui/NoAccess';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ORG_TYPE_LABEL } from '@/lib/format';
import { canDo } from '@/lib/portal';
import { useCreateOrganisation, useOrganisations } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ApiOrganisation, OrganisationType } from '@/types/api';

const TYPES: OrganisationType[] = ['pleng', 'client', 'contractor', 'other'];

export default function OrganisationsPage() {
  const { session } = useSession();
  const mayView = canDo(session, 'user:view');
  const mayManage = canDo(session, 'user:manage');
  const { data, isPending, isError, refetch } = useOrganisations({ enabled: mayView });
  const [adding, setAdding] = useState(false);

  if (!mayView) return <NoAccess what="administration" />;

  const columns: Column<ApiOrganisation>[] = [
    { header: 'Name', cell: (o) => <span className="font-semibold">{o.name}</span> },
    { header: 'Type', cell: (o) => <Badge>{ORG_TYPE_LABEL[o.type]}</Badge> },
    { header: 'Contact', cell: (o) => [o.contactEmail, o.contactPhone].filter(Boolean).join(' \u00b7 ') },
    { header: 'Registration', cell: (o) => o.registrationNumber ?? '' },
  ];

  return (
    <>
      <p className="text-sm"><Link href="/administration" className="text-info hover:underline">Administration</Link></p>
      <div className="mt-1 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl">Organisations</h1>
          <p className="mt-1 text-sm text-muted-foreground">The companies people belong to.</p>
        </div>
        {mayManage && (
          <button type="button" onClick={() => setAdding(true)} className="pcpc-btn pcpc-btn-primary min-h-11">
            Add organisation
          </button>
        )}
      </div>

      {isPending ? (
        <LoadingBlock label="Loading organisations" />
      ) : isError ? (
        <EmptyState title="Could not load organisations" action={<button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={() => void refetch()}>Try again</button>}>
          Check your connection and try again.
        </EmptyState>
      ) : data.length === 0 ? (
        <EmptyState title="No organisations yet">Add PLENG first, then the clients and contractors you work with.</EmptyState>
      ) : (
        <ResponsiveList
          label="Organisations"
          rows={data}
          rowKey={(o) => o.id}
          columns={columns}
          renderCard={(o) => (
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold">{o.name}</p>
                <Badge>{ORG_TYPE_LABEL[o.type]}</Badge>
              </div>
              {o.contactEmail && <p className="truncate text-sm text-muted-foreground">{o.contactEmail}</p>}
              {o.contactPhone && <p className="text-sm text-muted-foreground">{o.contactPhone}</p>}
            </div>
          )}
        />
      )}

      {adding && <AddOrganisationDialog onClose={() => setAdding(false)} />}
    </>
  );
}

function AddOrganisationDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const create = useCreateOrganisation();
  const [name, setName] = useState('');
  const [type, setType] = useState<OrganisationType>('contractor');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || name.trim().length < 2) return;
    setSaving(true);
    try {
      await save(
        async () => void (await create.mutateAsync({
          name: name.trim(),
          type,
          registrationNumber: registrationNumber.trim() || undefined,
          contactEmail: contactEmail.trim() || undefined,
          contactPhone: contactPhone.trim() || undefined,
        })),
        'Organisation added.',
      );
      onClose();
    } catch {
      // The reason was shown. The form stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Add organisation" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" required>
          <input value={name} onChange={(e) => setName(e.target.value)} className="pcpc-input" autoComplete="organization" required minLength={2} />
        </Field>
        <Field label="Type" required>
          <select value={type} onChange={(e) => setType(e.target.value as OrganisationType)} className="pcpc-input">
            {TYPES.map((t) => (
              <option key={t} value={t}>{ORG_TYPE_LABEL[t]}</option>
            ))}
          </select>
        </Field>
        <Field label="Contact email">
          <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="pcpc-input" autoComplete="off" />
        </Field>
        <Field label="Contact phone">
          <input type="tel" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className="pcpc-input" autoComplete="off" />
        </Field>
        <Field label="Registration number">
          <input value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} className="pcpc-input" autoComplete="off" />
        </Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || name.trim().length < 2} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Saving\u2026' : 'Add organisation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
