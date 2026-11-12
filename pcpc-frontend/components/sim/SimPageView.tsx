'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { InstructionEntry, ObservationEntry } from '@/components/sim/SimEntries';
import { EvidencePicker } from '@/components/sim/EvidencePicker';
import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { api } from '@/lib/api';
import { ATTENDANCE_LABEL, ATTENDANCE_TONE, SIM_STATE_LABEL, SIM_STATE_TONE, VISIT_TYPE_LABEL, formatDate, formatDateTime } from '@/lib/format';
import { describeSize } from '@/lib/image';
import { orderPageFiles } from '@/lib/sim';
import type { ApiAttachment, DownloadTicket } from '@/types/api';
import type { Observation, SiteInstruction, SiteVisit } from '@/types/view';

interface Props {
  projectId: string;
  visit: SiteVisit;
  /** May this person write on the page right now? */
  canWrite: boolean;
  /** May this person close the inspection (the project manager, while it is open)? */
  canClose: boolean;
  /** Why not, when they may not. */
  lockedReason: string | null;
  observations: Observation[];
  instructions: SiteInstruction[];
  /** Where a note came from, as words, for a source key (the author's discipline, or their role). */
  sourceOf: (sourceKey: string | undefined) => string | null;
  files: ApiAttachment[];
  /** The files of each entry, by the entry's id. */
  entryFiles?: Record<string, ApiAttachment[]>;
  /** Which sections this person's role may see at all. */
  sections: { observations: boolean; instructions: boolean };
  /** Opens the entry form. */
  onAdd: () => void;
  /** Opens the dialog that closes the inspection. */
  onCloseInspection: () => void;
  /** Attaches files to the visit itself; throws (after telling the person) when it fails. */
  onAddFiles: (files: File[], options: { simPage: boolean; pageNumber?: number }) => Promise<void>;
}

async function openFile(projectId: string, attachmentId: string) {
  const ticket = await api<DownloadTicket>(`/projects/${projectId}/attachments/${attachmentId}/download`);
  window.open(ticket.url, '_blank', 'noopener,noreferrer');
}

function Section({ title, count, empty, children }: { title: string; count: number; empty: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h2 className="text-sm font-bold">{title} <span className="font-normal text-muted-foreground">({count})</span></h2>
      {count === 0 ? <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">{empty}</p> : <ul className="space-y-2">{children}</ul>}
    </section>
  );
}

/**
 * One visit's page of the Site Instruction Manual: who the visit is for, whether it is open, and everything recorded on it that this
 * person is allowed to see. People who may write get one button that opens the entry form.
 */
export function SimPageView({ projectId, visit, canWrite, canClose, lockedReason, observations, instructions, sourceOf, files, entryFiles = {}, sections, onAdd, onCloseInspection, onAddFiles }: Props) {
  const [picked, setPicked] = useState<File[]>([]);
  const [simPage, setSimPage] = useState(false);
  const [pageNumber, setPageNumber] = useState('');
  const [attaching, setAttaching] = useState(false);
  const ordered = orderPageFiles(files);

  async function attach() {
    if (picked.length === 0) return;
    setAttaching(true);
    try {
      await onAddFiles(picked, { simPage, ...(simPage && Number(pageNumber) > 0 ? { pageNumber: Number(pageNumber) } : {}) });
      setPicked([]);
      setSimPage(false);
      setPageNumber('');
    } catch {
      // Already reported; the files stay chosen so they can be sent again.
    } finally {
      setAttaching(false);
    }
  }

  return (
    <div className="space-y-5">
      <Link href={`/projects/${projectId}/sim`} className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground">
        <Icon name="back" className="size-4" />
        All inspections
      </Link>

      <header className="pcpc-card bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="pcpc-eyebrow">{visit.reference}</span>
          <Badge tone={SIM_STATE_TONE[visit.status]}>{SIM_STATE_LABEL[visit.status]}</Badge>
          <Badge>{VISIT_TYPE_LABEL[visit.visitType]}</Badge>
        </div>
        <h1 className="mt-1 text-lg font-bold">{visit.purpose}</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {[visit.locationText, visit.constructionStage, visit.scheduledAt && formatDateTime(visit.scheduledAt), `Opened by ${visit.requestedBy.fullName}`].filter(Boolean).join(' · ')}
        </p>
        {visit.visitType === 'emergency' && visit.emergencyReason && (
          <div className="mt-3 rounded-md border border-danger/30 bg-danger-soft p-3">
            <div className="pcpc-eyebrow text-danger">Emergency: why it could not wait</div>
            <p className="mt-1 text-xs">{visit.emergencyReason}</p>
          </div>
        )}
        {visit.attendees.length > 0 && (
          <div className="mt-3">
            <div className="pcpc-eyebrow mb-1">Present at this inspection</div>
            <ul className="flex flex-wrap gap-1.5">
              {visit.attendees.map((attendee) => (
                <li key={attendee.userId}><Badge tone={ATTENDANCE_TONE[attendee.attendance]}>{`${attendee.fullName} (${ATTENDANCE_LABEL[attendee.attendance]})`}</Badge></li>
              ))}
            </ul>
          </div>
        )}
        {visit.completedAt && <p className="mt-2 text-2xs text-muted-foreground">{`Closed ${formatDate(visit.completedAt)}`}</p>}
      </header>

      {canWrite ? (
        <div className="flex flex-col gap-2 rounded-lg border border-success/30 bg-success/10 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs">This page is open. You can add observations and instructions.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={onAdd}>
              <Icon name="plus" className="size-4" />
              Add to this page
            </button>
            {canClose && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={onCloseInspection}>Close inspection</button>}
          </div>
        </div>
      ) : (
        <>
          {lockedReason && <p role="status" className="rounded-lg border border-border bg-surface p-3 text-xs text-muted-foreground">{lockedReason}</p>}
          {canClose && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={onCloseInspection}>Close inspection</button>}
        </>
      )}

      {sections.observations && (
        <Section title="Observations" count={observations.length} empty="No observations on this page that you can see.">
          {observations.map((observation) => <ObservationEntry key={observation.id} observation={observation} projectId={projectId} files={entryFiles[observation.id]} sourceText={sourceOf(observation.sourceKey)} />)}
        </Section>
      )}
      {sections.instructions && (
        <Section title="Instructions" count={instructions.length} empty="No instructions on this page that you can see.">
          {instructions.map((instruction) => <InstructionEntry key={instruction.id} instruction={instruction} projectId={projectId} files={entryFiles[instruction.id]} />)}
        </Section>
      )}

      <section aria-label="Files" className="space-y-2">
        <h2 className="text-sm font-bold">Files on this page <span className="font-normal text-muted-foreground">({ordered.length})</span></h2>
        {ordered.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No files yet. A photo of the paper SIM page goes here.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {ordered.map((file) => (
              <li key={file.id} className="overflow-hidden rounded-lg border border-border bg-card">
                {file.mimeType.startsWith('image/') ? (
                  <AttachmentImage projectId={projectId} attachmentId={file.id} alt={file.originalFilename} className="aspect-square w-full object-cover" />
                ) : (
                  <button type="button" className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-surface text-xs font-bold" onClick={() => void openFile(projectId, file.id)}>
                    <Icon name="file" className="size-6 text-muted-foreground" />
                    Open
                  </button>
                )}
                <div className="p-2">
                  <p className="truncate text-2xs font-bold">{file.kind === 'sim_page' ? (file.simPageNumber ? `SIM page ${file.simPageNumber}` : 'SIM page') : file.originalFilename}</p>
                  <p className="text-2xs text-muted-foreground">{describeSize(file.sizeBytes)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        {canWrite && (
          <div className="space-y-2 rounded-lg border border-border bg-card p-3">
            <EvidencePicker label="Add files to this page" files={picked} onChange={setPicked} />
            {picked.length > 0 && (
              <>
                <label className="flex min-h-11 items-center gap-2 text-xs">
                  <input type="checkbox" className="size-4" checked={simPage} onChange={(event) => setSimPage(event.target.checked)} />
                  This is a photo of the paper SIM page
                </label>
                {simPage && (
                  <label className="block">
                    <span className="pcpc-eyebrow mb-1 block">Page number (optional)</span>
                    <input type="number" min={1} max={9999} className="pcpc-input w-32" value={pageNumber} onChange={(event) => setPageNumber(event.target.value)} />
                  </label>
                )}
                <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" disabled={attaching} onClick={() => void attach()}>
                  {attaching ? 'Attaching...' : `Attach ${picked.length} ${picked.length === 1 ? 'file' : 'files'}`}
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
