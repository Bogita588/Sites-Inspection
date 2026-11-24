import { InstructionEntry, ObservationEntry } from '@/components/sim/SimEntries';
import { SuggestionEntry } from '@/components/suggestions/SuggestionEntry';
import type { EntryItem } from '@/lib/sim-lines';
import type { ApiAttachment } from '@/types/api';
import type { Observation, SiteInstruction, Suggestion } from '@/types/view';

interface Props {
  items: EntryItem[];
  projectId: string;
  /** The files of each entry, by the entry's id. */
  entryFiles: Record<string, ApiAttachment[]>;
  sourceOf: (sourceKey: string | undefined) => string | null;
  /** May this person edit what is written here (an open inspection, and a role that writes)? */
  canWrite: boolean;
  onEditObservation: (observation: Observation) => void;
  onEditInstruction: (instruction: SiteInstruction) => void;
  onOpenInstruction?: ((instruction: SiteInstruction) => void) | undefined;
  waitingFor?: ((instruction: SiteInstruction) => string | null) | undefined;
  /** Given only to those who issue: issues one draft. */
  onIssue?: ((instruction: SiteInstruction) => void) | undefined;
  canAddSuggestionPhotos?: ((suggestion: Suggestion) => boolean) | undefined;
  onDecideSuggestion?: ((suggestion: Suggestion, decision: 'accepted' | 'noted' | 'declined') => void) | undefined;
}

/**
 * What is already written on the page: observations, instructions and suggestions in one list, in the order they were written, each
 * with its number and who wrote it. The same cards as before, so editing, acting and deciding work as they always did.
 */
export function EntryList({ items, projectId, entryFiles, sourceOf, canWrite, onEditObservation, onEditInstruction, onOpenInstruction, waitingFor, onIssue, canAddSuggestionPhotos, onDecideSuggestion }: Props) {
  if (items.length === 0) return null;
  return (
    <ol aria-label="Entries on this page" className="space-y-2">
      {items.map((item, index) => {
        const number = index + 1;
        if (item.kind === 'observation') {
          const observation = item.observation;
          return <ObservationEntry key={item.id} number={number} observation={observation} projectId={projectId} files={entryFiles[observation.id]} sourceText={sourceOf(observation.sourceKey)} {...(canWrite ? { onEdit: () => onEditObservation(observation), canAddPhotos: true } : {})} />;
        }
        if (item.kind === 'instruction') {
          const instruction = item.instruction;
          return (
            <InstructionEntry
              key={item.id}
              number={number}
              instruction={instruction}
              projectId={projectId}
              files={entryFiles[instruction.id]}
              {...(onOpenInstruction ? { onOpen: () => onOpenInstruction(instruction) } : {})}
              {...(waitingFor ? { waiting: waitingFor(instruction) } : {})}
              {...(onIssue && instruction.status === 'draft' ? { onIssue: () => onIssue(instruction) } : {})}
              {...(canWrite && (instruction.status === 'issued' || instruction.status === 'draft') ? { onEdit: () => onEditInstruction(instruction) } : {})}
            />
          );
        }
        const suggestion = item.suggestion;
        return (
          <SuggestionEntry
            key={item.id}
            number={number}
            suggestion={suggestion}
            projectId={projectId}
            files={entryFiles[suggestion.id]}
            {...(canAddSuggestionPhotos?.(suggestion) ? { canAddPhotos: true } : {})}
            {...(onDecideSuggestion ? { onDecide: (decision: 'accepted' | 'noted' | 'declined') => onDecideSuggestion(suggestion, decision) } : {})}
          />
        );
      })}
    </ol>
  );
}
