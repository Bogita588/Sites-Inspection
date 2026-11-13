'use client';

import { useRef, useState } from 'react';

import { EvidencePicker } from '@/components/sim/EvidencePicker';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { VISIBILITY_LABEL, VISIBILITY_SHORT } from '@/lib/format';
import { INSTRUCTION_TYPES, INSTRUCTION_TYPE_INFO } from '@/lib/instruction-types';
import {
  KIND_LABEL,
  KIND_PLURAL,
  defaultAffectsBoq,
  draftProblems,
  draftsToSave,
  newDraft,
  type Draft,
  type InstructionDraft,
  type ItemKind,
  type ObservationDraft,
} from '@/lib/sim';
import type { InstructionType, ProjectOrganisation, Visibility } from '@/types/api';
import type { Discipline } from '@/types/view';

interface Props {
  /** For the title: "SV-0004". */
  visitReference: string;
  /** The place of the inspection: a new observation starts with it, so it need not be typed again for every note. */
  defaultLocation?: string;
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

const AUDIENCES = Object.keys(VISIBILITY_LABEL) as Visibility[];
const snippet = (value: string): string => (value.trim().length > 40 ? `${value.trim().slice(0, 40)}...` : value.trim());

/** The details nobody should have to fill in every time, folded away. What they currently hold is shown on the line, so it is never a surprise. */
function MoreDetails({ summary, children }: { summary: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border border-border bg-surface/50">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-xs">
        <span className="min-w-0">
          <span className="font-bold">More details</span> <span className="text-muted-foreground">{summary}</span>
        </span>
        <Icon name="chevron" className={`size-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-3 border-t border-border p-3">{children}</div>}
    </div>
  );
}

/** One tap to tag the discipline, one tap to take it off again. */
function DisciplineChips({ disciplines, value, onChange }: { disciplines: Discipline[]; value: string; onChange: (key: string) => void }) {
  return (
    <div role="group" aria-label="Discipline">
      <span className="pcpc-eyebrow mb-1 block">Discipline</span>
      <div className="flex flex-wrap gap-1.5">
        {disciplines.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={value === entry.key}
            onClick={() => onChange(value === entry.key ? '' : entry.key)}
            className={`pcpc-btn min-h-11 text-xs ${value === entry.key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}
          >
            {entry.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function AudienceSelect({ value, onChange }: { value: Visibility; onChange: (value: Visibility) => void }) {
  return (
    <Field label="Who can see it">
      <select className="pcpc-input" value={value} onChange={(event) => onChange(event.target.value as Visibility)}>
        {AUDIENCES.map((choice) => <option key={choice} value={choice}>{VISIBILITY_LABEL[choice]}</option>)}
      </select>
    </Field>
  );
}

/**
 * The one form for an inspection's page in the Site Instruction Manual. Observations (plain factual notes) and instructions (orders to
 * the contractor) are written together and saved together: either everything reaches the server, or nothing does and every card stays
 * as typed. An observation asks for what was seen and nothing more; the rest is folded under "More details".
 */
export function SimEntryForm({ visitReference, defaultLocation = '', kinds, mayIssue, disciplines, organisations, onSave, onClose }: Props) {
  const defaults = { locationText: defaultLocation };
  const [drafts, setDrafts] = useState<Draft[]>(() => (kinds[0] ? [newDraft(kinds[0], [], defaults)] : []));
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const another = useRef(false);

  const problems = draftProblems(drafts);
  const toSave = draftsToSave(drafts);
  const counts = (kind: ItemKind) => toSave.filter((draft) => draft.kind === kind).length;

  const update = (key: string, changes: Partial<Draft>) => setDrafts((current) => current.map((draft) => (draft.key === key ? ({ ...draft, ...changes } as Draft) : draft)));
  const add = (kind: ItemKind) => setDrafts((current) => [...current, newDraft(kind, current, defaults)]);
  const remove = (key: string) => setDrafts((current) => current.filter((draft) => draft.key !== key));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (toSave.length === 0 || Object.keys(problems).length > 0) return;
    setSaving(true);
    try {
      await onSave(drafts);
      if (another.current) {
        // Saved: start the next note, keeping the place, so a run of observations needs no retyping.
        setDrafts([newDraft(kinds[0] ?? 'observation', [], defaults)]);
        setAttempted(false);
      } else {
        onClose();
      }
    } catch {
      // The page has already told the person what went wrong; everything stays as typed so they can try again.
    } finally {
      another.current = false;
      setSaving(false);
    }
  }

  const summary = (['observation', 'instruction'] as const)
    .filter((kind) => counts(kind) > 0)
    .map((kind) => `${counts(kind)} ${counts(kind) === 1 ? KIND_LABEL[kind].toLowerCase() : KIND_PLURAL[kind]}`)
    .join(', ');

  const observationsHere = drafts.filter((draft): draft is ObservationDraft => draft.kind === 'observation' && draft.description.trim().length > 0);
  const contractorOrganisations = organisations.filter((organisation) => organisation.projectRole === 'contractor');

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
          {draft.kind === 'observation' ? (
            <ObservationFields draft={draft} update={update} disciplines={disciplines} />
          ) : (
            <InstructionFields draft={draft} update={update} disciplines={disciplines} contractorOrganisations={contractorOrganisations} observationsHere={observationsHere} mayIssue={mayIssue} />
          )}
          <EvidencePicker label="Photos" files={draft.files} onChange={(files) => update(draft.key, { files })} />
          {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        </div>
      </div>
    );
  };

  return (
    <Modal title={`Add to the Site Instruction Manual: ${visitReference}`} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5" noValidate>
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
        {attempted && toSave.length === 0 && <p role="alert" className="text-xs text-danger">Add at least one observation or instruction.</p>}
        <div className="sticky bottom-0 -mx-1 flex flex-col gap-2 border-t border-border bg-card px-1 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground" aria-live="polite">{summary ? `Will save: ${summary}.` : 'Nothing to save yet.'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-xs sm:flex-none" onClick={onClose}>Cancel</button>
            <button
              type="submit"
              className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-xs sm:flex-none"
              disabled={saving}
              onClick={() => {
                another.current = true;
              }}
            >
              Save and add another
            </button>
            <button type="submit" className="pcpc-btn pcpc-btn-primary min-h-11 flex-1 text-xs sm:flex-none" disabled={saving}>
              {saving ? 'Saving...' : 'Save to the Site Instruction Manual'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

type Update = (key: string, changes: Partial<Draft>) => void;

/** An observation asks for what was seen. The place, the discipline and the audience are optional, folded away, and already filled in sensibly. */
function ObservationFields({ draft, update, disciplines }: { draft: ObservationDraft; update: Update; disciplines: Discipline[] }) {
  const discipline = disciplines.find((entry) => entry.key === draft.disciplineKey);
  const summary = [`Shared with: ${VISIBILITY_SHORT[draft.visibility]}`, draft.locationText.trim() ? draft.locationText.trim() : 'no location', discipline?.name].filter(Boolean).join(' \u00b7 ');
  return (
    <>
      <Field label="What did you see?" required hint="A plain factual note. It records what is there; it orders nothing.">
        <textarea className="pcpc-input h-auto py-2" rows={3} value={draft.description} onChange={(event) => update(draft.key, { description: event.target.value })} />
      </Field>
      <MoreDetails summary={summary}>
        <Field label="Location">
          <input className="pcpc-input" value={draft.locationText} maxLength={500} placeholder="For example: Level 3, grid B3" onChange={(event) => update(draft.key, { locationText: event.target.value })} />
        </Field>
        <DisciplineChips disciplines={disciplines} value={draft.disciplineKey} onChange={(key) => update(draft.key, { disciplineKey: key })} />
        <AudienceSelect value={draft.visibility} onChange={(visibility) => update(draft.key, { visibility })} />
      </MoreDetails>
    </>
  );
}

/** An instruction asks for what it is for, what to do and when. The rest is folded away. */
function InstructionFields({
  draft,
  update,
  disciplines,
  contractorOrganisations,
  observationsHere,
  mayIssue,
}: {
  draft: InstructionDraft;
  update: Update;
  disciplines: Discipline[];
  contractorOrganisations: ProjectOrganisation[];
  observationsHere: ObservationDraft[];
  mayIssue: boolean;
}) {
  const discipline = disciplines.find((entry) => entry.key === draft.disciplineKey);
  const organisation = contractorOrganisations.find((entry) => entry.id === draft.assignedOrganisationId);
  const summary = [`Shared with: ${VISIBILITY_SHORT[draft.visibility]}`, organisation ? `for ${organisation.organisationName}` : null, discipline?.name].filter(Boolean).join(' \u00b7 ');
  return (
    <>
      <Field label="What is it for?" required hint="Fixed once the instruction is issued.">
        <select
          className="pcpc-input"
          value={draft.instructionType}
          onChange={(event) => {
            const instructionType = event.target.value as InstructionType | '';
            // The type suggests whether it affects the BOQ. That can still be changed.
            update(draft.key, { instructionType, affectsBoq: defaultAffectsBoq(instructionType) });
          }}
        >
          <option value="">Choose a type</option>
          {INSTRUCTION_TYPES.map((type) => <option key={type} value={type}>{INSTRUCTION_TYPE_INFO[type].label}</option>)}
        </select>
      </Field>
      <Field label="What the contractor must do" required>
        <textarea className="pcpc-input h-auto py-2" rows={3} value={draft.body} onChange={(event) => update(draft.key, { body: event.target.value })} />
      </Field>
      <Field label="Deadline" required hint="The clerk of works verifies before it.">
        <input type="date" className="pcpc-input" value={draft.dueDate} onChange={(event) => update(draft.key, { dueDate: event.target.value })} />
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-xs">
        <input type="checkbox" className="size-4" checked={draft.affectsBoq} onChange={(event) => update(draft.key, { affectsBoq: event.target.checked })} />
        Affects the BOQ / has a financial impact
      </label>
      <MoreDetails summary={summary}>
        <Field label="Title (optional)" hint="Left empty, it is taken from the first line above.">
          <input className="pcpc-input" value={draft.title} maxLength={200} placeholder="A short title" onChange={(event) => update(draft.key, { title: event.target.value })} />
        </Field>
        {contractorOrganisations.length > 0 && (
          <Field label="For">
            <select className="pcpc-input" value={draft.assignedOrganisationId} onChange={(event) => update(draft.key, { assignedOrganisationId: event.target.value })}>
              <option value="">Not assigned yet</option>
              {contractorOrganisations.map((entry) => <option key={entry.id} value={entry.id}>{entry.organisationName}</option>)}
            </select>
          </Field>
        )}
        {observationsHere.length > 0 && (
          <Field label="Arising from">
            <select className="pcpc-input" value={draft.observationKey} onChange={(event) => update(draft.key, { observationKey: event.target.value })}>
              <option value="">No observation in this form</option>
              {observationsHere.map((observation) => <option key={observation.key} value={observation.key}>{`${observation.key.toUpperCase()}: ${snippet(observation.description)}`}</option>)}
            </select>
          </Field>
        )}
        <DisciplineChips disciplines={disciplines} value={draft.disciplineKey} onChange={(key) => update(draft.key, { disciplineKey: key })} />
        <AudienceSelect value={draft.visibility} onChange={(visibility) => update(draft.key, { visibility })} />
      </MoreDetails>
      {mayIssue ? (
        <label className="flex min-h-11 items-center gap-2 text-xs font-bold">
          <input type="checkbox" className="size-4" checked={draft.issueNow} onChange={(event) => update(draft.key, { issueNow: event.target.checked })} />
          Issue to the contractor now
        </label>
      ) : (
        <p className="text-2xs text-muted-foreground">Saved as a draft. A consultant or the project manager issues it.</p>
      )}
    </>
  );
}
