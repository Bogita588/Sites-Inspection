'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { PHASE_LABEL } from '@/lib/format';
import { useChangePhase } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { PhaseHistoryEntry, Project, ProjectPhase } from '@/types/api';

const PHASES = Object.keys(PHASE_LABEL) as ProjectPhase[];

/** Today's date where PLENG works, as YYYY-MM-DD (the server uses the same day). */
export const todayInNairobi = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date());

/** The phase a project on hold came from, so "Resume" can offer it first. */
export function phaseBeforeHold(history: PhaseHistoryEntry[] | undefined): ProjectPhase | null {
  const last = history?.[history.length - 1];
  return last && last.toPhase === 'on_hold' ? last.fromPhase : null;
}

/** Whether a change needs a note: putting a project on hold, or reopening a closed one. */
export const noteRequired = (current: ProjectPhase, next: ProjectPhase): boolean => next === 'on_hold' || current === 'closed';

/**
 * Moves a project to another phase. Phases are not a sequence, so any phase may be chosen. The day it really began may be an earlier
 * day (never a future one). A note is required to put a project on hold or to reopen a closed one.
 */
export function ChangePhaseDialog({ project, history, suggested, onClose }: { project: Project; history: PhaseHistoryEntry[] | undefined; suggested?: ProjectPhase; onClose: () => void }) {
  const save = useSave();
  const change = useChangePhase(project.id);
  const current = project.lifecyclePhase;
  const resumeTo = phaseBeforeHold(history);
  const [phase, setPhase] = useState<ProjectPhase | ''>(suggested && suggested !== current ? suggested : current === 'on_hold' && resumeTo ? resumeTo : '');
  const [date, setDate] = useState(todayInNairobi());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const needsNote = phase !== '' && noteRequired(current, phase);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!phase) return setProblem('Choose the new phase.');
    if (needsNote && note.trim().length < 3) return setProblem(current === 'closed' ? 'Say why the project is being reopened.' : 'Say why the project is being put on hold.');
    if (date > todayInNairobi()) return setProblem('The new phase cannot begin in the future.');
    setProblem(null);
    setSaving(true);
    try {
      await save(
        async () => void (await change.mutateAsync({ expectedVersion: project.version, toPhase: phase, effectiveDate: date, ...(note.trim() ? { note: note.trim() } : {}) })),
        `Phase changed to ${PHASE_LABEL[phase]}.`,
      );
      onClose();
    } catch {
      // The reason was shown (for example: someone else changed it first). The form stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Change phase" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm">
          {project.reference} is now in <strong>{PHASE_LABEL[current]}</strong>.
          {current === 'on_hold' && resumeTo && <> It was in {PHASE_LABEL[resumeTo]} before it was put on hold.</>}
        </p>
        <Field label={current === 'on_hold' ? 'Resume in, or move to' : 'New phase'} required>
          <select className="pcpc-input" value={phase} onChange={(event) => setPhase(event.target.value as ProjectPhase | '')}>
            <option value="">Choose the phase</option>
            {PHASES.filter((p) => p !== current).map((p) => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
          </select>
        </Field>
        <Field label="Began on" hint="Today, or the earlier day it really began. It cannot be in the future.">
          <input type="date" className="pcpc-input" value={date} max={todayInNairobi()} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <Field label={needsNote ? 'Why' : 'Note (optional)'} required={needsNote}>
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        {problem && <p role="alert" className="text-sm font-semibold text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Saving…' : 'Change phase'}</button>
        </div>
      </form>
    </Modal>
  );
}
