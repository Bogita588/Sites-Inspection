import type { InstructionStatus } from '@/types/api';
import type { Observation, SiteInstruction, Suggestion } from '@/types/view';

/** The three kinds of entry an inspection produces. */
export type FollowUpKind = 'instruction' | 'observation' | 'suggestion';

/** Where an entry stands for the person looking: needs them, needs someone else, or is finished. */
export type FollowUpGroup = 'you' | 'others' | 'done';

export interface FollowUpRow {
  key: string;
  kind: FollowUpKind;
  id: string;
  reference: string;
  title: string;
  siteVisitId: string | undefined;
  siteVisitReference: string | undefined;
  /** Where the entry came from, for example "Observation OBS-0003". */
  origin: string | undefined;
  /** Plain words for the status. */
  statusLabel: string;
  group: FollowUpGroup;
  /** What the person must do (group "you") or who it waits on (group "others"). Empty when done. */
  waiting: string;
  /** The person-readable "what next" button text. */
  action: string;
  /** The oldest first: when the entry was written. */
  at: string;
  /** For an instruction: its status, so the row can open into its replies. */
  instructionStatus?: InstructionStatus;
}

const FINISHED: readonly InstructionStatus[] = ['completed', 'withdrawn'];

/** Who an instruction waits on, in words, when it does not wait on the viewer. */
export function instructionWaitsOn(status: InstructionStatus): string {
  switch (status) {
    case 'draft': return 'Waiting to be issued';
    case 'issued':
    case 'acknowledged':
    case 'in_progress':
    case 'reopened': return 'Waiting for the clerk of works to check the work';
    case 'submitted_for_verification': return 'Waiting for the clerk of works to check the work';
    case 'site_verified': return 'Waiting for the project manager to verify and close';
    case 'paused':
    case 'on_hold': return 'On hold';
    default: return '';
  }
}

const STATUS_WORDS: Record<InstructionStatus, string> = {
  draft: 'Draft',
  issued: 'Issued',
  acknowledged: 'Issued',
  in_progress: 'In progress',
  submitted_for_verification: 'Work submitted',
  site_verified: 'Verified on site',
  completed: 'Completed',
  paused: 'Paused',
  on_hold: 'On hold',
  withdrawn: 'Withdrawn',
  reopened: 'Reopened',
};

export interface FollowUpInput {
  instructions: SiteInstruction[];
  observations: Observation[];
  suggestions: Suggestion[];
  /** What this person must do for an instruction waiting on them, in words. Null when the server says nothing waits on them. */
  waitingFor: (instruction: SiteInstruction) => string | null;
  /** May this person decide on suggestions? */
  canDecide: boolean;
}

/** Turns what the inspections produced into one list of rows, each already placed in its group. Pure, so it can be tested on its own. */
export function buildFollowUp({ instructions, observations, suggestions, waitingFor, canDecide }: FollowUpInput): FollowUpRow[] {
  const instructed = new Map<string, SiteInstruction>();
  for (const instruction of instructions) if (instruction.observationId && !instructed.has(instruction.observationId)) instructed.set(instruction.observationId, instruction);

  const rows: FollowUpRow[] = [];

  for (const instruction of instructions) {
    const mine = instruction.awaitingYou ? waitingFor(instruction) : null;
    const finished = FINISHED.includes(instruction.status);
    rows.push({
      key: `instruction:${instruction.id}`,
      kind: 'instruction',
      id: instruction.id,
      reference: instruction.reference,
      title: instruction.title,
      siteVisitId: instruction.siteVisitId,
      siteVisitReference: instruction.siteVisitReference,
      origin: instruction.observationReference ? `Observation ${instruction.observationReference}` : instruction.suggestionReference ? `Suggestion ${instruction.suggestionReference}` : undefined,
      statusLabel: STATUS_WORDS[instruction.status],
      group: finished ? 'done' : mine ? 'you' : 'others',
      waiting: finished ? '' : (mine ?? instructionWaitsOn(instruction.status)),
      action: mine ?? 'Open',
      at: instruction.issuedAt ?? '',
      instructionStatus: instruction.status,
    });
  }

  for (const observation of observations) {
    const instruction = instructed.get(observation.id);
    rows.push({
      key: `observation:${observation.id}`,
      kind: 'observation',
      id: observation.id,
      reference: observation.reference,
      title: observation.description,
      siteVisitId: observation.siteVisitId,
      siteVisitReference: observation.siteVisitReference,
      origin: undefined,
      statusLabel: instruction ? `Became ${instruction.reference}` : 'Noted',
      group: instruction ? 'done' : 'others',
      waiting: instruction ? '' : 'No instruction written yet',
      action: 'Open',
      at: observation.recordedAt,
    });
  }

  for (const suggestion of suggestions) {
    const open = suggestion.status === 'submitted';
    rows.push({
      key: `suggestion:${suggestion.id}`,
      kind: 'suggestion',
      id: suggestion.id,
      reference: suggestion.reference,
      title: suggestion.description,
      siteVisitId: suggestion.siteVisitId,
      siteVisitReference: suggestion.siteVisitReference,
      origin: suggestion.onBehalfOfName ? `From ${suggestion.onBehalfOfName}` : `From ${suggestion.recordedBy.fullName}`,
      statusLabel: open ? 'Waiting for a decision' : suggestion.status === 'accepted' ? 'Approved' : suggestion.status === 'noted' ? 'Noted' : 'Closed, no instruction',
      group: open ? (canDecide ? 'you' : 'others') : 'done',
      waiting: open ? (canDecide ? 'Decide on it' : 'Waiting for the project manager to decide') : '',
      action: open && canDecide ? 'Decide' : 'Open',
      at: suggestion.recordedAt,
    });
  }

  // The oldest entry first inside each group: it has waited longest. Entries with no date go last.
  return rows.sort((a, b) => (a.at || '9').localeCompare(b.at || '9'));
}

export const FOLLOW_UP_GROUPS: { key: FollowUpGroup; label: string; empty: string }[] = [
  { key: 'you', label: 'Waiting on you', empty: 'Nothing is waiting on you here.' },
  { key: 'others', label: 'Waiting on others', empty: 'Nothing is waiting on anyone else.' },
  { key: 'done', label: 'Done', empty: 'Nothing is finished yet.' },
];

export const FOLLOW_UP_KIND_LABEL: Record<FollowUpKind, string> = { instruction: 'Instructions', observation: 'Observations', suggestion: 'Suggestions' };

/** Applies the scope (the whole book, or one inspection) and the type filter. */
export function filterFollowUp(rows: FollowUpRow[], scope: string, kind: FollowUpKind | 'all'): FollowUpRow[] {
  return rows.filter((row) => (scope === 'all' || row.siteVisitId === scope) && (kind === 'all' || row.kind === kind));
}

/** Where an entry opens: the screen that already shows it in full. */
export function followUpHref(row: FollowUpRow): string {
  if (row.kind === 'instruction') return `/sim/instructions?open=${row.id}`;
  if (row.kind === 'suggestion') return `/sim/suggestions?open=${row.id}`;
  return row.siteVisitId ? `/sim/${row.siteVisitId}` : '/sim/observations';
}
