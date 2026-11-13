/**
 * lib/sim.ts
 *
 * The rules behind the SIM entry form. No screens here: this decides what a draft entry looks like, what is wrong with it, and
 * what request it becomes. It is kept free of React so it can be tested alone.
 *
 * One form, two kinds of entry (an observation, an instruction), saved together: either all of them reach the server, or none.
 * An observation is a plain factual note. An instruction is an order to the contractor.
 */

import { INSTRUCTION_TYPE_INFO } from '@/lib/instruction-types';
import { canDo } from '@/lib/portal';
import type {
  ApiAttachment,
  AttachmentEntityType,
  InstructionType,
  Session,
  SimInstructionPayload,
  SimObservationPayload,
  SimSavePayload,
  SimSaveResult,
  Visibility,
} from '@/types/api';

export type ItemKind = 'observation' | 'instruction';

interface BaseDraft {
  /** The device's own name for this item ("o1", "i2"). Items point at each other by it, and the server hands it back. */
  key: string;
  kind: ItemKind;
  visibility: Visibility;
  /** Empty = not specified. */
  disciplineKey: string;
  locationText: string;
  files: File[];
}

export interface ObservationDraft extends BaseDraft {
  kind: 'observation';
  description: string;
}

export interface InstructionDraft extends BaseDraft {
  kind: 'instruction';
  title: string;
  body: string;
  /** What the instruction is for. Must be chosen; empty until it is. */
  instructionType: InstructionType | '';
  affectsBoq: boolean;
  dueDate: string;
  assignedOrganisationId: string;
  /** Off by default: a draft can be reviewed before the contractor sees it. */
  issueNow: boolean;
  observationKey: string;
}

export type Draft = ObservationDraft | InstructionDraft;

const PREFIX: Record<ItemKind, string> = { observation: 'o', instruction: 'i' };
export const KIND_LABEL: Record<ItemKind, string> = { observation: 'Observation', instruction: 'Instruction' };
export const KIND_PLURAL: Record<ItemKind, string> = { observation: 'observations', instruction: 'instructions' };

/** Every party on the project may read an observation or an instruction by default. "Internal" keeps one to PLENG. */
export const DEFAULT_VISIBILITY: Record<ItemKind, Visibility> = { observation: 'all_parties', instruction: 'all_parties' };

/** Whether a type usually affects the BOQ: a design change does. */
export const defaultAffectsBoq = (type: InstructionType | ''): boolean => (type ? INSTRUCTION_TYPE_INFO[type].affectsBoq : false);

/** The next free name for a kind of item: o1, o2, o3... */
function nextKey(kind: ItemKind, existing: Draft[]): string {
  const used = new Set(existing.map((draft) => draft.key));
  for (let n = 1; ; n += 1) {
    const key = `${PREFIX[kind]}${n}`;
    if (!used.has(key)) return key;
  }
}

/** Starting values for a new card: the place of the inspection, so it need not be typed again for every note. */
export interface DraftDefaults {
  locationText?: string;
}

export function newDraft(kind: ItemKind, existing: Draft[] = [], defaults: DraftDefaults = {}): Draft {
  const base = {
    key: nextKey(kind, existing),
    visibility: DEFAULT_VISIBILITY[kind],
    disciplineKey: '',
    locationText: kind === 'observation' ? (defaults.locationText ?? '') : '',
    files: [] as File[],
  };
  if (kind === 'observation') return { ...base, kind, description: '' };
  return { ...base, kind, title: '', body: '', instructionType: '', affectsBoq: false, dueDate: '', assignedOrganisationId: '', issueNow: false, observationKey: '' };
}

const MIN_TEXT = 3;
const has = (text: string): boolean => text.trim().length > 0;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True when nothing has been typed or attached, so the card can be ignored when saving rather than reported as an error. */
export function isEmptyDraft(draft: Draft): boolean {
  // The place is filled in for the person (the inspection's), so it does not count as something typed.
  if (draft.files.length > 0) return false;
  if (draft.kind === 'observation') return !has(draft.description);
  return !has(draft.title) && !has(draft.body);
}

/** What is wrong with a draft, in plain words, or null when it can be saved. Empty drafts are not checked. */
export function draftProblem(draft: Draft): string | null {
  const short = (text: string) => text.trim().length < MIN_TEXT;
  if (draft.kind === 'observation') return short(draft.description) ? 'Describe what you saw.' : null;
  if (short(draft.body)) return 'Write what the contractor must do.';
  if (!draft.instructionType) return 'Choose what the instruction is for.';
  if (!draft.dueDate) return 'Give the instruction a deadline.';
  if (!DATE.test(draft.dueDate)) return 'The deadline is not a valid date.';
  return null;
}

/** Problems for every non-empty draft, keyed by the draft's name. */
export function draftProblems(drafts: Draft[]): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const draft of drafts) {
    if (isEmptyDraft(draft)) continue;
    const problem = draftProblem(draft);
    if (problem) problems[draft.key] = problem;
  }
  return problems;
}

/** The drafts that will actually be sent: the ones with something in them. */
export const draftsToSave = (drafts: Draft[]): Draft[] => drafts.filter((draft) => !isEmptyDraft(draft));

const text = (value: string): string | undefined => (has(value) ? value.trim() : undefined);

/**
 * Turns the form into the one request the server takes. A link to an observation that was left empty or removed is dropped rather
 * than sent, so a stale pick can never make the whole save fail.
 */
export function buildPayload(drafts: Draft[]): SimSavePayload {
  const toSave = draftsToSave(drafts);
  const observationKeys = new Set(toSave.filter((draft) => draft.kind === 'observation').map((draft) => draft.key));
  const common = (draft: Draft, withLocation: boolean) => ({
    ref: draft.key,
    ...(withLocation && text(draft.locationText) ? { locationText: text(draft.locationText) } : {}),
    ...(draft.disciplineKey ? { disciplineKey: draft.disciplineKey } : {}),
    visibility: draft.visibility,
  });

  const observations: SimObservationPayload[] = [];
  const instructions: SimInstructionPayload[] = [];
  for (const draft of toSave) {
    if (draft.kind === 'observation') {
      observations.push({ ...common(draft, true), description: draft.description.trim() });
    } else {
      instructions.push({
        ...common(draft, false),
        // The title is optional: when it is left out, the server takes it from the first line of the instruction.
        ...(text(draft.title) ? { title: text(draft.title) } : {}),
        body: draft.body.trim(),
        // The form checks both before it saves; the cast only satisfies the type of an unchecked draft.
        instructionType: draft.instructionType as InstructionType,
        affectsBoq: draft.affectsBoq,
        dueDate: draft.dueDate,
        ...(draft.assignedOrganisationId ? { assignedProjectOrganisationId: draft.assignedOrganisationId } : {}),
        issueNow: draft.issueNow,
        ...(observationKeys.has(draft.observationKey) ? { observationRef: draft.observationKey } : {}),
      });
    }
  }
  return { observations, instructions };
}

/** Which kinds of entry this person may add on the page. The server enforces the same rules; this only hides what would be refused. */
export function writableKinds(session: Session | null, projectId: string): { kinds: ItemKind[]; mayIssue: boolean } {
  const kinds: ItemKind[] = [];
  if (canDo(session, 'observation:create', projectId)) kinds.push('observation');
  if (canDo(session, 'instruction:create', projectId)) kinds.push('instruction');
  return { kinds, mayIssue: canDo(session, 'instruction:issue', projectId) };
}

export interface PendingUpload {
  entityType: AttachmentEntityType;
  entityId: string;
  file: File;
  /** For the message when it fails: which record the file belongs to. */
  reference: string;
}

/** After a save: which file goes on which created record, matched by the names the device gave the items. */
export function uploadsFor(drafts: Draft[], result: SimSaveResult): PendingUpload[] {
  const filesByKey = new Map(drafts.map((draft) => [draft.key, draft.files]));
  const plan: PendingUpload[] = [];
  const add = (entityType: AttachmentEntityType, items: { id: string; ref: string | null; reference: string }[]) => {
    for (const item of items) {
      for (const file of (item.ref ? filesByKey.get(item.ref) : undefined) ?? []) plan.push({ entityType, entityId: item.id, file, reference: item.reference });
    }
  };
  add('observation', result.created.observations);
  add('instruction', result.created.instructions);
  return plan;
}

/** "Saved 2 observations and 1 instruction." */
export function describeSaved(result: SimSaveResult): string {
  const parts: string[] = [];
  const add = (count: number, singular: string) => {
    if (count > 0) parts.push(`${count} ${singular}${count === 1 ? '' : 's'}`);
  };
  add(result.created.observations.length, 'observation');
  add(result.created.instructions.length, 'instruction');
  const issued = result.created.instructions.filter((item) => item.status === 'issued').length;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? 'nothing');
  return `Saved ${list}${issued > 0 ? ` (${issued} issued to the contractor)` : ''}.`;
}

/** An inspection's files as a page shows them: photos of the paper SIM page first, in page order, then everything else. */
export function orderPageFiles(files: ApiAttachment[]): ApiAttachment[] {
  return [...files].sort((a, b) => {
    const aSim = a.kind === 'sim_page' ? 0 : 1;
    const bSim = b.kind === 'sim_page' ? 0 : 1;
    if (aSim !== bSim) return aSim - bSim;
    return (a.simPageNumber ?? 0) - (b.simPageNumber ?? 0);
  });
}
