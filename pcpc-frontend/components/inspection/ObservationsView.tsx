import { useEffect, useState } from 'react';
import { NewObservationDialog, type ObservationFormData } from '@/components/inspection/NewObservationDialog';
import { AddPhotos } from '@/components/ui/AddPhotos';
import { PhotoButton } from '@/components/ui/FileGallery';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { Column, ResponsiveList } from '@/components/ui/ResponsiveList';
import {
  formatDate,
  formatDateTime,
} from '@/lib/format';
import { canDo } from '@/lib/portal';
import { preloadImages } from '@/lib/preload';
import type { Persona } from '@/lib/persona';
import type { Discipline, Observation, SiteVisit } from '@/types/view';
import type { ProjectDetail } from '@/types/api';

interface ObservationsViewProps {
  project: ProjectDetail;
  observations: Observation[];
  siteVisits: SiteVisit[];
  disciplines: Discipline[];
  /** The author's own discipline, which a new observation starts with. */
  defaultDisciplineId?: string;
  activePersona: Persona;
  selectedObs?: Observation | null;
  onClearSelectedObs?: () => void;
  onSelectObs?: (obs: Observation) => void;
  onSelectVisit?: (siteVisitId: string) => void;
  onDraftInstruction?: (obs: Observation) => void;
  /** Where a note came from, as words, for a source key. */
  sourceOf?: (sourceKey: string | undefined) => string | null;
  onCreateObservation: (data: ObservationFormData) => void | Promise<void>;
  /** Edits an observation (marked as edited). Given only where the person may edit. */
  onEditObservation?: (observation: Observation, data: ObservationFormData) => void | Promise<void>;
}

export function ObservationsView({
  project,
  observations,
  siteVisits,
  disciplines,
  defaultDisciplineId,
  activePersona,
  selectedObs: externalSelectedObs,
  onClearSelectedObs,
  onSelectObs: externalSelectObs,
  onSelectVisit,
  onDraftInstruction,
  sourceOf,
  onCreateObservation,
  onEditObservation,
}: ObservationsViewProps) {
  const [internalSelectedObs, setInternalSelectedObs] = useState<Observation | null>(null);
  const selectedObs = externalSelectedObs !== undefined ? externalSelectedObs : internalSelectedObs;
  // When an observation opens, the larger size of its first photos is fetched quietly, so they open at once.
  const firstPhotos = selectedObs?.attachments?.slice(0, 3).map((photo) => photo.mediumUrl).join('|') ?? '';
  useEffect(() => {
    if (firstPhotos) preloadImages(firstPhotos.split('|'));
  }, [firstPhotos]);
  const setSelectedObs = (obs: Observation | null) => {
    if (externalSelectObs && obs) externalSelectObs(obs);
    if (onClearSelectedObs && !obs) onClearSelectedObs();
    setInternalSelectedObs(obs);
  };

  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [visitFilter, setVisitFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  // The observation being logged (with the inspection to start from, if any) or edited.
  const [creating, setCreating] = useState<{ visitId?: string } | null>(null);
  const [editingObs, setEditingObs] = useState<Observation | null>(null);

  const canRecord = canDo(activePersona.session, 'observation:create', project.id);

  const visibleObservations = observations.filter((obs) => {
    // Who may see an observation is decided by the server. This screen shows what it was sent.

    if (disciplineFilter !== 'all' && obs.disciplineId !== disciplineFilter) return false;
    if (visitFilter === 'linked' && !obs.siteVisitId) return false;
    if (visitFilter === 'standalone' && obs.siteVisitId) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchRef = obs.reference.toLowerCase().includes(q);
      const matchDesc = obs.description.toLowerCase().includes(q);
      const matchLoc = obs.locationText?.toLowerCase().includes(q);
      const matchDisc = obs.disciplineName?.toLowerCase().includes(q);
      if (!matchRef && !matchDesc && !matchLoc && !matchDisc) return false;
    }
    return true;
  });

  const totalObs = visibleObservations.length;
  const linkedObs = visibleObservations.filter((o) => Boolean(o.siteVisitId)).length;

  const handleOpenCreateModal = (preselectedVisitId?: string) => setCreating(preselectedVisitId ? { visitId: preselectedVisitId } : {});

  const columns: Column<Observation>[] = [
    {
      header: 'Reference',
      cell: (o) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="pcpc-code font-bold">{o.reference}</span>
          {sourceOf?.(o.sourceKey) && <span className="pcpc-badge">{sourceOf(o.sourceKey)}</span>}
        </span>
      ),
    },
    {
      header: 'Discipline',
      cell: (o) => (
        <span className="font-semibold text-xs text-foreground">
          {o.disciplineName || 'General'}
        </span>
      ),
    },
    {
      header: 'Finding / Description',
      cell: (o) => (
        <div className="max-w-md">
          <p className="line-clamp-2 text-xs text-foreground font-medium">{o.description}</p>
          <div className="flex items-center gap-2 mt-0.5 text-2xs text-muted-foreground">
            {o.locationText && <span>{o.locationText}</span>}
            {o.attachments && o.attachments.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-primary font-semibold flex items-center gap-0.5">
                  <Icon name="camera" className="size-3" /> Photo Attached
                </span>
              </>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Visit Link',
      cell: (o) =>
        o.siteVisitReference ? (
          <span className="pcpc-code bg-secondary text-primary font-bold">
            {o.siteVisitReference}
          </span>
        ) : (
          <span className="text-2xs text-muted-foreground italic">Standalone</span>
        ),
    },
    {
      header: 'Recorded',
      numeric: true,
      cell: (o) => (
        <div className="text-right">
          <p className="num text-xs text-foreground font-medium">{formatDate(o.recordedAt)}</p>
          <p className="text-2xs text-muted-foreground">{o.recordedBy.fullName.split(' ')[0]}</p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Title & Quick Capture CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Site Observations Register
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            Plain factual notes: what was seen, where, and when. An observation records reality; it orders
            nothing and blames no one.
          </p>
        </div>
        {canRecord && (
          <button
            type="button"
            onClick={() => handleOpenCreateModal()}
            className="pcpc-btn pcpc-btn-primary shrink-0 self-start sm:self-auto"
          >
            <Icon name="camera" className="size-4" />
            Quick-Log Observation
          </button>
        )}
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Total Findings</div>
          <div className="pcpc-kpi-value text-foreground">{totalObs}</div>
          <div className="text-2xs text-muted-foreground mt-1">Logged on project</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Linked to Site Visits</div>
          <div className="pcpc-kpi-value text-info">{linkedObs}</div>
          <div className="text-2xs text-muted-foreground mt-1">Recorded during inspections</div>
        </div>
      </div>

      {/* Filters */}
      <div className="pcpc-card p-3 sm:p-4 bg-card flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          <button
            type="button"
            onClick={() => setDisciplineFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
              disciplineFilter === 'all'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-accent'
            }`}
          >
            All Disciplines
          </button>
          {disciplines.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDisciplineFilter(d.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                disciplineFilter === d.id
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              }`}
            >
              {d.code} · {d.name.split(' ')[0]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={visitFilter}
            onChange={(e) => setVisitFilter(e.target.value)}
            className="pcpc-input text-xs w-auto py-1 px-2.5 h-9"
          >
            <option value="all">All Records</option>
            <option value="linked">Linked to Visit</option>
            <option value="standalone">Standalone</option>
          </select>

          <div className="relative min-w-[160px] sm:w-52">
            <input
              type="text"
              placeholder="Search findings..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pcpc-input text-xs pl-8 h-9"
            />
            <div className="absolute left-2.5 top-2.5 text-muted-foreground pointer-events-none">
              <Icon name="filter" className="size-4" />
            </div>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Observations List */}
      {visibleObservations.length === 0 ? (
        <EmptyState
          title="No observations found"
          action={
            canRecord ? (
              <button
                type="button"
                onClick={() => handleOpenCreateModal()}
                className="pcpc-btn pcpc-btn-primary"
              >
                <Icon name="camera" className="size-4" />
                Log First Observation
              </button>
            ) : undefined
          }
        >
          {searchQuery || disciplineFilter !== 'all'
            ? 'No findings match the current filter criteria.'
            : 'No site findings have been recorded on this project yet.'}
        </EmptyState>
      ) : (
        <ResponsiveList
          rows={visibleObservations}
          columns={columns}
          rowKey={(o) => o.id}
          label="Site Observations Register"
          onSelect={(o) => setSelectedObs(o)}
          renderCard={(o) => (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="pcpc-code font-bold">{o.reference}</span>
                <div className="flex items-center gap-1.5">
                  {o.siteVisitReference && (
                    <span className="pcpc-code bg-secondary text-primary font-bold text-2xs">
                      {o.siteVisitReference}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-2xs font-bold text-muted-foreground uppercase tracking-wide">
                <span>{o.disciplineName}</span>
                {o.constructionStage && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{o.constructionStage}</span>
                  </>
                )}
              </div>

              <p className="font-semibold text-foreground text-sm line-clamp-3">
                {o.description}
              </p>

              <div className="flex items-center justify-between text-2xs text-muted-foreground pt-1 border-t border-border/60">
                <span className="truncate">{o.locationText || 'Location not specified'}</span>
                <span className="num shrink-0 font-medium">{formatDate(o.recordedAt)}</span>
              </div>
            </div>
          )}
        />
      )}

      {/* Detail Modal */}
      {selectedObs && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="pcpc-card w-full max-w-2xl max-h-[90vh] flex flex-col bg-card shadow-lg overflow-hidden border border-border">
            <div className="flex items-center justify-between p-4 border-b border-border bg-sunken/40">
              <div className="flex items-center gap-2">
                <span className="pcpc-code font-bold">{selectedObs.reference}</span>
                {sourceOf?.(selectedObs.sourceKey) && <span className="pcpc-badge">{`From: ${sourceOf(selectedObs.sourceKey)}`}</span>}
                {selectedObs.version > 1 && <Badge tone="warning">Edited</Badge>}
                <span className="text-2xs font-bold uppercase text-muted-foreground hidden sm:inline">
                  {selectedObs.disciplineName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedObs(null)}
                className="flex size-8 items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
              <div>
                <div className="pcpc-eyebrow">On-Site Finding</div>
                <p className="text-base text-foreground font-medium leading-relaxed mt-1">
                  {selectedObs.description}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-secondary/50 rounded-md border border-border text-xs">
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Engineering Discipline
                  </span>
                  <span className="font-semibold text-foreground">
                    {selectedObs.disciplineName || 'General'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Specific Site Location
                  </span>
                  <span className="font-semibold text-foreground">
                    {selectedObs.locationText || 'Site-wide'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Recorded By
                  </span>
                  <span className="font-semibold text-foreground">
                    {selectedObs.recordedBy.fullName}
                  </span>
                  <span className="text-2xs text-muted-foreground block">
                    {selectedObs.recordedBy.role} · {formatDateTime(selectedObs.recordedAt)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Associated Site Visit
                  </span>
                  {selectedObs.siteVisitReference ? (
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="pcpc-code font-bold text-primary">
                        {selectedObs.siteVisitReference}
                      </span>
                      {onSelectVisit && selectedObs.siteVisitId && (
                        <button
                          type="button"
                          onClick={() => {
                            const visitId = selectedObs.siteVisitId;
                            setSelectedObs(null);
                            if (visitId) onSelectVisit(visitId);
                          }}
                          className="text-2xs text-primary font-semibold hover:underline"
                        >
                          View Site Visit →
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted-foreground italic">Standalone Observation</span>
                  )}
                </div>
              </div>

              {/* Photo Evidence with Drafting Frame Corner Ticks */}
              {selectedObs.attachments && selectedObs.attachments.length > 0 && (
                <div>
                  <div className="pcpc-eyebrow mb-2">Photographic Evidence</div>
                  <div className="grid grid-cols-1 gap-3">
                    {selectedObs.attachments.map((att) => (
                      <div key={att.id} className="space-y-1.5">
                        <figure className="pcpc-drafting-frame overflow-hidden rounded-md border border-border bg-black/5">
                          <PhotoButton
                            projectId={project.id}
                            attachmentId={att.id}
                            links={att}
                            name="Site observation photo"
                            {...(att.caption ? { caption: att.caption } : {})}
                            context={`Observation ${selectedObs.reference}${selectedObs.locationText ? ` \u00b7 ${selectedObs.locationText}` : ''}`}
                            takenAt={att.uploadedAt}
                            sizeBytes={att.fileSize}
                            className="w-full max-h-72 object-cover"
                          />
                        </figure>
                        {att.caption && (
                          <p className="text-xs text-muted-foreground italic px-1">
                            {att.caption}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Engineering Rule Notice */}
              <div className="p-3.5 bg-sunken rounded-md border border-border text-xs space-y-2">
                <div className="font-bold text-foreground flex items-center gap-1.5">
                  <Icon name="alert" className="size-4 text-portal" />
                  What happens next?
                </div>
                <p className="text-muted-foreground text-2xs leading-relaxed">
                  This is a record of fact. If something on site must be done about it, a consultant or the
                  project manager can order it formally by issuing a <strong>Site Instruction</strong>.
                </p>
                {canDo(activePersona.session, 'instruction:create', project.id) && onDraftInstruction && (
                  <button
                    type="button"
                    onClick={() => {
                      const obs = selectedObs;
                      setSelectedObs(null);
                      onDraftInstruction(obs);
                    }}
                    className="pcpc-btn pcpc-btn-primary text-xs flex items-center gap-1.5 w-full justify-center mt-2 py-1.5"
                  >
                    <Icon name="briefcase" className="size-3.5" />
                    Issue Site Instruction from this Finding
                  </button>
                )}
              </div>
            </div>

            <div className="p-3 border-t border-border bg-sunken/30 flex items-center justify-between">
              <span className="text-2xs text-muted-foreground font-mono">
                Version {selectedObs.version}
              </span>
              <div className="flex items-center gap-2">
                {canDo(activePersona.session, 'observation:edit', project.id) && canDo(activePersona.session, 'document:upload', project.id) && !['closed', 'completed'].includes(siteVisits.find((visit) => visit.id === selectedObs.siteVisitId)?.status ?? '') && (
                  <AddPhotos projectId={project.id} entityType="observation" entityId={selectedObs.id} reference={selectedObs.reference} />
                )}
                {onEditObservation && canDo(activePersona.session, 'observation:edit', project.id) && (
                  <button type="button" onClick={() => setEditingObs(selectedObs)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
                    Edit observation
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedObs(null)}
                  className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {creating && (
        <NewObservationDialog
          disciplines={disciplines}
          {...(defaultDisciplineId ? { defaultDisciplineId } : {})}
          siteVisits={siteVisits.filter((visit) => visit.status === 'open')}
          onSave={async (data) => void (await onCreateObservation(data))}
          onClose={() => setCreating(null)}
        />
      )}
      {editingObs && onEditObservation && (
        <NewObservationDialog
          mode="edit"
          disciplines={disciplines}
          siteVisits={siteVisits}
          observation={editingObs}
          requireReason={siteVisits.find((visit) => visit.id === editingObs.siteVisitId)?.status === 'closed'}
          onSave={async (data) => {
            await onEditObservation(editingObs, data);
            setSelectedObs(null);
          }}
          onClose={() => setEditingObs(null)}
        />
      )}
    </div>
  );
}
