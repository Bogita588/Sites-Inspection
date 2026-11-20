'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { KENYA_COUNTIES } from '@/lib/counties';
import { buildProjectChanges, formFromProject, projectFormProblem, type ProjectForm } from '@/lib/project-edit';
import { useUpdateProject } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { Project } from '@/types/api';


/** The ICT administrator, the Project Lead and the project manager of the project get here. The Project ID is fixed once a project exists, so it is shown but cannot be changed. */
export function EditProjectDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const save = useSave();
  const update = useUpdateProject(project.id);
  const [form, setForm] = useState<ProjectForm>(() => formFromProject(project));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const set = <K extends keyof ProjectForm>(key: K, value: ProjectForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const invalid = projectFormProblem(form);
    if (invalid) return setProblem(invalid);
    const changes = buildProjectChanges(project, form);
    if (Object.keys(changes).length === 0) return setProblem('Nothing has changed.');
    setProblem(null);
    setSaving(true);
    try {
      await save(async () => void (await update.mutateAsync({ expectedVersion: project.version, ...(form.reason.trim() ? { reason: form.reason.trim() } : {}), ...changes })), 'Project details updated.');
      onClose();
    } catch {
      // The reason was shown (for example: someone else changed it first). The form stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Edit project details" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-xs text-muted-foreground">{`Project ID ${project.reference} cannot be changed. Every change is recorded with your name.`}</p>
        <Field label="Project name" required>
          <input className="pcpc-input" value={form.name} maxLength={200} onChange={(event) => set('name', event.target.value)} />
        </Field>
        <Field label="Location">
          <input className="pcpc-input" value={form.locationText} maxLength={500} onChange={(event) => set('locationText', event.target.value)} />
        </Field>
        <Field label="Beneficiary" hint="Only when the project is for someone other than the client, for example the school a foundation builds classrooms for. It is printed on the Site Instruction.">
          <input className="pcpc-input" value={form.beneficiary} maxLength={200} onChange={(event) => set('beneficiary', event.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="County">
            <select className="pcpc-input" value={form.county} onChange={(event) => set('county', event.target.value)}>
              <option value="">Not set</option>
              {KENYA_COUNTIES.map((county) => <option key={county} value={county}>{county}</option>)}
            </select>
          </Field>
          <Field label="Client phase" hint="The client's own phase or batch, for example 10.">
            <input className="pcpc-input" value={form.clientPhase} maxLength={80} onChange={(event) => set('clientPhase', event.target.value)} />
          </Field>
        </div>
        <Field label="Budget (KES)">
          <input className="pcpc-input" inputMode="decimal" value={form.budget} onChange={(event) => set('budget', event.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Planned start">
            <input type="date" className="pcpc-input" value={form.start} onChange={(event) => set('start', event.target.value)} />
          </Field>
          <Field label="Planned end">
            <input type="date" className="pcpc-input" value={form.end} onChange={(event) => set('end', event.target.value)} />
          </Field>
        </div>
        <Field label="Description">
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={2000} value={form.description} onChange={(event) => set('description', event.target.value)} />
        </Field>
        <Field label="Why are you changing it? (optional)">
          <input className="pcpc-input" value={form.reason} maxLength={1000} onChange={(event) => set('reason', event.target.value)} />
        </Field>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Saving\u2026' : 'Save changes'}</button>
        </div>
      </form>
    </Modal>
  );
}
