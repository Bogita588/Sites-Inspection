/**
 * lib/sim-lines.ts
 *
 * The writing lines of a Site Instruction Manual page: one line is one observation, suggestion or instruction that has been typed
 * onto the page but not yet saved. Pure functions only (no React, no network), so every rule is tested without a screen.
 */
import type { InstructionFormData } from '@/components/inspection/NewInstructionDialog';
import type { ObservationFormData } from '@/components/inspection/NewObservationDialog';
import { INSTRUCTION_TYPES, isKnownInstructionType } from '@/lib/instruction-types';
import type { SuggestionFormData } from '@/lib/suggestions';
import type { InstructionType } from '@/types/api';
import type { Observation, SiteInstruction, Suggestion } from '@/types/view';

export type LineKind = 'observation' | 'suggestion' | 'instruction';

export interface SimLine {
  /** Made on this device; never sent to the server. */
  id: string;
  kind: LineKind;
  /** What an instruction is for. Empty until chosen; only an instruction needs it. */
  instructionType: InstructionType | '';
  /** The person chose "Other" for what the instruction is for, and writes it in their own words (kept in `instructionType`). */
  typeOther?: boolean;
  text: string;
  /** YYYY-MM-DD. Only an instruction has one. */
  deadline: string;
  photos: File[];
  sketches: File[];
  /** Optional, under "More". */
  title: string;
  disciplineId: string;
  locationText: string;
  /** PLENG writing a suggestion for the client: whose it is. */
  onBehalfOfName: string;
  /** An instruction that answers an observation. */
  observationId: string;
  /** Another contractor than the page's own, when the project has several. */
  organisationId: string;
}

/** What the page allows and starts a line with. */
export interface LineRules {
  /** The kinds this person may write on this page right now. */
  allowed: LineKind[];
  /** The writer's own discipline. */
  defaultDisciplineId: string;
  /** PLENG staff write a suggestion for a client and must say whose it is. */
  onBehalf: boolean;
}

/** What a line is saved against. */
export interface SaveContext {
  visitId: string;
  onBehalf: boolean;
  /** The contractor the page's instructions go to ('' when none is chosen or there is none). */
  contractorId: string;
}

export const MIN_TEXT = 3;
export const MAX_LINES = 40;

/** Five days from the given day: the deadline an instruction starts with. */
export function defaultDeadline(from: Date = new Date()): string {
  const day = new Date(from);
  day.setDate(day.getDate() + 5);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

let counter = 0;
const makeId = (): string => `line-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export function newLine(rules: LineRules, init: Partial<SimLine> = {}): SimLine {
  const kind: LineKind = init.kind ?? (rules.allowed.includes('observation') ? 'observation' : (rules.allowed[0] ?? 'suggestion'));
  return {
    id: makeId(),
    kind,
    instructionType: '',
    text: '',
    deadline: defaultDeadline(),
    photos: [],
    sketches: [],
    title: '',
    disciplineId: rules.defaultDisciplineId,
    locationText: '',
    onBehalfOfName: '',
    observationId: '',
    organisationId: '',
    ...init,
  };
}

/** Nothing typed and nothing attached: an empty line is never saved. */
export const isBlank = (line: SimLine): boolean => line.text.trim() === '' && line.photos.length === 0 && line.sketches.length === 0;

// ---- The one dropdown: Observation, Suggestion, and each kind of instruction ------------------------------------------------------------

const INSTRUCTION_PREFIX = 'instruction:';

export const OTHER_TYPE_VALUE = `${INSTRUCTION_PREFIX}__other__`;

/** Whether an instruction line's type is the person's own words: "Other" was chosen, or the type is not one of the known ones. */
export const hasOwnType = (line: Pick<SimLine, 'instructionType' | 'typeOther'>): boolean => Boolean(line.typeOther) || (line.instructionType !== '' && !isKnownInstructionType(line.instructionType));

export const typeValueOf = (line: Pick<SimLine, 'kind' | 'instructionType' | 'typeOther'>): string =>
  line.kind === 'instruction' ? (hasOwnType(line) ? OTHER_TYPE_VALUE : `${INSTRUCTION_PREFIX}${line.instructionType}`) : line.kind;

/** What a chosen dropdown value changes on the line. An unknown value changes nothing. */
export function applyTypeValue(value: string): Pick<SimLine, 'kind' | 'instructionType' | 'typeOther'> | null {
  if (value === 'observation' || value === 'suggestion') return { kind: value, instructionType: '', typeOther: false };
  if (value === OTHER_TYPE_VALUE) return { kind: 'instruction', instructionType: '', typeOther: true };
  if (value.startsWith(INSTRUCTION_PREFIX)) {
    const type = value.slice(INSTRUCTION_PREFIX.length);
    if ((INSTRUCTION_TYPES as string[]).includes(type)) return { kind: 'instruction', instructionType: type as InstructionType, typeOther: false };
    if (type === '') return { kind: 'instruction', instructionType: '', typeOther: false };
  }
  return null;
}

// ---- Rules -----------------------------------------------------------------------------------------------------------------------------

/** Why a line cannot be saved yet, in words, or null when it can. */
export function lineProblem(line: SimLine, rules: Pick<LineRules, 'allowed' | 'onBehalf'>): string | null {
  if (!rules.allowed.includes(line.kind)) return 'You cannot write this kind of entry here.';
  if (line.text.trim().length < MIN_TEXT) {
    return line.kind === 'observation' ? 'Describe what you saw.' : line.kind === 'suggestion' ? 'Describe your suggestion.' : 'Write the instruction.';
  }
  if (line.kind === 'instruction') {
    if (!line.instructionType.trim()) return line.typeOther ? 'Write what the instruction is for.' : 'Choose what the instruction is for.';
    if (line.instructionType.trim().length < 2) return 'Write what the instruction is for (at least two letters).';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(line.deadline)) return 'Choose a deadline.';
  }
  if (line.kind === 'suggestion' && rules.onBehalf && line.onBehalfOfName.trim().length < 2) return 'Say whose suggestion this is.';
  return null;
}

/** The lines that have something on them, in the order written. */
export const filledLines = (lines: SimLine[]): SimLine[] => lines.filter((line) => !isBlank(line));

/** There is always one empty line waiting at the end. */
export function withTrailingBlank(lines: SimLine[], rules: LineRules): SimLine[] {
  const last = lines[lines.length - 1];
  if (last && isBlank(last)) return lines;
  if (lines.length >= MAX_LINES) return lines;
  return [...lines, newLine(rules)];
}

/** Empty lines in the middle are removed (the last one stays). Done when the person leaves them, never while they type. */
export function withoutMiddleBlanks(lines: SimLine[]): SimLine[] {
  return lines.filter((line, index) => !isBlank(line) || index === lines.length - 1);
}

// ---- Turning a line into what the existing save calls take ------------------------------------------------------------------------------

const clean = (value: string): string | undefined => (value.trim() ? value.trim() : undefined);

export function toObservationForm(line: SimLine, context: SaveContext): ObservationFormData {
  const photos = [...line.photos, ...line.sketches];
  return {
    description: line.text.trim(),
    disciplineId: line.disciplineId,
    ...(clean(line.locationText) ? { locationText: clean(line.locationText)! } : {}),
    siteVisitId: context.visitId,
    ...(photos.length > 0 ? { photos } : {}),
  };
}

export function toSuggestionForm(line: SimLine, context: SaveContext): SuggestionFormData {
  const photos = [...line.photos, ...line.sketches];
  return {
    description: line.text.trim(),
    ...(clean(line.locationText) ? { locationText: clean(line.locationText)! } : {}),
    siteVisitId: context.visitId,
    ...(context.onBehalf && clean(line.onBehalfOfName) ? { onBehalfOfName: clean(line.onBehalfOfName)! } : {}),
    ...(photos.length > 0 ? { photos } : {}),
  };
}

/** Photos and sketches both go up as the instruction's files; the instruction stays a draft if one cannot be uploaded. */
export function toInstructionForm(line: SimLine, context: SaveContext, issueImmediately: boolean): InstructionFormData {
  const files = [...line.sketches, ...line.photos];
  const organisation = line.organisationId || context.contractorId;
  return {
    body: line.text.trim(),
    instructionType: line.instructionType as InstructionType,
    dueDate: line.deadline,
    ...(clean(line.title) ? { title: clean(line.title)! } : {}),
    ...(line.disciplineId ? { disciplineId: line.disciplineId } : {}),
    siteVisitId: context.visitId,
    ...(line.observationId ? { observationId: line.observationId } : {}),
    ...(organisation ? { assignedProjectOrganisationId: organisation } : {}),
    issueImmediately,
    ...(files.length > 0 ? { sketches: files } : {}),
  };
}

// ---- One list: what is saved, in the order it was written -------------------------------------------------------------------------------

export type EntryItem =
  | { kind: 'observation'; id: string; at: string; observation: Observation }
  | { kind: 'instruction'; id: string; at: string; instruction: SiteInstruction }
  | { kind: 'suggestion'; id: string; at: string; suggestion: Suggestion };

/** Observations, instructions and suggestions as one list, oldest first, so the page reads like a sheet. */
export function mergeEntries(observations: Observation[], instructions: SiteInstruction[], suggestions: Suggestion[]): EntryItem[] {
  const items: EntryItem[] = [
    ...observations.map((observation): EntryItem => ({ kind: 'observation', id: observation.id, at: observation.recordedAt, observation })),
    ...instructions.map((instruction): EntryItem => ({ kind: 'instruction', id: instruction.id, at: instruction.createdAt, instruction })),
    ...suggestions.map((suggestion): EntryItem => ({ kind: 'suggestion', id: suggestion.id, at: suggestion.recordedAt, suggestion })),
  ];
  return items.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Which kinds this person may write, from what they are allowed to do and whether the inspection is open. */
export function allowedKinds(can: { observation: boolean; instruction: boolean; suggestion: boolean }, open: boolean): LineKind[] {
  const kinds: LineKind[] = [];
  if (open && can.observation) kinds.push('observation');
  if (open && can.instruction) kinds.push('instruction');
  if (open && can.suggestion) kinds.push('suggestion');
  return kinds;
}
