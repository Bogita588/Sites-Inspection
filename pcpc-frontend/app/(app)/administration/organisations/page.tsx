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
import { useCreateOrganisation, useOrganisations, useRemoveOrganisationLogo, useSetOrganisationLogo, useUpdateOrganisation } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ApiOrganisation, OrganisationType } from '@/types/api';

const TYPES: OrganisationType[] = ['pleng', 'client', 'contractor', 'other'];

export default function OrganisationsPage() {
  const { session } = useSession();
  const mayView = canDo(session, 'user:view');
  const mayManage = canDo(session, 'user:manage');
  const mayEdit = canDo(session, 'organisation:edit');
  const [showInactive, setShowInactive] = useState(false);
  const { data, isPending, isError, refetch } = useOrganisations({ enabled: mayView, all: showInactive });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ApiOrganisation | null>(null);

  if (!mayView) return <NoAccess what="administration" />;

  const columns: Column<ApiOrganisation>[] = [
    { header: 'Name', cell: (o) => <span className="font-semibold">{o.name}</span> },
    { header: 'Type', cell: (o) => <Badge>{ORG_TYPE_LABEL[o.type]}</Badge> },
    { header: 'People', cell: (o) => o.peopleCount ?? 0, numeric: true },
    { header: 'Projects', cell: (o) => o.projectCount ?? 0, numeric: true },
    { header: 'Contact', cell: (o) => [o.contactEmail, o.contactPhone].filter(Boolean).join(' \u00b7 ') },
    { header: 'Status', cell: (o) => (o.isActive ? <Badge tone="success">In use</Badge> : <Badge>Switched off</Badge>) },
    ...(mayEdit ? [{ header: '', cell: (o: ApiOrganisation) => <button type="button" onClick={() => setEditing(o)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">Edit</button> }] : []),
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

      <label className="mb-3 flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="size-4" />
        Show organisations that are switched off
      </label>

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
              <p className="text-sm text-muted-foreground">
                {o.peopleCount ?? 0} {(o.peopleCount ?? 0) === 1 ? 'person' : 'people'} {'\u00b7'} {o.projectCount ?? 0} {(o.projectCount ?? 0) === 1 ? 'project' : 'projects'}
                {!o.isActive && ' \u00b7 switched off'}
              </p>
              {o.contactEmail && <p className="truncate text-sm text-muted-foreground">{o.contactEmail}</p>}
              {o.contactPhone && <p className="text-sm text-muted-foreground">{o.contactPhone}</p>}
              {mayEdit && <button type="button" onClick={() => setEditing(o)} className="pcpc-btn pcpc-btn-secondary mt-1 min-h-11 text-xs">Edit</button>}
            </div>
          )}
        />
      )}

      {adding && <AddOrganisationDialog onClose={() => setAdding(false)} />}
      {editing && <EditOrganisationDialog organisation={editing} canSwitch={mayManage} onClose={() => setEditing(null)} />}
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

/** Name and contact details, and switching the organisation off or on. The type is fixed once set. The server refuses to switch off an organisation that still has people. */
function EditOrganisationDialog({ organisation, canSwitch, onClose }: { organisation: ApiOrganisation; canSwitch: boolean; onClose: () => void }) {
  const save = useSave();
  const update = useUpdateOrganisation();
  const [name, setName] = useState(organisation.name);
  const [registrationNumber, setRegistrationNumber] = useState(organisation.registrationNumber ?? '');
  const [contactEmail, setContactEmail] = useState(organisation.contactEmail ?? '');
  const [contactPhone, setContactPhone] = useState(organisation.contactPhone ?? '');
  const [saving, setSaving] = useState(false);

  async function run(body: { name?: string; registrationNumber?: string | null; contactEmail?: string | null; contactPhone?: string | null; isActive?: boolean }, done: string) {
    if (saving) return;
    setSaving(true);
    try {
      await save(async () => void (await update.mutateAsync({ id: organisation.id, ...body })), done);
      onClose();
    } catch {
      // The reason was shown. The form stays open.
    } finally {
      setSaving(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) return;
    void run(
      {
        name: name.trim(),
        registrationNumber: registrationNumber.trim() || null,
        contactEmail: contactEmail.trim() || null,
        contactPhone: contactPhone.trim() || null,
      },
      'Organisation saved.',
    );
  }

  return (
    <Modal title={`Edit ${organisation.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {ORG_TYPE_LABEL[organisation.type]} {'\u00b7'} {organisation.peopleCount ?? 0} {(organisation.peopleCount ?? 0) === 1 ? 'person' : 'people'} {'\u00b7'} {organisation.projectCount ?? 0} {(organisation.projectCount ?? 0) === 1 ? 'project' : 'projects'}
        </p>
        <Field label="Name" required>
          <input value={name} onChange={(e) => setName(e.target.value)} className="pcpc-input" required minLength={2} />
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
        <LogoField organisation={organisation} />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          {!canSwitch ? <span /> : organisation.isActive ? (
            <button type="button" disabled={saving} onClick={() => void run({ isActive: false }, 'Organisation switched off.')} className="pcpc-btn pcpc-btn-secondary min-h-11 disabled:opacity-60">
              Switch off
            </button>
          ) : (
            <button type="button" disabled={saving} onClick={() => void run({ isActive: true }, 'Organisation switched on.')} className="pcpc-btn pcpc-btn-secondary min-h-11 disabled:opacity-60">
              Switch on
            </button>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
            <button type="submit" disabled={saving || name.trim().length < 2} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
              {saving ? 'Saving\u2026' : 'Save'}
            </button>
          </div>
        </div>
        {canSwitch && organisation.isActive && <p className="text-xs text-muted-foreground">An organisation can only be switched off when nobody active or invited belongs to it. Switching it off hides it from new projects and invitations; its history stays.</p>}
      </form>
    </Modal>
  );
}

const MAX_LOGO_BYTES = 300 * 1024;

/** The logo printed on the Site Instruction: PLENG's on the left, the client's on the right. PNG or JPEG, up to 300 KB. It is saved as soon as it is chosen. */
function LogoField({ organisation }: { organisation: ApiOrganisation }) {
  const save = useSave();
  const set = useSetOrganisationLogo();
  const remove = useRemoveOrganisationLogo();
  const [has, setHas] = useState(organisation.hasLogo === true);
  const [version, setVersion] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function choose(file: File | undefined) {
    if (!file) return;
    setProblem(null);
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') return setProblem('Choose a PNG or JPEG image.');
    if (file.size > MAX_LOGO_BYTES) return setProblem('The logo must be smaller than 300 KB.');
    setBusy(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
        reader.onerror = () => reject(new Error('The file could not be read'));
        reader.readAsDataURL(file);
      });
      await save(async () => void (await set.mutateAsync({ id: organisation.id, contentType: file.type as 'image/png' | 'image/jpeg', dataBase64 })), 'Logo saved.');
      setHas(true);
      setVersion((n) => n + 1);
    } catch {
      // The reason was shown.
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setBusy(true);
    try {
      await save(async () => void (await remove.mutateAsync(organisation.id)), 'Logo removed.');
      setHas(false);
    } catch {
      // The reason was shown.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label="Logo for printed forms" hint="PNG or JPEG, up to 300 KB. A wide logo on a plain or transparent background prints best.">
      <div className="flex flex-wrap items-center gap-3">
        {has ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed-in, same-origin image; the optimiser cannot fetch it
          <img src={`/api/v1/organisations/${organisation.id}/logo?v=${version}`} alt={`${organisation.name} logo`} className="h-12 max-w-40 rounded border border-border bg-white object-contain p-1" />
        ) : (
          <span className="text-sm text-muted-foreground">No logo yet. The name is printed instead.</span>
        )}
        <label className="pcpc-btn pcpc-btn-secondary min-h-11 cursor-pointer text-xs">
          {has ? 'Replace' : 'Choose image'}
          <input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={busy} onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ''; }} aria-label="Logo image" />
        </label>
        {has && <button type="button" disabled={busy} onClick={() => void clear()} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs disabled:opacity-60">Remove</button>}
      </div>
      {problem && <p role="alert" className="mt-1 text-xs font-semibold text-danger">{problem}</p>}
    </Field>
  );
}
