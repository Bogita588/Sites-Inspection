'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { OrganisationChooser } from '@/components/admin/OrganisationChooser';
import { TeamPicker } from '@/components/admin/TeamPicker';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { KENYA_COUNTIES } from '@/lib/counties';
import { PHASE_LABEL } from '@/lib/format';
import { hasSystemPermission } from '@/lib/portal';
import { normaliseReference, parseBudget, referenceProblem } from '@/lib/project-edit';
import { useCreateOrganisation, useCreateProject, useOrganisations, useUsers } from '@/lib/queries';
import { useOptionalSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ProjectPhase } from '@/types/api';

const PHASES = Object.keys(PHASE_LABEL) as ProjectPhase[];

/**
 * Starts a project from the company's project list. The Project ID (MF-02-24, SF-1...) is typed, not generated. The Project Lead or
 * administrator picks the client and the project manager here; the project manager then builds the team.
 */
export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const save = useSave();
  const create = useCreateProject();
  const createOrganisation = useCreateOrganisation();
  const session = useOptionalSession()?.session ?? null;
  const organisations = useOrganisations();
  const users = useUsers();

  const [reference, setReference] = useState('');
  const [name, setName] = useState('');
  const [clientId, setClientId] = useState('');
  const [contractorId, setContractorId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [clientPhase, setClientPhase] = useState('');
  const [county, setCounty] = useState('');
  const [locationText, setLocationText] = useState('');
  const [beneficiary, setBeneficiary] = useState('');
  const [phase, setPhase] = useState<ProjectPhase>('design_stage');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [budget, setBudget] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Once the project exists, someone who may build teams can choose the people straight away; the Project Lead leaves that to the manager.
  const [created, setCreated] = useState<{ address: string; id: string } | null>(null);

  const contractors = useMemo(() => (organisations.data ?? []).filter((organisation) => organisation.type === 'contractor'), [organisations.data]);
  const clients = useMemo(() => (organisations.data ?? []).filter((organisation) => organisation.type === 'client'), [organisations.data]);
  const plengIds = useMemo(() => new Set((organisations.data ?? []).filter((organisation) => organisation.type === 'pleng').map((organisation) => organisation.id)), [organisations.data]);
  const managers = useMemo(() => (users.data ?? []).filter((person) => plengIds.has(person.organisationId) && person.status !== 'disabled'), [users.data, plengIds]);

  const mayBuildTeam = hasSystemPermission(session, 'project:manage_members');
  const ready = referenceProblem(reference) === null && name.trim().length >= 2 && clientId !== '' && managerId !== '';

  /** Adds an organisation that is missing from the list, and returns its id so it is chosen straight away. */
  async function addOrganisation(name: string, type: 'client' | 'contractor'): Promise<string> {
    let id = '';
    await save(async () => {
      id = (await createOrganisation.mutateAsync({ name, type })).id;
    }, type === 'client' ? 'Client added.' : 'Contractor added.');
    return id;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const idProblem = referenceProblem(reference);
    if (idProblem) return setProblem(idProblem);
    if (start && end && end < start) return setProblem('The planned end date is before the start date.');
    const amount = parseBudget(budget);
    if (amount === undefined) return setProblem('The budget must be an amount in KES with at most 2 decimals.');
    setProblem(null);
    setSaving(true);
    try {
      let address = '';
      let id = '';
      await save(async () => {
        const project = await create.mutateAsync({
          reference: normaliseReference(reference),
          name: name.trim(),
          clientOrganisationId: clientId,
          contractorOrganisationId: contractorId || undefined,
          projectManagerUserId: managerId,
          clientPhase: clientPhase.trim() || undefined,
          county: county || undefined,
          budget: amount ?? undefined,
          description: description.trim() || undefined,
          locationText: locationText.trim() || undefined,
          beneficiary: beneficiary.trim() || undefined,
          lifecyclePhase: phase,
          plannedStartDate: start || undefined,
          plannedEndDate: end || undefined,
        });
        address = project.slug ?? project.id;
        id = project.id;
      }, 'Project created.');
      if (address) setCreated({ address, id });
    } catch {
      // The reason was shown (for example: that Project ID is already used). The form stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  const finish = (toTeam: boolean) => {
    onClose();
    if (created) router.push(toTeam ? `/projects/${created.address}/team` : `/projects/${created.address}`);
  };

  if (created) {
    const manager = managers.find((person) => person.id === managerId);
    if (!mayBuildTeam) {
      return (
        <Modal title="Project created" onClose={() => finish(false)}>
          <p className="mb-4 text-sm">
            {manager ? <strong>{manager.fullName}</strong> : 'The project manager'} is the project manager and will now build the team from the Team page.
          </p>
          <div className="flex justify-end border-t border-border pt-4">
            <button type="button" onClick={() => finish(false)} className="pcpc-btn pcpc-btn-primary min-h-11">Open project</button>
          </div>
        </Modal>
      );
    }
    return (
      <Modal title="Who works on this project?" onClose={() => finish(true)}>
        <p className="mb-3 text-sm text-muted-foreground">Tick the people. Their organisations join the project by themselves. You can add more people later from the Team page.</p>
        <TeamPicker
          projectId={created.id}
          alreadyOnProject={new Set([managerId])}
          submitLabel="Add to project"
          secondaryLabel="Skip for now"
          onSecondary={() => finish(true)}
          onDone={() => finish(true)}
        />
      </Modal>
    );
  }

  return (
    <Modal title="New project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project ID" required hint="From the company project list, for example MF-02-24. It cannot be changed later.">
            <input value={reference} onChange={(e) => setReference(e.target.value)} className="pcpc-input uppercase" autoComplete="off" maxLength={40} />
          </Field>
          <Field label="Project name" required>
            <input value={name} onChange={(e) => setName(e.target.value)} className="pcpc-input" autoComplete="off" maxLength={200} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <OrganisationChooser kind="client" required options={clients} value={clientId} onChange={setClientId} onCreate={(name) => addOrganisation(name, 'client')} mayCreate />
          <Field label="Project manager" required hint="A PLENG person with an account. They build the team.">
            <select value={managerId} onChange={(e) => setManagerId(e.target.value)} className="pcpc-input">
              <option value="">Choose the project manager</option>
              {managers.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
            </select>
          </Field>
        </div>

        <OrganisationChooser kind="contractor" options={contractors} value={contractorId} onChange={setContractorId} onCreate={(name) => addOrganisation(name, 'contractor')} mayCreate />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phase" required>
            <select value={phase} onChange={(e) => setPhase(e.target.value as ProjectPhase)} className="pcpc-input">
              {PHASES.map((p) => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
            </select>
          </Field>
          <Field label="Client phase" hint="The client's own phase or batch, for example 10. Leave empty if they have none.">
            <input value={clientPhase} onChange={(e) => setClientPhase(e.target.value)} className="pcpc-input" autoComplete="off" maxLength={80} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="County">
            <select value={county} onChange={(e) => setCounty(e.target.value)} className="pcpc-input">
              <option value="">Not set</option>
              {KENYA_COUNTIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Location" hint="Town, plot or site detail.">
            <input value={locationText} onChange={(e) => setLocationText(e.target.value)} className="pcpc-input" autoComplete="off" />
          </Field>
        </div>

        <Field label="Beneficiary" hint="Only when the project is for someone other than the client, for example a school. It is printed on the Site Instruction.">
          <input value={beneficiary} onChange={(e) => setBeneficiary(e.target.value)} className="pcpc-input" autoComplete="off" maxLength={200} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Planned start">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="pcpc-input" />
          </Field>
          <Field label="Planned end">
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="pcpc-input" />
          </Field>
          <Field label="Budget (KES)" hint="Seen by PLENG only.">
            <input value={budget} onChange={(e) => setBudget(e.target.value)} className="pcpc-input" inputMode="decimal" autoComplete="off" />
          </Field>
        </div>
        <Field label="Description">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="pcpc-input h-auto py-2" />
        </Field>
        {problem && <p role="alert" className="text-sm font-semibold text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || !ready} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Creating…' : 'Create project'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
