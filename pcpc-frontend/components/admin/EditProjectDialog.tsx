'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { PHASE_LABEL } from '@/lib/format';
import { buildProjectChanges, formFromProject, projectFormProblem, type ProjectForm } from '@/lib/project-edit';
import { useUpdateProject } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { Project, ProjectPhase } from '@/types/api';

const PHASES = Object.keys(PHASE_LABEL) as ProjectPhase[];

/** Only the project manager gets here. The reference is fixed once a project exists, so it is shown but cannot be changed. */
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
        <p className="text-xs text-muted-foreground">{`Reference ${project.reference} cannot be changed. Every change is recorded with your name.`}</p>
        <Field label="Project name" required>
          <input className="pcpc-input" value={form.name} maxLength={200} onChange={(event) => set('name', event.target.value)} />
        </Field>
        <Field label="Location">
          <input className="pcpc-input" value={form.locationText} maxLength={500} onChange={(event) => set('locationText', event.target.value)} />
        </Field>
        <Field label="Beneficiary" hint="Only when the project is for someone other than the client, for example the school a foundation builds classrooms for. It is printed on the Site Instruction.">
          <input className="pcpc-input" value={form.beneficiary} maxLength={200} onChange={(event) => set('beneficiary', event.target.value)} />
        </Field>
        <Field label="Phase">
          <select className="pcpc-input" value={form.phase} onChange={(event) => set('phase', event.target.value as ProjectPhase)}>
            {PHASES.map((phase) => <option key={phase} value={phase}>{PHASE_LABEL[phase]}</option>)}
          </select>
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
