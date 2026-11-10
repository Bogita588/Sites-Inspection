'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { PHASE_LABEL } from '@/lib/format';
import { useCreateProject } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ProjectPhase } from '@/types/api';

const PHASES = Object.keys(PHASE_LABEL) as ProjectPhase[];

/** A reference people can say aloud, for example PRJ-2026-004. The server rejects duplicates. */
export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const save = useSave();
  const create = useCreateProject();
  const [reference, setReference] = useState('');
  const [name, setName] = useState('');
  const [locationText, setLocationText] = useState('');
  const [phase, setPhase] = useState<ProjectPhase>('implementation');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (start && end && end < start) {
      setProblem('The planned end date is before the start date.');
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      let createdId = '';
      await save(async () => {
        const project = await create.mutateAsync({
          reference: reference.trim(),
          name: name.trim(),
          description: description.trim() || undefined,
          locationText: locationText.trim() || undefined,
          lifecyclePhase: phase,
          plannedStartDate: start || undefined,
          plannedEndDate: end || undefined,
        });
        createdId = project.id;
      }, 'Project created. Now add its organisations and people.');
      onClose();
      // Straight to the team, where organisations and people are added.
      if (createdId) router.push(`/projects/${createdId}/team`);
    } catch {
      // The reason was shown. The form stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="New project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reference" required hint="For example PRJ-2026-004">
            <input value={reference} onChange={(e) => setReference(e.target.value)} className="pcpc-input" autoComplete="off" required minLength={3} maxLength={40} />
          </Field>
          <Field label="Phase" required>
            <select value={phase} onChange={(e) => setPhase(e.target.value as ProjectPhase)} className="pcpc-input">
              {PHASES.map((p) => (
                <option key={p} value={p}>{PHASE_LABEL[p]}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Project name" required>
          <input value={name} onChange={(e) => setName(e.target.value)} className="pcpc-input" autoComplete="off" required minLength={2} />
        </Field>
        <Field label="Location">
          <input value={locationText} onChange={(e) => setLocationText(e.target.value)} className="pcpc-input" autoComplete="off" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Planned start">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="pcpc-input" />
          </Field>
          <Field label="Planned end">
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="pcpc-input" />
          </Field>
        </div>
        <Field label="Description">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="pcpc-input h-auto py-2" />
        </Field>
        {problem && <p role="alert" className="text-sm font-semibold text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || reference.trim().length < 3 || name.trim().length < 2} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Creating\u2026' : 'Create project'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
