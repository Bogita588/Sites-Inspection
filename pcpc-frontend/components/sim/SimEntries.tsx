import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { api } from '@/lib/api';
import {
  CATEGORY_LABEL,
  DEFECT_SEVERITY_LABEL,
  DEFECT_SEVERITY_TONE,
  DEFECT_STATUS_LABEL,
  DEFECT_STATUS_TONE,
  INSTRUCTION_PRIORITY_LABEL,
  INSTRUCTION_PRIORITY_TONE,
  INSTRUCTION_STATUS_LABEL,
  INSTRUCTION_STATUS_TONE,
  VISIBILITY_SHORT,
  VISIBILITY_TONE,
  formatDate,
  formatDateTime,
} from '@/lib/format';
import type { ApiAttachment, DownloadTicket } from '@/types/api';
import type { Defect, Observation, SiteInstruction } from '@/types/view';

/** Who can see it, what it is about, and whether it matters for the BOQ. The same chips on every kind of entry. */
function Chips({ visibility, category, affectsBoq }: { visibility: Observation['visibility']; category?: Observation['category']; affectsBoq?: boolean }) {
  return (
    <>
      <Badge tone={VISIBILITY_TONE[visibility]}>{VISIBILITY_SHORT[visibility]}</Badge>
      {category && category !== 'general' && <Badge>{CATEGORY_LABEL[category]}</Badge>}
      {affectsBoq && <Badge tone="warning">Affects BOQ</Badge>}
    </>
  );
}

const card = 'rounded-lg border border-border bg-card p-3';

async function openFile(projectId: string, attachmentId: string) {
  const ticket = await api<DownloadTicket>(`/projects/${projectId}/attachments/${attachmentId}/download`);
  window.open(ticket.url, '_blank', 'noopener,noreferrer');
}

/** An entry's own photos, videos and PDFs, small, under its text. Photos show; anything else opens on request. */
export function EntryFiles({ projectId, files }: { projectId: string; files?: ApiAttachment[] }) {
  if (!files || files.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label="Files">
      {files.map((file) =>
        file.mimeType.startsWith('image/') ? (
          <li key={file.id}><AttachmentImage projectId={projectId} attachmentId={file.id} alt={file.originalFilename} className="size-20 rounded-md border border-border object-cover" /></li>
        ) : (
          <li key={file.id}>
            <button type="button" className="flex size-20 flex-col items-center justify-center gap-1 rounded-md border border-border bg-surface px-1 text-2xs font-bold" onClick={() => void openFile(projectId, file.id)}>
              <Icon name={file.mimeType.startsWith('video/') ? 'clock' : 'file'} className="size-5 text-muted-foreground" />
              <span className="w-full truncate text-center">{file.mimeType.startsWith('video/') ? 'Video' : 'Open'}</span>
            </button>
          </li>
        ),
      )}
    </ul>
  );
}

export function ObservationEntry({ observation, projectId, files }: { observation: Observation; projectId: string; files?: ApiAttachment[] }) {
  return (
    <li className={card}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="pcpc-eyebrow">{observation.reference}</span>
        <Chips visibility={observation.visibility} category={observation.category} affectsBoq={observation.affectsBoq} />
      </div>
      <p className="mt-1 whitespace-pre-line text-sm">{observation.description}</p>
      <p className="mt-1 text-2xs text-muted-foreground">
        {[observation.locationText, observation.disciplineName, `${observation.recordedBy.fullName}, ${formatDateTime(observation.recordedAt)}`].filter(Boolean).join(' · ')}
      </p>
      <EntryFiles projectId={projectId} files={files} />
    </li>
  );
}

export function DefectEntry({ defect, projectId, files }: { defect: Defect; projectId: string; files?: ApiAttachment[] }) {
  return (
    <li className={card}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="pcpc-eyebrow">{defect.reference}</span>
        <Badge tone={DEFECT_SEVERITY_TONE[defect.severity]}>{DEFECT_SEVERITY_LABEL[defect.severity]}</Badge>
        <Badge tone={DEFECT_STATUS_TONE[defect.status]}>{DEFECT_STATUS_LABEL[defect.status]}</Badge>
        <Chips visibility={defect.visibility} category={defect.category} affectsBoq={defect.affectsBoq} />
      </div>
      <h4 className="mt-1 text-sm font-bold">{defect.title}</h4>
      <p className="mt-0.5 whitespace-pre-line text-xs text-muted-foreground">{defect.description}</p>
      <p className="mt-1 text-2xs text-muted-foreground">
        {[defect.locationText, defect.assignedOrganisationName && `For ${defect.assignedOrganisationName}`, defect.dueDate && `Due ${formatDate(defect.dueDate)}`, `Raised by ${defect.identifiedBy.fullName}`].filter(Boolean).join(' · ')}
      </p>
      <EntryFiles projectId={projectId} files={files} />
    </li>
  );
}

export function InstructionEntry({ instruction, projectId, files }: { instruction: SiteInstruction; projectId: string; files?: ApiAttachment[] }) {
  return (
    <li className={card}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="pcpc-eyebrow">{instruction.reference}</span>
        <Badge tone={INSTRUCTION_PRIORITY_TONE[instruction.priority]}>{INSTRUCTION_PRIORITY_LABEL[instruction.priority]}</Badge>
        <Badge tone={INSTRUCTION_STATUS_TONE[instruction.status]}>{INSTRUCTION_STATUS_LABEL[instruction.status]}</Badge>
        <Chips visibility={instruction.visibility} category={instruction.category} affectsBoq={instruction.affectsBoq} />
      </div>
      <h4 className="mt-1 text-sm font-bold">{instruction.title}</h4>
      <p className="mt-0.5 whitespace-pre-line text-xs text-muted-foreground">{instruction.body}</p>
      <p className="mt-1 text-2xs text-muted-foreground">
        {[instruction.assignedOrganisation && `For ${instruction.assignedOrganisation.name}`, instruction.dueDate && `Due ${formatDate(instruction.dueDate)}`, `Written by ${instruction.createdBy.fullName}`].filter(Boolean).join(' · ')}
      </p>
      <EntryFiles projectId={projectId} files={files} />
    </li>
  );
}
