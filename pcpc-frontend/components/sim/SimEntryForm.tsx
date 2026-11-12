'use client';

import { useState } from 'react';

import { EvidencePicker } from '@/components/sim/EvidencePicker';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { CATEGORY_LABEL, DEFECT_SEVERITY_LABEL, INSTRUCTION_PRIORITY_LABEL, VISIBILITY_LABEL } from '@/lib/format';
import {
  KIND_LABEL,
  KIND_PLURAL,
  defaultPriority,
  defaultSeverity,
  draftProblems,
  draftsToSave,
  newDraft,
  type DefectDraft,
  type Draft,
  type InstructionDraft,
  type ItemKind,
  type ObservationDraft,
} from '@/lib/sim';
import type { DefectSeverity, InstructionPriority, ProjectOrganisation, RecordCategory, Visibility } from '@/types/api';
import type { Discipline } from '@/types/view';

interface Props {
  /** For the title: "SV-0004". */
  visitReference: string;
  /** Which kinds of entry this person may add (the server enforces the same). */
  kinds: ItemKind[];
  /** May this person issue an instruction straight away? */
  mayIssue: boolean;
  disciplines: Discipline[];
  /** The organisations on the project, to say who an instruction is for. */
  organisations: ProjectOrganisation[];
  /** Saves everything, or throws. The form closes only when it succeeds, and keeps everything typed when it does not. */
  onSave: (drafts: Draft[]) => Promise<void>;
  onClose: () => void;
}

const CATEGORIES = Object.keys(CATEGORY_LABEL) as RecordCategory[];
const AUDIENCES = Object.keys(VISIBILITY_LABEL) as Visibility[];
const SEVERITIES: DefectSeverity[] = ['low', 'medium', 'high', 'critical'];
const PRIORITIES: InstructionPriority[] = ['low', 'medium', 'high', 'critical'];

const snippet = (value: string): string => (value.trim().length > 40 ? `${value.trim().slice(0, 40)}...` : value.trim());

/**
 * The one form for a visit's SIM page. Observations, defects and instructions are written together and saved together: either
 * everything reaches the server, or nothing does and every card stays as typed.
 */
export function SimEntryForm({ visitReference, kinds, mayIssue, disciplines, organisations, onSave, onClose }: Props) {
  const [drafts, setDrafts] = useState<Draft[]>(() => (kinds[0] ? [newDraft(kinds[0])] : []));
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);

  const problems = draftProblems(drafts);
  const toSave = draftsToSave(drafts);
  const counts = (kind: ItemKind) => toSave.filter((draft) => draft.kind === kind).length;

  const update = (key: string, changes: Partial<Draft>) => setDrafts((current) => current.map((draft) => (draft.key === key ? ({ ...draft, ...changes } as Draft) : draft)));
  const add = (kind: ItemKind) => setDrafts((current) => [...current, newDraft(kind, current)]);
  const remove = (key: string) => setDrafts((current) => current.filter((draft) => draft.key !== key));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (toSave.length === 0 || Object.keys(problems).length > 0) return;
    setSaving(true);
    try {
      await onSave(drafts);
      onClose();
    } catch {
      // The page has already told the person what went wrong; everything stays as typed so they can try again.
    } finally {
      setSaving(false);
    }
  }

  const summary = (['observation', 'defect', 'instruction'] as const)
    .filter((kind) => counts(kind) > 0)
    .map((kind) => `${counts(kind)} ${counts(kind) === 1 ? KIND_LABEL[kind].toLowerCase() : KIND_PLURAL[kind]}`)
    .join(', ');

  const observationsHere = drafts.filter((draft): draft is ObservationDraft => draft.kind === 'observation' && draft.description.trim().length > 0);
  const defectsHere = drafts.filter((draft): draft is DefectDraft => draft.kind === 'defect' && draft.title.trim().length > 0);
  const contractorOrganisations = organisations.filter((organisation) => organisation.projectRole === 'contractor');

  const common = (draft: Draft) => (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Location">
          <input className="pcpc-input" value={draft.locationText} maxLength={500} placeholder="For example: Level 3, grid B3" onChange={(event) => update(draft.key, { locationText: event.target.value })} />
        </Field>
        <Field label="Discipline">
          <select className="pcpc-input" value={draft.disciplineKey} onChange={(event) => update(draft.key, { disciplineKey: event.target.value })}>
            <option value="">Not specified</option>
            {disciplines.map((discipline) => <option key={discipline.id} value={discipline.key}>{discipline.name}</option>)}
          </select>
        </Field>
        <Field label="Category">
          <select className="pcpc-input" value={draft.category} onChange={(event) => update(draft.key, { category: event.target.value as RecordCategory })}>
            {CATEGORIES.map((category) => <option key={category} value={category}>{CATEGORY_LABEL[category]}</option>)}
          </select>
        </Field>
        <Field label="Who can see it">
          <select className="pcpc-input" value={draft.visibility} onChange={(event) => update(draft.key, { visibility: event.target.value as Visibility })}>
            {AUDIENCES.map((audience) => <option key={audience} value={audience}>{VISIBILITY_LABEL[audience]}</option>)}
          </select>
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-xs">
        <input type="checkbox" className="size-4" checked={draft.affectsBoq} onChange={(event) => update(draft.key, { affectsBoq: event.target.checked })} />
        Affects the BOQ / has a financial impact
      </label>
      <EvidencePicker files={draft.files} onChange={(files) => update(draft.key, { files })} />
    </>
  );

  const fromObservation = (draft: DefectDraft | InstructionDraft) =>
    observationsHere.length > 0 && (
      <Field label="Arising from">
        <select className="pcpc-input" value={draft.observationKey} onChange={(event) => update(draft.key, { observationKey: event.target.value })}>
          <option value="">No observation in this form</option>
          {observationsHere.map((observation) => <option key={observation.key} value={observation.key}>{`${observation.key.toUpperCase()}: ${snippet(observation.description)}`}</option>)}
        </select>
      </Field>
    );

  const card = (draft: Draft) => {
    const problem = attempted ? problems[draft.key] : undefined;
    return (
      <div key={draft.key} className={`rounded-lg border p-3 ${problem ? 'border-danger/40' : 'border-border'} bg-card`}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold">{KIND_LABEL[draft.kind]} {draft.key.toUpperCase()}</h4>
          <button type="button" className="flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-surface" aria-label={`Remove ${KIND_LABEL[draft.kind].toLowerCase()} ${draft.key.toUpperCase()}`} onClick={() => remove(draft.key)}>
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <div className="space-y-3">
          {draft.kind === 'observation' && (
            <Field label="What you saw" required>
              <textarea className="pcpc-input h-auto py-2" rows={3} value={draft.description} onChange={(event) => update(draft.key, { description: event.target.value })} />
            </Field>
          )}
          {draft.kind === 'defect' && (
            <>
              <Field label="Defect" required>
                <input className="pcpc-input" value={draft.title} maxLength={200} placeholder="A short title" onChange={(event) => update(draft.key, { title: event.target.value })} />
              </Field>
              <Field label="Description" required>
                <textarea className="pcpc-input h-auto py-2" rows={3} value={draft.description} onChange={(event) => update(draft.key, { description: event.target.value })} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Severity">
                  <select className="pcpc-input" value={draft.severity} onChange={(event) => update(draft.key, { severity: event.target.value as DefectSeverity | '' })}>
                    <option value="">{`Automatic (${DEFECT_SEVERITY_LABEL[defaultSeverity(draft.category)]})`}</option>
                    {SEVERITIES.map((severity) => <option key={severity} value={severity}>{DEFECT_SEVERITY_LABEL[severity]}</option>)}
                  </select>
                </Field>
                <Field label="Deadline">
                  <input type="date" className="pcpc-input" value={draft.dueDate} onChange={(event) => update(draft.key, { dueDate: event.target.value })} />
                </Field>
              </div>
              {fromObservation(draft)}
            </>
          )}
          {draft.kind === 'instruction' && (
            <>
              <Field label="Instruction" required>
                <input className="pcpc-input" value={draft.title} maxLength={200} placeholder="A short title" onChange={(event) => update(draft.key, { title: event.target.value })} />
              </Field>
              <Field label="What the contractor must do" required>
                <textarea className="pcpc-input h-auto py-2" rows={3} value={draft.body} onChange={(event) => update(draft.key, { body: event.target.value })} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Priority">
                  <select className="pcpc-input" value={draft.priority} onChange={(event) => update(draft.key, { priority: event.target.value as InstructionPriority | '' })}>
                    <option value="">{`Automatic (${INSTRUCTION_PRIORITY_LABEL[defaultPriority(draft.category)]})`}</option>
                    {PRIORITIES.map((priority) => <option key={priority} value={priority}>{INSTRUCTION_PRIORITY_LABEL[priority]}</option>)}
                  </select>
                </Field>
                <Field label="Deadline">
                  <input type="date" className="pcpc-input" value={draft.dueDate} onChange={(event) => update(draft.key, { dueDate: event.target.value })} />
                </Field>
              </div>
              {contractorOrganisations.length > 0 && (
                <Field label="For">
                  <select className="pcpc-input" value={draft.assignedOrganisationId} onChange={(event) => update(draft.key, { assignedOrganisationId: event.target.value })}>
                    <option value="">Not assigned yet</option>
                    {contractorOrganisations.map((organisation) => <option key={organisation.id} value={organisation.id}>{organisation.organisationName}</option>)}
                  </select>
                </Field>
              )}
              {fromObservation(draft)}
              {defectsHere.length > 0 && (
                <fieldset>
                  <legend className="pcpc-eyebrow mb-1">Answers these defects</legend>
                  {defectsHere.map((defect) => (
                    <label key={defect.key} className="flex min-h-11 items-center gap-2 text-xs">
                      <input type="checkbox" className="size-4" checked={draft.defectKeys.includes(defect.key)}
                        onChange={(event) => update(draft.key, { defectKeys: event.target.checked ? [...draft.defectKeys, defect.key] : draft.defectKeys.filter((key) => key !== defect.key) })} />
                      {`${defect.key.toUpperCase()}: ${snippet(defect.title)}`}
                    </label>
                  ))}
                </fieldset>
              )}
              {mayIssue ? (
                <label className="flex min-h-11 items-center gap-2 text-xs font-bold">
                  <input type="checkbox" className="size-4" checked={draft.issueNow} onChange={(event) => update(draft.key, { issueNow: event.target.checked })} />
                  Issue to the contractor now
                </label>
              ) : (
                <p className="text-2xs text-muted-foreground">Saved as a draft. A consultant or the project manager issues it.</p>
              )}
            </>
          )}
          {common(draft)}
          {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        </div>
      </div>
    );
  };

  return (
    <Modal title={`Add to the SIM page: ${visitReference}`} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <p className="text-xs text-muted-foreground">Everything you add here is saved together. If anything is refused, nothing is saved and what you typed stays.</p>
        {kinds.map((kind) => (
          <section key={kind} aria-label={KIND_PLURAL[kind]} className="space-y-3">
            <h3 className="text-sm font-bold">{KIND_PLURAL[kind].replace(/^./, (letter) => letter.toUpperCase())}</h3>
            {drafts.filter((draft) => draft.kind === kind).map(card)}
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 w-full text-xs sm:w-auto" onClick={() => add(kind)}>
              <Icon name="plus" className="size-4" />
              {`Add ${KIND_LABEL[kind].toLowerCase()}`}
            </button>
          </section>
        ))}
        {attempted && toSave.length === 0 && <p role="alert" className="text-xs text-danger">Add at least one observation, defect or instruction.</p>}
        <div className="sticky bottom-0 -mx-1 flex flex-col gap-2 border-t border-border bg-card px-1 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground" aria-live="polite">{summary ? `Will save: ${summary}.` : 'Nothing to save yet.'}</p>
          <div className="flex gap-2">
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-xs sm:flex-none" onClick={onClose}>Cancel</button>
            <button type="submit" className="pcpc-btn pcpc-btn-primary min-h-11 flex-1 text-xs sm:flex-none" disabled={saving}>
              {saving ? 'Saving...' : 'Save to the SIM page'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
