import { RemoveRecordButton } from '@/components/documents/RemoveRecordControls';
import { AuthorTag } from '@/components/sim/AuthorTag';
import { AddPhotos } from '@/components/ui/AddPhotos';
import { FileGallery } from '@/components/ui/FileGallery';
import { Badge } from '@/components/ui/Badge';
import { instructionTypeLabel } from '@/lib/instruction-types';
import {
  INSTRUCTION_STATUS_LABEL,
  INSTRUCTION_STATUS_TONE,
  formatDate,
  formatDateTime,
} from '@/lib/format';
import type { ApiAttachment } from '@/types/api';
import type { Observation, SiteInstruction } from '@/types/view';

/** What an instruction is for. Nothing says who can see it: every party reads everything in the book. */
function Chips({ instructionType }: { instructionType?: SiteInstruction['instructionType'] }) {
  return <>{instructionType && <Badge>{instructionTypeLabel(instructionType)}</Badge>}</>;
}

const card = 'rounded-lg border border-border bg-card p-4 shadow-xs';

/** The files of one entry. A photo opens full size; other files open in a new tab. */
export function EntryFiles({ projectId, files, onRemove }: { projectId: string; files?: ApiAttachment[]; onRemove?: (file: ApiAttachment) => void }) {
  return <FileGallery projectId={projectId} {...(files ? { files } : {})} {...(onRemove ? { onRemove } : {})} />;
}

/** An observation is "edited" once its version has moved past the first: it is marked, and the change is in its history. */
export const isEdited = (observation: Pick<Observation, 'version'>): boolean => observation.version > 1;

export function ObservationEntry({
  observation,
  projectId,
  files,
  sourceText,
  onEdit,
  canAddPhotos,
  number,
}: {
  observation: Observation;
  projectId: string;
  files?: ApiAttachment[];
  sourceText?: string | null;
  /** Given only to those who write observations. */
  onEdit?: () => void;
  /** Given to those who may add files, while the inspection is open. */
  canAddPhotos?: boolean;
  /** Its place on the page. With it, the entry shows who wrote it. */
  number?: number;
}) {
  return (
    <li className={`${card} border-l-4 border-l-sky-500`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {number !== undefined && <span className="pcpc-eyebrow">{`${number}.`}</span>}
        <Badge tone="info">Observation</Badge>
        <span className="pcpc-eyebrow">{observation.reference}</span>
        {sourceText && <Badge tone="info">{`From: ${sourceText}`}</Badge>}
        {isEdited(observation) && <Badge tone="warning">Edited</Badge>}
        <span className="ml-auto flex gap-2">
          {canAddPhotos && <AddPhotos projectId={projectId} entityType="observation" entityId={observation.id} reference={observation.reference} />}
          {onEdit && (
            <button type="button" aria-label={`Edit observation ${observation.reference}`} onClick={onEdit} className="pcpc-btn pcpc-btn-secondary min-h-11 text-sm">
              Edit
            </button>
          )}
          <RemoveRecordButton projectId={projectId} kind="observation" id={observation.id} reference={observation.reference} />
        </span>
      </div>
      <p className="mt-2 whitespace-pre-line text-base">{observation.description}</p>
      {number !== undefined ? (
        <>
          {(observation.locationText || observation.disciplineName) && <p className="mt-1 text-xs text-muted-foreground">{[observation.locationText, observation.disciplineName].filter(Boolean).join(' \u00b7 ')}</p>}
          <AuthorTag person={observation.recordedBy} at={observation.recordedAt} />
        </>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          {[observation.locationText, observation.disciplineName, `${observation.recordedBy.fullName}, ${formatDateTime(observation.recordedAt)}`].filter(Boolean).join(' \u00b7 ')}
        </p>
      )}
      <EntryFiles projectId={projectId} files={files} />
    </li>
  );
}

export function InstructionEntry({
  instruction,
  projectId,
  files,
  onEdit,
  onOpen,
  waiting,
  number,
  onIssue,
}: {
  instruction: SiteInstruction;
  projectId: string;
  files?: ApiAttachment[];
  /** Given only to those who write instructions, for a draft or an issued instruction. */
  onEdit?: () => void;
  /** Opens the instruction to read its thread and act on it. */
  onOpen?: () => void;
  /** What waits on the viewer for this instruction, in words. */
  waiting?: string | null;
  /** Its place on the page. With it, the entry shows who wrote it. */
  number?: number;
  /** Given to those who issue, for a draft. */
  onIssue?: () => void;
}) {
  return (
    <li className={`${card} border-l-4 border-l-primary`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {number !== undefined && <span className="pcpc-eyebrow">{`${number}.`}</span>}
        <Badge tone="warning">Instruction</Badge>
        <span className="pcpc-eyebrow">{instruction.reference}</span>
        <Badge tone={INSTRUCTION_STATUS_TONE[instruction.status]}>{INSTRUCTION_STATUS_LABEL[instruction.status]}</Badge>
        <Chips instructionType={instruction.instructionType} />
        {instruction.amendmentCount ? <Badge tone="warning">{`Edited \u00d7${instruction.amendmentCount}`}</Badge> : null}
        {onEdit && (
          <button type="button" aria-label={`Edit instruction ${instruction.reference}`} onClick={onEdit} className="pcpc-btn pcpc-btn-secondary ml-auto min-h-11 text-sm">
            Edit
          </button>
        )}
      </div>
      <h4 className="mt-2 text-base font-bold">{instruction.title}</h4>
      <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{instruction.body}</p>
      {number !== undefined ? (
        <>
          {(instruction.assignedOrganisation || instruction.dueDate) && (
            <p className="mt-1 text-xs text-muted-foreground">{[instruction.assignedOrganisation && `For ${instruction.assignedOrganisation.name}`, instruction.dueDate && `Due ${formatDate(instruction.dueDate)}`].filter(Boolean).join(' \u00b7 ')}</p>
          )}
          <AuthorTag person={instruction.createdBy} at={instruction.createdAt} issuedBy={instruction.issuedBy} issuedAt={instruction.issuedAt} />
        </>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          {[instruction.assignedOrganisation && `For ${instruction.assignedOrganisation.name}`, instruction.dueDate && `Due ${formatDate(instruction.dueDate)}`, `Written by ${instruction.createdBy.fullName}`].filter(Boolean).join(' \u00b7 ')}
        </p>
      )}
      <EntryFiles projectId={projectId} files={files} />
      {(onOpen || waiting || onIssue) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {onIssue && instruction.status === 'draft' && (
            <button type="button" aria-label={`Issue instruction ${instruction.reference}`} onClick={onIssue} className="pcpc-btn pcpc-btn-primary min-h-11 text-sm">Issue</button>
          )}
          {waiting && <Badge tone="warning">{`Waiting for you: ${waiting}`}</Badge>}
          {onOpen && (
            <button type="button" aria-label={`Open instruction ${instruction.reference}`} onClick={onOpen} className={`pcpc-btn min-h-11 text-sm ${waiting ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
              {waiting ? 'Open and act' : 'Open'}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
