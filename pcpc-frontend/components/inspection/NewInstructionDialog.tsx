'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { SavedNote } from '@/components/ui/SavedNote';
import { SketchField } from '@/components/ui/SketchField';
import { INSTRUCTION_TYPE_INFO, INSTRUCTION_TYPES } from '@/lib/instruction-types';
import type { InstructionType, ProjectOrganisation } from '@/types/api';
import type { Discipline, Observation, SiteInstruction, SiteVisit } from '@/types/view';

export interface InstructionFormData {
  title?: string;
  body: string;
  instructionType: InstructionType;
  followsInstructionId?: string;
  dueDate: string;
  disciplineId?: string;
  siteVisitId?: string;
  observationId?: string;
  /** The accepted client suggestion it is written from. */
  suggestionId?: string;
  assignedProjectOrganisationId?: string;
  issueImmediately: boolean;
  /** Sketches drawn for it (PNG files). They go up with the instruction, before it is issued. */
  sketches?: File[];
}

interface Props {
  disciplines: Discipline[];
  /** The discipline the form starts with: the author's own. The author can choose another. */
  defaultDisciplineId?: string;
  organisations: ProjectOrganisation[];
  /** The inspections an instruction can be linked to. */
  siteVisits: SiteVisit[];
  observations: Observation[];
  /** The instructions of the project, to name the one a follow-up follows. */
  instructions?: SiteInstruction[];
  /** From a Site Instruction Manual page, the inspection is already chosen and cannot be changed. On the Instructions page it is left open to choose. */
  fixedVisitId?: string;
  /** The inspection to start with, which can still be changed (for example when the instruction answers an observation). */
  initialVisitId?: string;
  initialObservationId?: string;
  /** The accepted suggestion this instruction is written from. It cannot be changed here. */
  suggestionId?: string;
  suggestionReference?: string;
  /** Wording to start from (for example, when an instruction is written from an observation). */
  initial?: { title?: string; body?: string; disciplineId?: string };
  followsInstructionId?: string;
  /** Saves, or throws. The dialog closes only when it succeeds, and keeps everything typed when it does not. */
  onSave: (data: InstructionFormData) => Promise<void>;
  onClose: () => void;
}

/**
 * The one dialog for issuing an instruction: used on the Instructions page and on a Site Instruction Manual page, so it looks and works
 * the same in both. The only difference is the link to the inspection: fixed from a page, open to choose elsewhere.
 */
export function NewInstructionDialog({ disciplines, defaultDisciplineId = '', organisations, siteVisits, observations, instructions = [], fixedVisitId, initialVisitId, initialObservationId, suggestionId, suggestionReference, initial, followsInstructionId, onSave, onClose }: Props) {
  const contractorOrganisations = organisations.filter((organisation) => organisation.projectRole === 'contractor');
  const followed = followsInstructionId ? instructions.find((entry) => entry.id === followsInstructionId) : undefined;
  const [type, setType] = useState<InstructionType | ''>(followed?.instructionType ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [dueDate, setDueDate] = useState(() => {
    // Five days from today, unless it is changed.
    const day = new Date();
    day.setDate(day.getDate() + 5);
    return day.toISOString().slice(0, 10);
  });
  const [disciplineId, setDisciplineId] = useState(initial?.disciplineId ?? defaultDisciplineId);
  const [organisationId, setOrganisationId] = useState(contractorOrganisations.length === 1 ? contractorOrganisations[0]!.id : '');
  const [visitId, setVisitId] = useState(fixedVisitId ?? initialVisitId ?? '');
  const [observationId, setObservationId] = useState(initialObservationId ?? '');
  const [issueNow, setIssueNow] = useState(true);
  const [sketches, setSketches] = useState<File[]>([]);
  const [saved, setSaved] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    await save(false);
  }

  /** Saves. With "again", the form stays open for the next one and keeps what the records share. */
  async function save(again: boolean) {
    if (saving) return;
    if (!type) return setProblem('Choose what the instruction is for.');
    if (!body.trim()) return setProblem('Write the instruction.');
    if (!dueDate) return setProblem('Give the instruction a deadline.');
    setProblem(null);
    setSaving(true);
    try {
      await onSave({
        ...(title.trim() ? { title: title.trim() } : {}),
        body: body.trim(),
        instructionType: type,
        ...(followsInstructionId ? { followsInstructionId } : {}),
        dueDate,
        ...(disciplineId ? { disciplineId } : {}),
        ...(visitId ? { siteVisitId: visitId } : {}),
        ...(observationId ? { observationId } : {}),
        ...(suggestionId ? { suggestionId } : {}),
        ...(organisationId ? { assignedProjectOrganisationId: organisationId } : {}),
        issueImmediately: issueNow,
        ...(sketches.length > 0 ? { sketches } : {}),
      });
      if (again) {
        // The type, deadline, contractor and the observation stay: several instructions often answer the same finding.
        setBody('');
        setTitle('');
        setSketches([]);
        setSaved((count) => count + 1);
        document.getElementById('new-instruction-body')?.focus();
      } else onClose();
    } catch {
      // The page has already said why. The form stays open so nothing typed is lost.
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-6" role="dialog" aria-modal="true" aria-label="Issue Site Instruction">
      <div className="pcpc-card flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border bg-sunken/40 p-4">
          <div className="flex items-center gap-2">
            <Icon name="clipboard" className="size-5 text-primary" />
            <h3 className="font-bold text-foreground">Issue Site Instruction</h3>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Icon name="close" className="size-5" />
          </button>
        </div>

        <form onSubmit={submit} noValidate className="space-y-4 overflow-y-auto p-4 sm:p-6">
          {suggestionReference && <p className="rounded-md border border-border bg-surface p-2 text-xs">{`Written from the client's suggestion ${suggestionReference}. The suggestion itself is not changed.`}</p>}
          <div>
            <label htmlFor="new-instruction-type" className="pcpc-eyebrow mb-1 block">What is it for? *</label>
            <select id="new-instruction-type" value={type} onChange={(event) => setType(event.target.value as InstructionType | '')} className="pcpc-input text-xs">
              <option value="">Choose a type</option>
              {INSTRUCTION_TYPES.map((entry) => <option key={entry} value={entry}>{INSTRUCTION_TYPE_INFO[entry].label}</option>)}
            </select>
            <p className="mt-1 text-xs italic text-muted-foreground">Fixed once the instruction is issued.</p>
          </div>

          {followsInstructionId && (
            <p className="rounded border border-info/30 bg-info-soft/30 p-2 text-xs text-muted-foreground">
              {`This is a follow-up to ${followed?.reference ?? 'an earlier instruction'}. The contractor has already acknowledged it, so it cannot be edited; this instruction carries the change.`}
            </p>
          )}

          <div>
            <label htmlFor="new-instruction-body" className="pcpc-eyebrow mb-1 block">Detailed Technical Directive *</label>
            <textarea
              id="new-instruction-body"
              rows={4}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Specify exact contractual instructions, drawings, required rectification standards, and conditions to be met..."
              className="pcpc-input h-auto py-2 text-xs"
            />
            <p className="mt-1 text-xs italic text-muted-foreground">After the contractor acknowledges it, this text can no longer be edited.</p>
          </div>

          <SketchField files={sketches} onChange={setSketches} hint="Draw it with a finger or a pen, or add a photo of the work to the board and sketch over it. The contractor sees it with the instruction." />

          <div>
            <label htmlFor="new-instruction-title" className="pcpc-eyebrow mb-1 block">Title (optional)</label>
            <input id="new-instruction-title" type="text" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Left empty, it is taken from the first line above" className="pcpc-input text-xs" />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-instruction-due" className="pcpc-eyebrow mb-1 block">Deadline *</label>
              <input id="new-instruction-due" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="pcpc-input text-xs" />
            </div>
          </div>

          <div>
            <label htmlFor="new-instruction-discipline" className="pcpc-eyebrow mb-1 block">Engineering Discipline</label>
            <select id="new-instruction-discipline" value={disciplineId} onChange={(event) => setDisciplineId(event.target.value)} className="pcpc-input text-xs">
              <option value="">Not specified</option>
              {disciplines.map((entry) => <option key={entry.id} value={entry.id}>{`${entry.code} \u2014 ${entry.name}`}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="new-instruction-contractor" className="pcpc-eyebrow mb-1 block">Assigned Contractor</label>
            <select id="new-instruction-contractor" value={organisationId} onChange={(event) => setOrganisationId(event.target.value)} className="pcpc-input text-xs">
              <option value="">Not assigned yet</option>
              {contractorOrganisations.map((entry) => <option key={entry.id} value={entry.id}>{entry.organisationName}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-instruction-visit" className="pcpc-eyebrow mb-1 block">Link to Site Visit</label>
              <select id="new-instruction-visit" value={visitId} disabled={Boolean(fixedVisitId)} onChange={(event) => setVisitId(event.target.value)} className="pcpc-input text-xs disabled:opacity-70">
                <option value="">None (Independent Instruction)</option>
                {siteVisits.map((visit) => <option key={visit.id} value={visit.id}>{`${visit.reference} \u2014 ${visit.purpose.slice(0, 30)}...`}</option>)}
              </select>
              {fixedVisitId && <p className="mt-1 text-xs italic text-muted-foreground">This instruction goes on this page.</p>}
            </div>
            <div>
              <label htmlFor="new-instruction-observation" className="pcpc-eyebrow mb-1 block">Link to Observation</label>
              <select id="new-instruction-observation" value={observationId} onChange={(event) => setObservationId(event.target.value)} className="pcpc-input text-xs">
                <option value="">None (General Directive)</option>
                {observations.map((entry) => <option key={entry.id} value={entry.id}>{`${entry.reference} \u2014 ${entry.description.slice(0, 30)}...`}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input type="checkbox" checked={issueNow} onChange={(event) => setIssueNow(event.target.checked)} className="size-4 rounded border-input text-primary focus:ring-primary" />
              <span className="font-semibold text-foreground">Issue immediately to contractor (skip draft status)</span>
            </label>
          </div>

          {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
          <SavedNote count={saved} what={saved === 1 ? 'instruction' : 'instructions'} />

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
            <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary text-xs">{saved > 0 ? 'Done' : 'Cancel'}</button>
            <button type="button" disabled={saving} onClick={() => void save(true)} className="pcpc-btn pcpc-btn-secondary text-xs disabled:opacity-60">{issueNow ? 'Issue and add another' : 'Save and add another'}</button>
            <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary text-xs disabled:opacity-60">
              {saving ? 'Saving...' : issueNow ? 'Issue Instruction' : 'Save as Draft'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
