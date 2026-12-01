import { RemoveRecordButton } from '@/components/documents/RemoveRecordControls';
import { AuthorTag } from '@/components/sim/AuthorTag';
import { EntryFiles } from '@/components/sim/SimEntries';
import { AddPhotos } from '@/components/ui/AddPhotos';
import { Badge } from '@/components/ui/Badge';
import { SUGGESTION_STATUS_LABEL, SUGGESTION_STATUS_TONE, formatDateTime } from '@/lib/format';
import type { ApiAttachment, SuggestionStatus } from '@/types/api';
import type { Suggestion } from '@/types/view';

/** One suggestion: what was asked, who asked, and what was decided and why. The project manager gets the three decisions while it waits. */
export function SuggestionEntry({
  suggestion,
  projectId,
  files,
  onDecide,
  canAddPhotos = false,
  open = false,
  onWriteInstruction,
  instructionRefs = [],
  number,
}: {
  suggestion: Suggestion;
  projectId: string;
  files?: ApiAttachment[];
  /** True for the person who wrote it, while it waits for a decision. */
  canAddPhotos?: boolean;
  /** Given only to those who decide, and only while the suggestion waits. */
  onDecide?: (decision: Exclude<SuggestionStatus, 'submitted'>) => void;
  /** Opened from a link or a notification. */
  open?: boolean;
  /** Given only to those who write instructions, and only for an accepted suggestion. */
  onWriteInstruction?: () => void;
  /** References of the instructions already written from it. */
  instructionRefs?: string[];
  /** Its place on the page. With it, the entry shows who wrote it. */
  number?: number;
}) {
  const button = 'pcpc-btn pcpc-btn-secondary min-h-11 text-sm';
  const approve = 'pcpc-btn pcpc-btn-success min-h-11 text-sm';
  const writer = suggestion.onBehalfOfName ? `${suggestion.onBehalfOfName}, written by ${suggestion.recordedBy.fullName}` : suggestion.recordedBy.fullName;
  return (
    <li id={`suggestion-${suggestion.id}`} className={`rounded-lg border border-l-4 border-l-teal-600 bg-card p-4 shadow-xs ${open ? 'border-primary' : 'border-border'}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {number !== undefined && <span className="pcpc-eyebrow">{`${number}.`}</span>}
        {number !== undefined && <Badge tone="success">Suggestion</Badge>}
        <span className="pcpc-eyebrow">{suggestion.reference}</span>
        <Badge tone={SUGGESTION_STATUS_TONE[suggestion.status]}>{SUGGESTION_STATUS_LABEL[suggestion.status]}</Badge>
        {suggestion.siteVisitReference && <Badge>{suggestion.siteVisitReference}</Badge>}
      </div>
      <p className="mt-2 whitespace-pre-line text-base">{suggestion.description}</p>
      {number !== undefined ? (
        <>
          {suggestion.locationText && <p className="mt-1 text-xs text-muted-foreground">{suggestion.locationText}</p>}
          <AuthorTag label="Suggested by" person={suggestion.recordedBy} at={suggestion.recordedAt} forName={suggestion.onBehalfOfName} />
        </>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">{[suggestion.locationText, `${writer}, ${formatDateTime(suggestion.recordedAt)}`].filter(Boolean).join(' · ')}</p>
      )}
      <EntryFiles projectId={projectId} files={files} />
      {canAddPhotos && (
        <div className="mt-2">
          <AddPhotos projectId={projectId} entityType="suggestion" entityId={suggestion.id} reference={suggestion.reference} />
        </div>
      )}
      {suggestion.status !== 'submitted' && (
        <div className="mt-2 rounded-md border border-border bg-surface p-2 text-xs">
          <p className="font-bold">{`${SUGGESTION_STATUS_LABEL[suggestion.status]} by ${suggestion.decidedBy?.fullName ?? 'the project manager'}${suggestion.decidedAt ? `, ${formatDateTime(suggestion.decidedAt)}` : ''}`}</p>
          {suggestion.decisionReason && <p className="mt-0.5 whitespace-pre-line text-muted-foreground">{suggestion.decisionReason}</p>}
        </div>
      )}
      {instructionRefs.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{`Instructions written from it: ${instructionRefs.join(', ')}`}</p>}
      {onWriteInstruction && suggestion.status === 'accepted' && (
        <div className="mt-2">
          <button type="button" className={button} onClick={onWriteInstruction}>Write instruction from this suggestion</button>
        </div>
      )}
      <RemoveRecordButton projectId={projectId} kind="suggestion" id={suggestion.id} reference={suggestion.reference} wrapClass="mt-2" />
      {onDecide && suggestion.status === 'submitted' && (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={`Decide ${suggestion.reference}`}>
          <button type="button" className={approve} onClick={() => onDecide('accepted')}>Approve</button>
          <button type="button" className={button} onClick={() => onDecide('declined')}>Close, no instruction</button>
        </div>
      )}
    </li>
  );
}
