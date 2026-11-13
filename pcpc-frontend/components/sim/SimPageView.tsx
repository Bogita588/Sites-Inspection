'use client';

import Link from 'next/link';
import { useState } from 'react';

import { PaperManual } from '@/components/sim/PaperManual';
import type { PageChanges } from '@/components/sim/PageDetailsDialog';
import { InstructionEntry, ObservationEntry } from '@/components/sim/SimEntries';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { ATTENDANCE_LABEL, ATTENDANCE_TONE, SIM_STATE_LABEL, SIM_STATE_TONE, VISIT_TYPE_LABEL, formatDate, formatDateTime } from '@/lib/format';
import { paperPages, type PendingPage } from '@/lib/paper';
import type { ApiAttachment } from '@/types/api';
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
  /** Everything attached to the inspection itself: the pages of the paper manual, and any other files. */
  files: ApiAttachment[];
  /** The files of each entry, by the entry's id. */
  entryFiles?: Record<string, ApiAttachment[]>;
  /** Which sections this person's role may see at all. */
  sections: { observations: boolean; instructions: boolean };
  /** May this person file pages of the paper manual right now (they file the manual, and the inspection is open)? */
  canFilePages: boolean;
  /** Opens the entry form. */
  onAdd: () => void;
  /** Opens the dialog that closes the inspection. */
  onCloseInspection: () => void;
  /** Files pages of the paper manual. Resolves with the positions of the ones that failed (they stay to be tried again). */
  onFilePages: (items: PendingPage[]) => Promise<number[]>;
  /** Corrects a filed page. Throws (after telling the person) when it fails. */
  onUpdatePage: (id: string, changes: PageChanges) => Promise<void>;
}

type Filter = 'all' | 'observations' | 'instructions';

function Tile({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2.5">
      <p className="text-xl font-bold leading-none">{value}</p>
      <p className="mt-1 text-2xs font-bold tracking-wide text-muted-foreground uppercase">{label}</p>
      {hint && <p className="mt-0.5 text-2xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * One inspection's page of the Site Instruction Manual. At the top, what the inspection is and the main actions; then a summary, then
 * everything recorded on it that this person may see (with filters); and at the bottom the paper manual: the signed pages, photographed
 * on site.
 */
export function SimPageView({
  projectId,
  visit,
  canWrite,
  canClose,
  lockedReason,
  observations,
  instructions,
  sourceOf,
  files,
  entryFiles = {},
  sections,
  canFilePages,
  onAdd,
  onCloseInspection,
  onFilePages,
  onUpdatePage,
}: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const pages = paperPages(files);
  const both = sections.observations && sections.instructions;
  const showObservations = sections.observations && (filter === 'all' || filter === 'observations');
  const showInstructions = sections.instructions && (filter === 'all' || filter === 'instructions');
  const present = visit.attendees.filter((attendee) => attendee.attendance === 'attended');

  const chips: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: (sections.observations ? observations.length : 0) + (sections.instructions ? instructions.length : 0) },
    ...(sections.observations ? [{ key: 'observations' as const, label: 'Observations', count: observations.length }] : []),
    ...(sections.instructions ? [{ key: 'instructions' as const, label: 'Instructions', count: instructions.length }] : []),
  ];

  const primary = 'pcpc-btn pcpc-btn-primary min-h-11 text-sm';
  const secondary = 'pcpc-btn pcpc-btn-secondary min-h-11 text-sm';

  return (
    <div className="space-y-5 pb-20 md:pb-0">
      <Link href={`/projects/${projectId}/sim`} className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground">
        <Icon name="back" className="size-4" />
        Site Instruction Manual
      </Link>

      <header className="pcpc-card space-y-3 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pcpc-eyebrow">{visit.reference}</span>
              <Badge tone={SIM_STATE_TONE[visit.status]}>{SIM_STATE_LABEL[visit.status]}</Badge>
              <Badge>{VISIT_TYPE_LABEL[visit.visitType]}</Badge>
            </div>
            <h1 className="text-xl font-bold leading-tight md:text-2xl">{visit.purpose}</h1>
            <p className="text-xs text-muted-foreground">
              {[visit.locationText, visit.constructionStage, visit.scheduledAt ? formatDateTime(visit.scheduledAt) : null, `Opened by ${visit.requestedBy.fullName}`, visit.completedAt ? `Closed ${formatDate(visit.completedAt)}` : null].filter(Boolean).join(' \u00b7 ')}
            </p>
          </div>
          {/* The main actions: on a phone they are in the bar at the bottom of the screen instead. */}
          <div className="hidden flex-wrap gap-2 md:flex">
            {canWrite && (
              <button type="button" className={primary} onClick={onAdd}>
                <Icon name="plus" className="size-4" />
                Add to this page
              </button>
            )}
            {canFilePages && (
              <a href="#paper-manual" className={secondary}>
                <Icon name="camera" className="size-4" />
                Paper manual
              </a>
            )}
            {canClose && <button type="button" className={secondary} onClick={onCloseInspection}>Close inspection</button>}
          </div>
        </div>

        {visit.visitType === 'emergency' && visit.emergencyReason && (
          <div className="rounded-md border border-danger/30 bg-danger-soft p-3">
            <div className="pcpc-eyebrow text-danger">Emergency: why it could not wait</div>
            <p className="mt-1 text-xs">{visit.emergencyReason}</p>
          </div>
        )}

        {visit.attendees.length > 0 && (
          <div>
            <div className="pcpc-eyebrow mb-1">Present at this inspection</div>
            <ul className="flex flex-wrap gap-1.5">
              {visit.attendees.map((attendee) => (
                <li key={attendee.userId}><Badge tone={ATTENDANCE_TONE[attendee.attendance]}>{`${attendee.fullName} (${ATTENDANCE_LABEL[attendee.attendance]})`}</Badge></li>
              ))}
            </ul>
          </div>
        )}
      </header>

      {!canWrite && lockedReason && <p role="status" className="rounded-lg border border-border bg-surface p-3 text-xs text-muted-foreground">{lockedReason}</p>}
      {!canWrite && !lockedReason && null}
      {canWrite && <p className="rounded-lg border border-success/30 bg-success/10 p-3 text-xs">This page is open. You can add observations and instructions, and file the pages of the paper manual.</p>}
      {!canWrite && canClose && (
        <div className="md:hidden">
          <button type="button" className={secondary} onClick={onCloseInspection}>Close inspection</button>
        </div>
      )}

      <div role="group" aria-label="Summary" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {sections.observations && <Tile label="Observations" value={observations.length} />}
        {sections.instructions && <Tile label="Instructions" value={instructions.length} />}
        <Tile label="Paper pages" value={pages.length} />
        <Tile label="Present" value={present.length} {...(present.length === 0 && visit.status === 'open' ? { hint: 'Recorded at closing' } : {})} />
      </div>

      {(sections.observations || sections.instructions) && (
        <section aria-label="Entries" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Entries</h2>
            {both && (
              <div role="group" aria-label="Show entries" className="flex flex-wrap gap-1.5">
                {chips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    aria-pressed={filter === chip.key}
                    onClick={() => setFilter(chip.key)}
                    className={`pcpc-btn min-h-11 text-xs ${filter === chip.key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}
                  >
                    {`${chip.label} (${chip.count})`}
                  </button>
                ))}
              </div>
            )}
          </div>

          {showObservations && (
            <div role="region" aria-label="Observations" className="space-y-2">
              <h3 className="text-sm font-bold">Observations <span className="font-normal text-muted-foreground">({observations.length})</span></h3>
              {observations.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No observations on this page that you can see.</p>
              ) : (
                <ul className="space-y-2">
                  {observations.map((observation) => (
                    <ObservationEntry key={observation.id} observation={observation} projectId={projectId} files={entryFiles[observation.id]} sourceText={sourceOf(observation.sourceKey)} />
                  ))}
                </ul>
              )}
            </div>
          )}
          {showInstructions && (
            <div role="region" aria-label="Instructions" className="space-y-2">
              <h3 className="text-sm font-bold">Instructions <span className="font-normal text-muted-foreground">({instructions.length})</span></h3>
              {instructions.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No instructions on this page that you can see.</p>
              ) : (
                <ul className="space-y-2">
                  {instructions.map((instruction) => (
                    <InstructionEntry key={instruction.id} instruction={instruction} projectId={projectId} files={entryFiles[instruction.id]} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      <PaperManual projectId={projectId} files={files} canFile={canFilePages} onFile={onFilePages} onUpdate={onUpdatePage} />

      {/* On a phone, the two actions people use on site stay within reach, above the bottom menu. */}
      {(canWrite || canFilePages) && (
        <div className="pb-safe fixed inset-x-0 bottom-14 z-20 flex gap-2 border-t border-border bg-card p-2 md:hidden">
          {canWrite && (
            <button type="button" className={`${primary} flex-1`} onClick={onAdd}>
              <Icon name="plus" className="size-4" />
              Add entry
            </button>
          )}
          {canFilePages && (
            <a href="#paper-manual" className={`${secondary} flex-1`}>
              <Icon name="camera" className="size-4" />
              Paper page
            </a>
          )}
        </div>
      )}
    </div>
  );
}
