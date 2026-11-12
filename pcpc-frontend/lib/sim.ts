/**
 * lib/sim.ts
 *
 * The rules behind the Site Instruction Manual (SIM) entry form. No screens here: this is the part that decides what a draft
 * entry looks like, what is wrong with it, and what request it becomes. It is kept free of React so it can be tested alone.
 *
 * One form, three kinds of entry (observation, defect, instruction), saved together: either all of them reach the server, or none.
 */

import { canDo } from '@/lib/portal';
import type {
  ApiAttachment,
  AttachmentEntityType,
  DefectSeverity,
  InstructionPriority,
  RecordCategory,
  Session,
  SimDefectPayload,
  SimInstructionPayload,
  SimObservationPayload,
  SimSavePayload,
  SimSaveResult,
  Visibility,
} from '@/types/api';

export type ItemKind = 'observation' | 'defect' | 'instruction';

interface BaseDraft {
  /** The device's own name for this item ("o1", "d2"). Items point at each other by it, and the server hands it back. */
  key: string;
  kind: ItemKind;
  category: RecordCategory;
  affectsBoq: boolean;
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

export interface DefectDraft extends BaseDraft {
  kind: 'defect';
  title: string;
  description: string;
  /** Empty = let the server decide (health and safety starts as high). */
  severity: DefectSeverity | '';
  dueDate: string;
  /** Key of an observation in this same form, or empty. */
  observationKey: string;
}

export interface InstructionDraft extends BaseDraft {
  kind: 'instruction';
  title: string;
  body: string;
  priority: InstructionPriority | '';
  dueDate: string;
  assignedOrganisationId: string;
  /** Off by default: a draft can be reviewed before the contractor sees it. */
  issueNow: boolean;
  observationKey: string;
  defectKeys: string[];
}

export type Draft = ObservationDraft | DefectDraft | InstructionDraft;

const PREFIX: Record<ItemKind, string> = { observation: 'o', defect: 'd', instruction: 'i' };
export const KIND_LABEL: Record<ItemKind, string> = { observation: 'Observation', defect: 'Defect', instruction: 'Instruction' };
export const KIND_PLURAL: Record<ItemKind, string> = { observation: 'observations', defect: 'defects', instruction: 'instructions' };

/** Observations and defects are for every party by default; an instruction goes to the contractor. Internal stays available. */
export const DEFAULT_VISIBILITY: Record<ItemKind, Visibility> = { observation: 'all_parties', defect: 'all_parties', instruction: 'contractor' };

/** Health and safety matters start as high priority unless the person chooses otherwise. */
export const defaultSeverity = (category: RecordCategory): DefectSeverity => (category === 'health_safety' ? 'high' : 'medium');
export const defaultPriority = (category: RecordCategory): InstructionPriority => (category === 'health_safety' ? 'high' : 'medium');

/** The next free name for a kind of item: o1, o2, o3... */
function nextKey(kind: ItemKind, existing: Draft[]): string {
  const used = new Set(existing.map((draft) => draft.key));
  for (let n = 1; ; n += 1) {
    const key = `${PREFIX[kind]}${n}`;
    if (!used.has(key)) return key;
  }
}

export function newDraft(kind: ItemKind, existing: Draft[] = []): Draft {
  const base = {
    key: nextKey(kind, existing),
    category: 'general' as RecordCategory,
    affectsBoq: false,
    visibility: DEFAULT_VISIBILITY[kind],
    disciplineKey: '',
    locationText: '',
    files: [] as File[],
  };
  if (kind === 'observation') return { ...base, kind, description: '' };
  if (kind === 'defect') return { ...base, kind, title: '', description: '', severity: '', dueDate: '', observationKey: '' };
  return { ...base, kind, title: '', body: '', priority: '', dueDate: '', assignedOrganisationId: '', issueNow: false, observationKey: '', defectKeys: [] };
}

const MIN_TEXT = 3;
const has = (text: string): boolean => text.trim().length > 0;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True when nothing has been typed or attached, so the card can be ignored when saving rather than reported as an error. */
export function isEmptyDraft(draft: Draft): boolean {
  if (draft.files.length > 0 || has(draft.locationText)) return false;
  if (draft.kind === 'observation') return !has(draft.description);
  if (draft.kind === 'defect') return !has(draft.title) && !has(draft.description);
  return !has(draft.title) && !has(draft.body);
}

/** What is wrong with a draft, in plain words, or null when it can be saved. Empty drafts are not checked. */
export function draftProblem(draft: Draft): string | null {
  const short = (text: string) => text.trim().length < MIN_TEXT;
  if (draft.kind === 'observation') return short(draft.description) ? 'Describe what you saw.' : null;
  if (draft.kind === 'defect') {
    if (short(draft.title)) return 'Give the defect a short title.';
    if (short(draft.description)) return 'Describe the defect.';
    if (draft.dueDate && !DATE.test(draft.dueDate)) return 'The deadline is not a valid date.';
    return null;
  }
  if (short(draft.title)) return 'Give the instruction a short title.';
  if (short(draft.body)) return 'Write what the contractor must do.';
  if (draft.dueDate && !DATE.test(draft.dueDate)) return 'The deadline is not a valid date.';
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
 * Turns the form into the one request the server takes. Links to an item that was left empty or removed are dropped rather
 * than sent, so a stale pick can never make the whole save fail.
 */
export function buildPayload(drafts: Draft[]): SimSavePayload {
  const toSave = draftsToSave(drafts);
  const observationKeys = new Set(toSave.filter((draft) => draft.kind === 'observation').map((draft) => draft.key));
  const defectKeys = new Set(toSave.filter((draft) => draft.kind === 'defect').map((draft) => draft.key));

  const common = (draft: Draft) => ({
    ref: draft.key,
    ...(text(draft.locationText) ? { locationText: text(draft.locationText) } : {}),
    ...(draft.disciplineKey ? { disciplineKey: draft.disciplineKey } : {}),
    visibility: draft.visibility,
    category: draft.category,
    affectsBoq: draft.affectsBoq,
  });

  const observations: SimObservationPayload[] = [];
  const defects: SimDefectPayload[] = [];
  const instructions: SimInstructionPayload[] = [];

  for (const draft of toSave) {
    if (draft.kind === 'observation') {
      observations.push({ ...common(draft), description: draft.description.trim() });
    } else if (draft.kind === 'defect') {
      defects.push({
        ...common(draft),
        title: draft.title.trim(),
        description: draft.description.trim(),
        ...(draft.severity ? { severity: draft.severity } : {}),
        ...(draft.dueDate ? { dueDate: draft.dueDate } : {}),
        ...(observationKeys.has(draft.observationKey) ? { observationRef: draft.observationKey } : {}),
      });
    } else {
      instructions.push({
        ...common(draft),
        title: draft.title.trim(),
        body: draft.body.trim(),
        ...(draft.priority ? { priority: draft.priority } : {}),
        ...(draft.dueDate ? { dueDate: draft.dueDate } : {}),
        ...(draft.assignedOrganisationId ? { assignedProjectOrganisationId: draft.assignedOrganisationId } : {}),
        issueNow: draft.issueNow,
        ...(observationKeys.has(draft.observationKey) ? { observationRef: draft.observationKey } : {}),
        defectRefs: draft.defectKeys.filter((key) => defectKeys.has(key)),
      });
    }
  }
  return { observations, defects, instructions };
}

/** Which kinds of entry this person may add on the page. The server enforces the same rules; this only hides what would be refused. */
export function writableKinds(session: Session | null, projectId: string): { kinds: ItemKind[]; mayIssue: boolean } {
  const kinds: ItemKind[] = [];
  if (canDo(session, 'site_visit:record', projectId)) kinds.push('observation');
  if (canDo(session, 'defect:create', projectId)) kinds.push('defect');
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
  add('defect', result.created.defects);
  add('instruction', result.created.instructions);
  return plan;
}

/** "Saved 2 observations, 1 defect and 1 instruction." */
export function describeSaved(result: SimSaveResult): string {
  const parts: string[] = [];
  const add = (count: number, singular: string) => {
    if (count > 0) parts.push(`${count} ${singular}${count === 1 ? '' : 's'}`);
  };
  add(result.created.observations.length, 'observation');
  add(result.created.defects.length, 'defect');
  add(result.created.instructions.length, 'instruction');
  const issued = result.created.instructions.filter((item) => item.status === 'issued').length;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? 'nothing');
  return `Saved ${list}${issued > 0 ? ` (${issued} issued to the contractor)` : ''}.`;
}

/** A visit's files as a page shows them: photos of the paper SIM page first, in page order, then everything else. */
export function orderPageFiles(files: ApiAttachment[]): ApiAttachment[] {
  return [...files].sort((a, b) => {
    const aSim = a.kind === 'sim_page' ? 0 : 1;
    const bSim = b.kind === 'sim_page' ? 0 : 1;
    if (aSim !== bSim) return aSim - bSim;
    return (a.simPageNumber ?? 0) - (b.simPageNumber ?? 0);
  });
}
