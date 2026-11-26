import { instructionTypeLabel } from '@/lib/instruction-types';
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
  /** What kind of entry it is, in words, for the line under the reference ("Design change", "1st floor"). */
  typeLine: string;
  /** The oldest first: when the entry was written. */
  at: string;
  /** For an instruction: its status, so the row can open into its replies. */
  instructionStatus?: InstructionStatus;
  /** The entry itself, so the row can open into it in place. */
  observation?: Observation;
  suggestion?: Suggestion;
  /** For an observation that became an instruction: that instruction. */
  instructionReference?: string;
}

const FINISHED: readonly InstructionStatus[] = ['completed', 'withdrawn'];

/** The button on a row that waits on the person, in their own words. */
export function instructionAction(waiting: string): string {
  switch (waiting) {
    case 'Issue it': return 'Issue instruction';
    case 'Check the work on site': return 'Check the work';
    case 'Verify and close it': return 'Close instruction';
    case 'Do the work and submit it': return 'Send the work';
    case 'Answer the instruction': return 'Answer it';
    case 'Do the work and report it': return 'Report the work';
    case 'Answer the question': return 'Answer the question';
    case 'Answer the decline': return 'Answer the decline';
    default: return 'Answer the reply';
  }
}

/** Who an instruction waits on, in words, when it does not wait on the viewer. */
export function instructionWaitsOn(status: InstructionStatus): string {
  switch (status) {
    case 'draft': return 'Waiting to be issued';
    case 'issued': return 'Waiting for the contractor to answer';
    case 'acknowledged':
    case 'in_progress':
    case 'reopened': return 'Waiting for the contractor to do the work';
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
  /** This person's user id, to tell which approved suggestions were directed to them. */
  me?: string;
}

/** Turns what the inspections produced into one list of rows, each already placed in its group. Pure, so it can be tested on its own. */
export function buildFollowUp({ instructions, observations, suggestions, waitingFor, canDecide, me }: FollowUpInput): FollowUpRow[] {
  const instructed = new Map<string, SiteInstruction>();
  for (const instruction of instructions) if (instruction.observationId && !instructed.has(instruction.observationId)) instructed.set(instruction.observationId, instruction);

  const written = new Map<string, string>();
  for (const instruction of instructions) if (instruction.suggestionReference && instruction.status !== 'withdrawn') written.set(instruction.suggestionReference, instruction.reference);

  const rows: FollowUpRow[] = [];

  for (const instruction of instructions) {
    const ask = instruction.openAsk;
    const mine = instruction.awaitingYou ? (waitingFor(instruction) ?? (ask ? (ask.kind === 'decline' ? 'Answer the decline' : 'Answer the question') : null)) : null;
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
      waiting: finished ? '' : ask ? `${ask.kind === 'decline' ? 'Declined' : 'Asked'}: ${ask.body}` : (mine ?? instructionWaitsOn(instruction.status)),
      action: mine ? instructionAction(mine) : 'Open',
      typeLine: instruction.instructionType ? instructionTypeLabel(instruction.instructionType) : '',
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
      typeLine: observation.disciplineName ?? '',
      at: observation.recordedAt,
      observation,
      ...(instruction ? { instructionReference: instruction.reference } : {}),
    });
  }

  for (const suggestion of suggestions) {
    const open = suggestion.status === 'submitted';
    const instructionReference = written.get(suggestion.reference);
    // Approved and not yet written: it waits on the consultant it was directed to, or on the project manager when nobody was named.
    const toWrite = suggestion.status === 'accepted' && !instructionReference;
    const mineToWrite = toWrite && (suggestion.writer ? suggestion.writer.userId === me : canDecide);
    const group: FollowUpGroup = open ? (canDecide ? 'you' : 'others') : toWrite ? (mineToWrite ? 'you' : 'others') : 'done';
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
      group,
      waiting: open
        ? canDecide ? 'Decide on it' : 'Waiting for the project manager to decide'
        : toWrite
          ? mineToWrite ? 'Write the instruction' : suggestion.writer ? `Waiting for ${suggestion.writer.fullName} to write the instruction` : 'Waiting for the project manager to write the instruction'
          : '',
      action: open && canDecide ? 'Decide' : toWrite && mineToWrite ? 'Write instruction' : 'Open',
      typeLine: suggestion.locationText ?? '',
      at: suggestion.recordedAt,
      suggestion,
      ...(instructionReference ? { instructionReference } : {}),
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
