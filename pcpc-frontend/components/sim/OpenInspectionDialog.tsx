'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { startOfWorkingDay } from '@/lib/calendar';
import { OFFERED_VISIT_TYPES, VISIT_TYPE_LABEL } from '@/lib/format';
import type { SiteReportKind, SiteVisitType } from '@/types/api';

export interface OpenInspectionValues {
  /** Only when the dialog was asked to let the person choose the project (the first page). */
  projectId?: string;
  visitType: SiteVisitType;
  purpose: string;
  locationText?: string;
  constructionStage?: string;
  scheduledAt?: string;
  emergencyReason?: string;
  /** The optional checklist: what this sheet is. */
  reportKinds?: SiteReportKind[];
}

/**
 * Opens an inspection's SIM page. There is nothing to request and nobody to approve: anyone on the project except the client may
 * open one, of any kind, and as many as the project needs.
 */
export function OpenInspectionDialog({
  onConfirm,
  onClose,
  projects,
  defaultDate,
  defaultProjectId,
}: {
  onConfirm: (values: OpenInspectionValues) => Promise<void>;
  onClose: () => void;
  /** When given, the person chooses which project the inspection is for (the first page). Inside a project it is left out. */
  projects?: { id: string; label: string }[];
  /** A day (YYYY-MM-DD) to fill "When" with, as the calendar does when a day is chosen. */
  defaultDate?: string;
  /** The project to start on when the person chose one before opening the dialog. */
  defaultProjectId?: string;
}) {
  const [projectId, setProjectId] = useState(projects?.length === 1 ? projects[0]!.id : projects?.some((project) => project.id === defaultProjectId) ? defaultProjectId! : '');
  const [visitType, setVisitType] = useState<SiteVisitType>('routine');
  const [purpose, setPurpose] = useState('');
  const [place, setPlace] = useState('');
  const [stage, setStage] = useState('');
  const [when, setWhen] = useState(defaultDate ? startOfWorkingDay(defaultDate) : '');
  const [note, setNote] = useState('');
  const [kinds, setKinds] = useState<SiteReportKind[]>([]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (projects && !projectId) return setProblem('Choose the project.');
    if (purpose.trim().length < 3) return setProblem('Say what the inspection is for.');
    setProblem(null);
    setSaving(true);
    try {
      await onConfirm({
        ...(projects ? { projectId } : {}),
        visitType,
        purpose: purpose.trim(),
        ...(place.trim() ? { locationText: place.trim() } : {}),
        ...(stage.trim() ? { constructionStage: stage.trim() } : {}),
        ...(when ? { scheduledAt: new Date(when).toISOString() } : {}),
        ...(visitType === 'emergency' && note.trim() ? { emergencyReason: note.trim() } : {}),
        ...(kinds.length > 0 ? { reportKinds: kinds } : {}),
      });
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="New inspection" onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        {projects && (
          <Field label="Which project?" required>
            <select className="pcpc-input" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">Choose a project</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.label}</option>)}
            </select>
          </Field>
        )}
        <p className="text-xs text-muted-foreground">Its Site Instruction Manual page opens at once. The consultants and the clerk of works write on it, everyone on the project reads it, and the project manager closes it.</p>
        <Field label="Kind of inspection" required>
          <select className="pcpc-input" value={visitType} onChange={(event) => setVisitType(event.target.value as SiteVisitType)}>
            {OFFERED_VISIT_TYPES.map((type) => <option key={type} value={type}>{VISIT_TYPE_LABEL[type]}</option>)}
          </select>
        </Field>
        <Field label="What is it for?" required>
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={2000} value={purpose} onChange={(event) => setPurpose(event.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Where">
            <input className="pcpc-input" maxLength={500} value={place} placeholder="For example: Level 3" onChange={(event) => setPlace(event.target.value)} />
          </Field>
          <Field label="Construction stage">
            <input className="pcpc-input" maxLength={200} value={stage} placeholder="For example: Superstructure" onChange={(event) => setStage(event.target.value)} />
          </Field>
        </div>
        <Field label="When (if not now)">
          <input type="datetime-local" className="pcpc-input" value={when} onChange={(event) => setWhen(event.target.value)} />
        </Field>
        {visitType === 'emergency' && (
          <Field label="Why the emergency? (optional)">
            <textarea className="pcpc-input h-auto py-2" rows={2} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
        )}
        <fieldset>
          <legend className="pcpc-eyebrow mb-1">This sheet is a (optional)</legend>
          <div className="flex flex-wrap gap-x-5">
            {([['site_report', 'Site report'], ['site_instruction', 'Site instructions'], ['site_incident', 'Site incident']] as const).map(([key, label]) => (
              <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={kinds.includes(key)} onChange={() => setKinds((current) => (current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key]))} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Opening\u2026' : 'Open inspection'}</button>
        </div>
      </form>
    </Modal>
  );
}
