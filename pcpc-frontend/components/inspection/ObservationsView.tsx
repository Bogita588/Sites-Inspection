import { useState } from 'react';
import { PhotoField } from '@/components/ui/PhotoField';
import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { Column, ResponsiveList } from '@/components/ui/ResponsiveList';
import {
  formatDate,
  formatDateTime,
  VISIBILITY_LABEL,
  VISIBILITY_TONE,
} from '@/lib/format';
import { canDo } from '@/lib/portal';
import type { Persona } from '@/lib/persona';
import type { Discipline, Observation, SiteVisit } from '@/types/view';
import type { ProjectDetail, Visibility } from '@/types/api';

interface ObservationsViewProps {
  project: ProjectDetail;
  observations: Observation[];
  siteVisits: SiteVisit[];
  disciplines: Discipline[];
  activePersona: Persona;
  selectedObs?: Observation | null;
  onClearSelectedObs?: () => void;
  onSelectObs?: (obs: Observation) => void;
  onSelectVisit?: (siteVisitId: string) => void;
  onDraftInstruction?: (obs: Observation) => void;
  onLogDefect?: (obs: Observation) => void;
  onCreateObservation: (data: {
    description: string;
    disciplineId: string;
    locationText?: string;
    visibility: Visibility;
    siteVisitId?: string;
    photo?: File;
  }) => void | Promise<void>;
}

export function ObservationsView({
  project,
  observations,
  siteVisits,
  disciplines,
  activePersona,
  selectedObs: externalSelectedObs,
  onClearSelectedObs,
  onSelectObs: externalSelectObs,
  onSelectVisit,
  onDraftInstruction,
  onLogDefect,
  onCreateObservation,
}: ObservationsViewProps) {
  const [internalSelectedObs, setInternalSelectedObs] = useState<Observation | null>(null);
  const selectedObs = externalSelectedObs !== undefined ? externalSelectedObs : internalSelectedObs;
  const setSelectedObs = (obs: Observation | null) => {
    if (externalSelectObs && obs) externalSelectObs(obs);
    if (onClearSelectedObs && !obs) onClearSelectedObs();
    setInternalSelectedObs(obs);
  };

  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<string>('all');
  const [visitFilter, setVisitFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Field Quick-Capture state
  const [description, setDescription] = useState('');
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string>('');
  const [locationText, setLocationText] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('contractor');
  const [linkedVisitId, setLinkedVisitId] = useState<string>('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const canRecord = canDo(activePersona.session, 'site_visit:record', project.id);
  const userOrgRole = activePersona.portal;

  const visibleObservations = observations.filter((obs) => {
    if (userOrgRole === 'contractor' && obs.visibility === 'internal') return false;
    if (userOrgRole === 'client' && obs.visibility !== 'client') return false;

    if (disciplineFilter !== 'all' && obs.disciplineId !== disciplineFilter) return false;
    if (visibilityFilter !== 'all' && obs.visibility !== visibilityFilter) return false;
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
  const contractorObs = visibleObservations.filter((o) => o.visibility === 'contractor').length;
  const internalObs = visibleObservations.filter((o) => o.visibility === 'internal').length;
  const linkedObs = visibleObservations.filter((o) => Boolean(o.siteVisitId)).length;

  const handleOpenCreateModal = (preselectedVisitId?: string) => {
    setDescription('');
    setSelectedDisciplineId('');
    setLocationText('');
    setVisibility('contractor');
    setLinkedVisitId(preselectedVisitId || '');
    setPhotoFile(null);
    setIsCreateModalOpen(true);
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || isSaving) return;
    setIsSaving(true);
    try {
      await onCreateObservation({
        description: description.trim(),
        disciplineId: selectedDisciplineId,
        locationText: locationText.trim() || undefined,
        visibility,
        siteVisitId: linkedVisitId || undefined,
        photo: photoFile ?? undefined,
      });
      setIsCreateModalOpen(false);
    } catch {
      // The page has already said why. The form stays open so nothing typed is lost.
    } finally {
      setIsSaving(false);
    }
  };

  const columns: Column<Observation>[] = [
    {
      header: 'Reference',
      cell: (o) => <span className="pcpc-code font-bold">{o.reference}</span>,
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
      header: 'Visibility',
      cell: (o) => (
        <Badge tone={VISIBILITY_TONE[o.visibility]}>
          {o.visibility.toUpperCase()}
        </Badge>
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
            Factual findings recorded on site. An observation never turns into a defect or an
            instruction by itself.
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Total Findings</div>
          <div className="pcpc-kpi-value text-foreground">{totalObs}</div>
          <div className="text-2xs text-muted-foreground mt-1">Logged on project</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Contractor Visible</div>
          <div className="pcpc-kpi-value text-warning">{contractorObs}</div>
          <div className="text-2xs text-muted-foreground mt-1">Shared with site contractor</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">PLENG Internal Only</div>
          <div className="pcpc-kpi-value text-primary">{internalObs}</div>
          <div className="text-2xs text-muted-foreground mt-1">Confidential consultant notes</div>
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
          {userOrgRole === 'internal' && (
            <select
              value={visibilityFilter}
              onChange={(e) => setVisibilityFilter(e.target.value)}
              className="pcpc-input text-xs w-auto py-1 px-2.5 h-9"
            >
              <option value="all">All Visibility</option>
              <option value="internal">Internal Only</option>
              <option value="contractor">Contractor Visible</option>
              <option value="client">Shared with the client</option>
              <option value="all_parties">Shared with all parties</option>
            </select>
          )}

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
          {searchQuery || disciplineFilter !== 'all' || visibilityFilter !== 'all'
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
                  <Badge tone={VISIBILITY_TONE[o.visibility]}>
                    {o.visibility.toUpperCase()}
                  </Badge>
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
                <Badge tone={VISIBILITY_TONE[selectedObs.visibility]}>
                  {VISIBILITY_LABEL[selectedObs.visibility]}
                </Badge>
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
                          <AttachmentImage
                            projectId={project.id}
                            attachmentId={att.id}
                            alt="Site observation photo"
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
                  This finding is recorded for quality surveillance. If something on site does not
                  comply, it can be addressed formally by issuing a <strong>Site Instruction</strong>{' '}
                  or raising a <strong>Defect</strong>.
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
                {canDo(activePersona.session, 'defect:create', project.id) && onLogDefect && (
                  <button
                    type="button"
                    onClick={() => {
                      const obs = selectedObs;
                      setSelectedObs(null);
                      onLogDefect(obs);
                    }}
                    className="pcpc-btn pcpc-btn-secondary text-xs flex items-center gap-1.5 w-full justify-center mt-1.5 py-1.5 text-danger border-danger/40 hover:bg-danger/10"
                  >
                    <Icon name="alert" className="size-3.5 text-danger" />
                    Raise Non-Conformance Defect from this Finding
                  </button>
                )}
              </div>
            </div>

            <div className="p-3 border-t border-border bg-sunken/30 flex items-center justify-between">
              <span className="text-2xs text-muted-foreground font-mono">
                Version {selectedObs.version}
              </span>
              <button
                type="button"
                onClick={() => setSelectedObs(null)}
                className="pcpc-btn pcpc-btn-secondary text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Log Modal */}
      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="pcpc-card w-full max-w-xl max-h-[90vh] flex flex-col bg-card shadow-lg overflow-hidden border border-border">
            <div className="flex items-center justify-between p-4 border-b border-border bg-sunken/40">
              <div className="flex items-center gap-2">
                <Icon name="camera" className="size-5 text-primary" />
                <h3 className="font-bold text-foreground">Log Site Observation</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="flex size-8 items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-5" />
              </button>
            </div>

            <form onSubmit={handleQuickSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-4">
              <div>
                <label className="pcpc-eyebrow block mb-1">Discipline (optional, tap again to clear)</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {disciplines.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDisciplineId(selectedDisciplineId === d.id ? '' : d.id)}
                      className={`px-3 py-2 text-xs font-semibold rounded-md border text-left transition-colors ${
                        selectedDisciplineId === d.id
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card hover:bg-accent text-foreground'
                      }`}
                    >
                      <span className="block font-bold">{d.code}</span>
                      <span className="text-2xs opacity-80 truncate block">{d.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="pcpc-eyebrow block mb-1">Finding Description *</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Record factual condition observed on site (e.g. cover block spacing, honeycombing, conduit routing)..."
                  className="pcpc-input text-xs py-2 h-auto"
                  required
                />
              </div>

              <div>
                <label className="pcpc-eyebrow block mb-1">Location on Site</label>
                <input
                  type="text"
                  value={locationText}
                  onChange={(e) => setLocationText(e.target.value)}
                  placeholder="e.g. Block A, 4th Floor Slab, Grid B3-B5"
                  className="pcpc-input text-xs mb-1.5"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="pcpc-eyebrow block mb-1">Link to Site Visit</label>
                  <select
                    value={linkedVisitId}
                    onChange={(e) => setLinkedVisitId(e.target.value)}
                    className="pcpc-input text-xs"
                  >
                    <option value="">Standalone (Not on official visit)</option>
                    {siteVisits.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.reference} - {v.purpose.slice(0, 30)}...
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="pcpc-eyebrow block mb-1">Visibility Level</label>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as Visibility)}
                    className="pcpc-input text-xs"
                  >
                    <option value="contractor">Contractor & PLENG (Shared)</option>
                    <option value="internal">PLENG Internal Only (Confidential)</option>
                    <option value="client">Client & PLENG (not the contractor)</option>
                    <option value="all_parties">All parties (PLENG, contractor and client)</option>
                  </select>
                </div>
              </div>

              <PhotoField label="Photo evidence (optional)" file={photoFile} onChange={setPhotoFile} hint="Take a photo with the camera or choose one from the gallery." />

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="pcpc-btn pcpc-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="pcpc-btn pcpc-btn-primary text-xs">
                  Save Observation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
