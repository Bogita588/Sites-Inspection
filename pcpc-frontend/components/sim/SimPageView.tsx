'use client';

import Link from 'next/link';

import { PaperManual } from '@/components/sim/PaperManual';
import type { PageChanges } from '@/components/sim/PageDetailsDialog';
import { InstructionEntry, ObservationEntry } from '@/components/sim/SimEntries';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { ATTENDANCE_LABEL, ATTENDANCE_TONE, SIM_STATE_LABEL, SIM_STATE_TONE, VISIT_TYPE_LABEL, formatDate } from '@/lib/format';
import type { PendingPage } from '@/lib/paper';
import type { ApiAttachment, ProjectOrganisation, SiteReportKind } from '@/types/api';
import { SuggestionEntry } from '@/components/suggestions/SuggestionEntry';
import type { Observation, SiteInstruction, SiteVisit, Suggestion } from '@/types/view';
import { useProjectPath } from '@/lib/project-route';
import { SimPagePdfButton } from '@/components/sim/SimPagePdfButton';

const REPORT_KINDS: { key: SiteReportKind; label: string }[] = [
  { key: 'site_report', label: 'Site report' },
  { key: 'site_instruction', label: 'Site instructions' },
  { key: 'site_incident', label: 'Site incident' },
];

interface Props {
  projectId: string;
  project: { name: string; organisations: ProjectOrganisation[] };
  visit: SiteVisit;
  /** May this person write observations and instructions here right now (a consultant or the clerk of works, while the page is open)? */
  canWrite: boolean;
  /** May this person close the inspection (the project manager, while it is open)? */
  canClose: boolean;
  /** Why not, when they may not. */
  lockedReason: string | null;
  observations: Observation[];
  instructions: SiteInstruction[];
  /** Where a note came from, as words, for a source key. */
  sourceOf: (sourceKey: string | undefined) => string | null;
  /** Everything attached to the inspection itself: the pages of the paper manual, and any other files. */
  files: ApiAttachment[];
  /** The files of each entry, by the entry's id. */
  entryFiles?: Record<string, ApiAttachment[]>;
  /** Which sections this person's role may see at all. */
  sections: { observations: boolean; instructions: boolean; suggestions?: boolean };
  /** The client's suggestions that belong to this inspection. */
  suggestions?: Suggestion[];
  /** Opens an instruction to read its thread and act on it (acknowledge, reply, verify). Offered to everyone who may see instructions. */
  onOpenInstruction?: (instruction: SiteInstruction) => void;
  /** What waits on this person for an instruction, in words, or null. */
  waitingFor?: (instruction: SiteInstruction) => string | null;
  /** May this person write a suggestion (the client, or PLENG for them)? Allowed whether or not the inspection is open. */
  canSuggest?: boolean;
  onAddSuggestion?: () => void;
  /** Given only to the project manager. */
  onDecideSuggestion?: (suggestion: Suggestion, decision: 'accepted' | 'noted' | 'declined') => void;
  /** True for the person who wrote the suggestion, while it waits for a decision. */
  canAddSuggestionPhotos?: (suggestion: Suggestion) => boolean;
  /** May this person file pages of the paper manual right now? */
  canFilePages: boolean;
  /** Opens the same dialog as the Observations page, with this inspection already chosen. */
  onAddObservation: () => void;
  /** Opens the same dialog as the Instructions page, with this inspection already chosen. */
  onAddInstruction: () => void;
  onEditObservation: (observation: Observation) => void;
  onEditInstruction: (instruction: SiteInstruction) => void;
  /** Ticks or unticks the checklist. Throws (after telling the person) when it fails. */
  onSetReportKinds: (kinds: SiteReportKind[]) => Promise<void>;
  onCloseInspection: () => void;
  onFilePages: (items: PendingPage[]) => Promise<number[]>;
  onUpdatePage: (id: string, changes: PageChanges) => Promise<void>;
}

/** A labelled fact in the header. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="pcpc-eyebrow">{label}</dt>
      <dd className="mt-0.5 text-base font-semibold text-foreground break-words">{children}</dd>
    </div>
  );
}

function Tile({ label, value, children }: { label: string; value: number | string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2.5">
      <p className="text-xl font-bold leading-none">{value}</p>
      <p className="mt-1 text-2xs font-bold tracking-wide text-muted-foreground uppercase">{label}</p>
      {children}
    </div>
  );
}

/**
 * One inspection's page of the Site Instruction Manual, laid out as the people who use it asked: what the sheet is (company, project,
 * date, number, reported by, and an optional checklist); its figures; the observations, each with its photos and files; the
 * instructions the same way; and last the paper manual, which can have several pages. Observations and instructions are added with
 * the same dialogs as on their own pages, and only the consultants and the clerk of works add or edit them.
 */
export function SimPageView({
  projectId,
  project,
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
  suggestions = [],
  canSuggest = false,
  onAddSuggestion,
  onOpenInstruction,
  waitingFor,
  onDecideSuggestion,
  canAddSuggestionPhotos,
  canFilePages,
  onAddObservation,
  onAddInstruction,
  onEditObservation,
  onEditInstruction,
  onSetReportKinds,
  onCloseInspection,
  onFilePages,
  onUpdatePage,
}: Props) {
  const path = useProjectPath(projectId);
  const present = visit.attendees.filter((attendee) => attendee.attendance === 'attended');
  const contractors = project.organisations.filter((organisation) => organisation.projectRole === 'contractor').map((organisation) => organisation.organisationName);
  // Reported by: whoever issued the instructions listed on this sheet. With none, the person who opened the inspection.
  const issuers = [...new Set(instructions.map((instruction) => (instruction.issuedBy ?? instruction.createdBy).fullName))];
  const reportedBy = issuers.length > 0 ? issuers.join(', ') : visit.requestedBy.fullName;

  function toggle(kind: SiteReportKind) {
    const next = visit.reportKinds.includes(kind) ? visit.reportKinds.filter((entry) => entry !== kind) : [...visit.reportKinds, kind];
    void onSetReportKinds(next).catch(() => {});
  }

  const secondary = 'pcpc-btn pcpc-btn-secondary min-h-11 text-sm';
  const primary = 'pcpc-btn pcpc-btn-primary min-h-11 text-sm';

  return (
    <div className="space-y-5">
      <Link href={path(`/sim`)} className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground">
        <Icon name="back" className="size-4" />
        Site Instruction Book
      </Link>

      {/* 1. What this sheet is */}
      <header aria-label="Site Instruction Manual sheet" className="pcpc-card space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pcpc-eyebrow">Site Instruction Manual</span>
              <Badge tone={SIM_STATE_TONE[visit.status]}>{SIM_STATE_LABEL[visit.status]}</Badge>
              <Badge>{VISIT_TYPE_LABEL[visit.visitType]}</Badge>
            </div>
            <h1 className="text-xl font-bold leading-tight md:text-2xl">{visit.purpose}</h1>
            {(visit.locationText || visit.constructionStage) && <p className="text-xs text-muted-foreground">{[visit.locationText, visit.constructionStage].filter(Boolean).join(' \u00b7 ')}</p>}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <SimPagePdfButton projectId={projectId} visitId={visit.id} reference={visit.reference} />
            {canClose && <button type="button" className={secondary} onClick={onCloseInspection}>Close inspection</button>}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-3">
          <Fact label="Company (contractor)">{contractors.length > 0 ? contractors.join(', ') : 'No contractor on this project'}</Fact>
          <Fact label="Project">{project.name}</Fact>
          <Fact label="Date">{formatDate(visit.scheduledAt ?? visit.createdAt)}</Fact>
          <Fact label="Number">{visit.reference}</Fact>
          <Fact label="Reported by">{reportedBy}</Fact>
        </dl>

        <fieldset className="border-t border-border pt-3" disabled={!canWrite}>
          <legend className="pcpc-eyebrow mb-1 pr-2">This sheet is a (optional)</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {REPORT_KINDS.map((kind) => (
              <label key={kind.key} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={visit.reportKinds.includes(kind.key)} onChange={() => toggle(kind.key)} />
                {kind.label}
              </label>
            ))}
          </div>
        </fieldset>

        {visit.visitType === 'emergency' && visit.emergencyReason && (
          <div className="rounded-md border border-danger/30 bg-danger-soft p-3">
            <div className="pcpc-eyebrow text-danger">Emergency: why it could not wait</div>
            <p className="mt-1 text-xs">{visit.emergencyReason}</p>
          </div>
        )}
      </header>

      {(() => {
        const mine = onOpenInstruction && waitingFor ? instructions.map((instruction) => ({ instruction, what: waitingFor(instruction) })).filter((entry): entry is { instruction: SiteInstruction; what: string } => entry.what !== null) : [];
        if (mine.length === 0) return null;
        return (
          <section aria-label="Waiting for you" className="rounded-lg border border-warning/40 bg-warning-soft p-3">
            <h2 className="text-sm font-bold">{mine.length === 1 ? '1 instruction on this page is waiting for you' : `${mine.length} instructions on this page are waiting for you`}</h2>
            <ul className="mt-2 space-y-1.5">
              {mine.map(({ instruction, what }) => (
                <li key={instruction.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="pcpc-eyebrow">{instruction.reference}</span>
                  <span className="min-w-0 flex-1 font-semibold">{`${instruction.title}: ${what}`}</span>
                  <button type="button" aria-label={`${what}: ${instruction.reference}`} onClick={() => onOpenInstruction?.(instruction)} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs">Open and act</button>
                </li>
              ))}
            </ul>
          </section>
        );
      })()}

      {!canWrite && lockedReason && <p role="status" className="rounded-lg border border-border bg-surface p-3 text-xs text-muted-foreground">{lockedReason}</p>}

      {/* 2. The figures */}
      <div role="group" aria-label="Summary" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {sections.observations && <Tile label="Observations" value={observations.length} />}
        {sections.instructions && <Tile label="Instructions" value={instructions.length} />}
        {sections.suggestions && <Tile label="Suggestions" value={suggestions.length} />}
        <Tile label="Present at the site visit" value={present.length}>
          {present.length > 0 ? (
            <ul className="mt-1 flex flex-wrap gap-1">
              {present.map((attendee) => (
                <li key={attendee.userId}><Badge tone={ATTENDANCE_TONE[attendee.attendance]}>{`${attendee.fullName} (${ATTENDANCE_LABEL[attendee.attendance]})`}</Badge></li>
              ))}
            </ul>
          ) : (
            <p className="mt-0.5 text-xs text-muted-foreground">{visit.status === 'open' ? 'Recorded when the inspection is closed' : 'Nobody was recorded'}</p>
          )}
        </Tile>
      </div>

      {/* 3. Observations */}
      {sections.observations && (
        <section role="region" aria-label="Observations" className="pcpc-card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Observations <span className="text-sm font-normal text-muted-foreground">({observations.length})</span></h2>
            {canWrite && (
              <button type="button" className={primary} onClick={onAddObservation}>
                <Icon name="plus" className="size-4" />
                Add observation
              </button>
            )}
          </div>
          {observations.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No observations on this page that you can see.</p>
          ) : (
            <ul className="space-y-2">
              {observations.map((observation) => (
                <ObservationEntry key={observation.id} observation={observation} projectId={projectId} files={entryFiles[observation.id]} sourceText={sourceOf(observation.sourceKey)} {...(canWrite ? { onEdit: () => onEditObservation(observation), canAddPhotos: true } : {})} />
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 4. Instructions */}
      {sections.instructions && (
        <section role="region" aria-label="Instructions" className="pcpc-card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Instructions <span className="text-sm font-normal text-muted-foreground">({instructions.length})</span></h2>
            {canWrite && (
              <button type="button" className={primary} onClick={onAddInstruction}>
                <Icon name="plus" className="size-4" />
                Add instruction
              </button>
            )}
          </div>
          {instructions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No instructions on this page that you can see.</p>
          ) : (
            <ul className="space-y-2">
              {instructions.map((instruction) => (
                // A draft, or an issued instruction the contractor has not yet acknowledged, can be edited; after that a follow-up is issued.
                <InstructionEntry key={instruction.id} instruction={instruction} projectId={projectId} files={entryFiles[instruction.id]} {...(onOpenInstruction ? { onOpen: () => onOpenInstruction(instruction) } : {})} {...(waitingFor ? { waiting: waitingFor(instruction) } : {})} {...(canWrite && (instruction.status === 'issued' || instruction.status === 'draft') ? { onEdit: () => onEditInstruction(instruction) } : {})} />
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 4b. The client's suggestions: written at any time, whether or not the inspection is open */}
      {sections.suggestions && (
        <section role="region" aria-label="Suggestions" className="pcpc-card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Suggestions <span className="text-sm font-normal text-muted-foreground">({suggestions.length})</span></h2>
            {canSuggest && onAddSuggestion && (
              <button type="button" className={primary} onClick={onAddSuggestion}>
                <Icon name="plus" className="size-4" />
                Write a suggestion
              </button>
            )}
          </div>
          {suggestions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No suggestions on this page.</p>
          ) : (
            <ul className="space-y-2">
              {suggestions.map((suggestion) => (
                <SuggestionEntry key={suggestion.id} suggestion={suggestion} projectId={projectId} files={entryFiles[suggestion.id]} {...(canAddSuggestionPhotos?.(suggestion) ? { canAddPhotos: true } : {})} {...(onDecideSuggestion ? { onDecide: (decision: 'accepted' | 'noted' | 'declined') => onDecideSuggestion(suggestion, decision) } : {})} />
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 5. The paper manual: several pages */}
      <PaperManual projectId={projectId} files={files} canFile={canFilePages} onFile={onFilePages} onUpdate={onUpdatePage} />
    </div>
  );
}
