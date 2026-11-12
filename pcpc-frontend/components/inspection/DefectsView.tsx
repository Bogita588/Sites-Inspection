import { useState, useEffect } from 'react';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { PhotoField } from '@/components/ui/PhotoField';
import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { Column, ResponsiveList } from '@/components/ui/ResponsiveList';
import {
  formatDate,
  formatDateTime,
  DEFECT_SEVERITY_LABEL,
  DEFECT_SEVERITY_TONE,
  DEFECT_STATUS_LABEL,
  DEFECT_STATUS_TONE,
  isDefectOverdue,
} from '@/lib/format';
import { canDo } from '@/lib/portal';
import type { Persona } from '@/lib/persona';
import type { Defect, Discipline, Observation, SiteInstruction, SiteVisit } from '@/types/view';
import type { DefectSeverity, DefectStatus, ProjectDetail, ProjectMember, Visibility } from '@/types/api';

interface DefectsViewProps {
  project: ProjectDetail;
  defects: Defect[];
  siteVisits: SiteVisit[];
  observations: Observation[];
  instructions: SiteInstruction[];
  members: ProjectMember[];
  disciplines: Discipline[];
  activePersona: Persona;
  selectedDefect?: Defect | null;
  onClearSelectedDefect?: () => void;
  onSelectDefect?: (def: Defect) => void;
  onSelectVisit?: (siteVisitId: string) => void;
  onSelectObservation?: (obs: Observation) => void;
  onSelectInstruction?: (ins: SiteInstruction) => void;
  initialObservationToDefect?: Observation | null;
  onClearInitialObservationToDefect?: () => void;
  onCreateDefect: (data: {
    title: string;
    description: string;
    locationText?: string;
    severity?: DefectSeverity;
    dueDate?: string;
    disciplineId?: string;
    siteVisitId?: string;
    observationId?: string;
    assignedProjectOrganisationId?: string;
    assignedToUserId?: string;
    visibility?: Visibility;
    photo?: File;
  }) => void | Promise<void>;
  onTransitionDefect: (
    defectId: string,
    toStatus: DefectStatus,
    options?: {
      comment?: string;
      assignedProjectOrganisationId?: string;
      assignedToUserId?: string;
      dueDate?: string;
    }
  ) => void | Promise<void>;
  onLinkInstruction: (defectId: string, instructionId: string) => void | Promise<void>;
  /** Uploads one photo to the defect. Rejects if the upload fails. */
  onAddEvidence: (defectId: string, evidence: { file: File }) => void | Promise<void>;
}

export function DefectsView({
  project,
  defects,
  observations,
  instructions,
  members,
  disciplines,
  activePersona,
  selectedDefect: externalSelectedDefect,
  onClearSelectedDefect,
  onSelectDefect: externalSelectDefect,
  onSelectVisit,
  onSelectObservation,
  onSelectInstruction,
  initialObservationToDefect,
  onClearInitialObservationToDefect,
  onCreateDefect,
  onTransitionDefect,
  onLinkInstruction,
  onAddEvidence,
}: DefectsViewProps) {
  const [internalSelectedDefect, setInternalSelectedDefect] = useState<Defect | null>(null);
  const selectedDef =
    externalSelectedDefect !== undefined ? externalSelectedDefect : internalSelectedDefect;
  const setSelectedDef = (def: Defect | null) => {
    if (externalSelectDefect && def) externalSelectDefect(def);
    if (onClearSelectedDefect && !def) onClearSelectedDefect();
    setInternalSelectedDefect(def);
  };

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isLinkInstructionModalOpen, setIsLinkInstructionModalOpen] = useState(false);
  const [isAddEvidenceModalOpen, setIsAddEvidenceModalOpen] = useState(false);

  // Form state for creating defect
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newSeverity, setNewSeverity] = useState<DefectSeverity>('medium');
  const [newLocation, setNewLocation] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newDisciplineId, setNewDisciplineId] = useState<string>('');
  const [newSiteVisitId, setNewSiteVisitId] = useState<string>('');
  const [newObservationId, setNewObservationId] = useState<string>('');
  const [newAssignedOrgId, setNewAssignedOrgId] = useState<string>('');
  const [newAssignedUserId, setNewAssignedUserId] = useState<string>('');
  const [newVisibility, setNewVisibility] = useState<Visibility>('contractor');
  const [newPhoto, setNewPhoto] = useState<File | null>(null);

  // Form state for assigning defect
  const [assignOrgId, setAssignOrgId] = useState('');
  const [assignUserId, setAssignUserId] = useState('');
  const [assignDueDate, setAssignDueDate] = useState('');
  const [assignComment, setAssignComment] = useState('');

  // Form state for rectification submission
  const [rectificationComment, setRectificationComment] = useState('');
  const [rectificationPhoto, setRectificationPhoto] = useState<File | null>(null);

  // Form state for verification sign-off
  const [verificationComment, setVerificationComment] = useState('');
  const [verificationPhoto, setVerificationPhoto] = useState<File | null>(null);

  // Form state for link instruction
  const [selectedInstructionToLink, setSelectedInstructionToLink] = useState('');

  // Form state for adding standalone evidence
  const [evidencePhoto, setEvidencePhoto] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  /** Runs a save. If it fails the page has already said why, and the screen stays as it was. */
  const attempt = async (work: () => Promise<void> | void): Promise<boolean> => {
    if (isSaving) return false;
    setIsSaving(true);
    try {
      await work();
      return true;
    } catch {
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // Permissions based on active role
  const canCreate = canDo(activePersona.session, 'defect:create', project.id);
  const canAssign = canDo(activePersona.session, 'defect:assign', project.id);
  const canRespond = canDo(activePersona.session, 'defect:respond', project.id);
  const canVerify = canDo(activePersona.session, 'defect:verify', project.id);
  const userPortal = activePersona.portal;

  // Opening the form from an observation fills it in once. State is adjusted while rendering
  // (not in an effect), so the empty form never flashes first.
  const [prefilledFrom, setPrefilledFrom] = useState<string | null>(null);
  if (initialObservationToDefect && initialObservationToDefect.id !== prefilledFrom) {
    const o = initialObservationToDefect;
    setPrefilledFrom(o.id);
    setNewTitle(`Non-conformance: ${o.description.slice(0, 50)}`);
    setNewDescription(`Defect identified following observation ${o.reference}:\n\n${o.description}`);
    setNewLocation(o.locationText || '');
    setNewObservationId(o.id);
    if (o.siteVisitId) setNewSiteVisitId(o.siteVisitId);
    const found = disciplines.find((d) => d.id === o.disciplineId || d.key === o.disciplineKey);
    if (found) setNewDisciplineId(found.id);
    setIsCreateModalOpen(true);
  }
  useEffect(() => {
    if (initialObservationToDefect) onClearInitialObservationToDefect?.();
  }, [initialObservationToDefect, onClearInitialObservationToDefect]);

  // Keep selected defect in sync with updated list
  const activeDefect = selectedDef
    ? defects.find((d) => d.id === selectedDef.id) || selectedDef
    : null;

  // Filter defects
  const visibleDefects = defects.filter((def) => {
    if (userPortal === 'contractor' && def.visibility === 'internal') return false;
    if (userPortal === 'client' && def.visibility !== 'client') return false;

    if (overdueOnly && !isDefectOverdue(def.dueDate, def.status)) return false;

    if (statusFilter === 'action_needed') {
      if (!['open', 'assigned', 'in_progress', 'reopened'].includes(def.status)) return false;
    } else if (statusFilter === 'under_verification') {
      if (def.status !== 'submitted_for_verification') return false;
    } else if (statusFilter !== 'all' && def.status !== statusFilter) {
      return false;
    }

    if (severityFilter !== 'all' && def.severity !== severityFilter) return false;

    if (disciplineFilter !== 'all') {
      if (def.disciplineId !== disciplineFilter && def.disciplineKey !== disciplineFilter) return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchRef = def.reference.toLowerCase().includes(q);
      const matchTitle = def.title.toLowerCase().includes(q);
      const matchDesc = def.description.toLowerCase().includes(q);
      const matchLoc = (def.locationText || '').toLowerCase().includes(q);
      const matchAssigned = (def.assignedOrganisationName || '').toLowerCase().includes(q);
      if (!matchRef && !matchTitle && !matchDesc && !matchLoc && !matchAssigned) return false;
    }
    return true;
  });

  // KPI Calculations
  const totalCount = defects.length;
  const criticalMajorCount = defects.filter((d) => d.severity === 'critical' || d.severity === 'high').length;
  const inProgressCount = defects.filter((d) => d.status === 'in_progress' || d.status === 'assigned').length;
  const underVerificationCount = defects.filter((d) => d.status === 'submitted_for_verification').length;
  const overdueCount = defects.filter((d) => isDefectOverdue(d.dueDate, d.status)).length;

  // Reset create form
  const resetCreateForm = () => {
    setNewTitle('');
    setNewDescription('');
    setNewSeverity('medium');
    setNewLocation('');
    setNewDueDate('');
    setNewSiteVisitId('');
    setNewObservationId('');
    setNewAssignedOrgId('');
    setNewAssignedUserId('');
    setNewVisibility('contractor');
    setNewPhoto(null);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDescription.trim()) return;
    const ok = await attempt(() =>
      onCreateDefect({
        title: newTitle.trim(),
        description: newDescription.trim(),
        locationText: newLocation.trim() || undefined,
        severity: newSeverity,
        dueDate: newDueDate || undefined,
        disciplineId: newDisciplineId || undefined,
        siteVisitId: newSiteVisitId || undefined,
        observationId: newObservationId || undefined,
        assignedProjectOrganisationId: newAssignedOrgId || undefined,
        assignedToUserId: newAssignedUserId || undefined,
        visibility: newVisibility,
        photo: newPhoto ?? undefined,
      })
    );
    if (ok) {
      resetCreateForm();
      setIsCreateModalOpen(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDefect || !assignOrgId) return;
    const ok = await attempt(() =>
      onTransitionDefect(activeDefect.id, 'assigned', {
        assignedProjectOrganisationId: assignOrgId,
        assignedToUserId: assignUserId || undefined,
        dueDate: assignDueDate || undefined,
        comment: assignComment.trim() || 'Assigned to contractor for rectification.',
      })
    );
    if (ok) setAssignComment('');
  };

  const handleStartRectification = async () => {
    if (!activeDefect) return;
    await attempt(() =>
      onTransitionDefect(activeDefect.id, 'in_progress', {
        comment: 'Contractor commenced physical rectification works on site.',
      })
    );
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDefect) return;
    // The photo goes first. If it cannot be stored, the defect is NOT sent for verification.
    const ok = await attempt(async () => {
      if (rectificationPhoto) await onAddEvidence(activeDefect.id, { file: rectificationPhoto });
      await onTransitionDefect(activeDefect.id, 'submitted_for_verification', {
        comment: rectificationComment.trim() || 'Rectification works finished. Submitted for consultant inspection and verification.',
      });
    });
    if (ok) {
      setRectificationComment('');
      setRectificationPhoto(null);
    }
  };

  const handleVerifyClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDefect) return;
    const ok = await attempt(async () => {
      if (verificationPhoto) await onAddEvidence(activeDefect.id, { file: verificationPhoto });
      await onTransitionDefect(activeDefect.id, 'closed', {
        comment: verificationComment.trim() || 'Physical re-inspection complete. Rectification verified compliant with specification. Defect closed.',
      });
    });
    if (ok) {
      setVerificationComment('');
      setVerificationPhoto(null);
    }
  };

  const handleRejectProof = async () => {
    if (!activeDefect || !verificationComment.trim()) return;
    const ok = await attempt(() =>
      onTransitionDefect(activeDefect.id, 'in_progress', {
        comment: `Verification REJECTED: ${verificationComment.trim()}`,
      })
    );
    if (ok) setVerificationComment('');
  };

  const handleReopen = async () => {
    if (!activeDefect) return;
    await attempt(() =>
      onTransitionDefect(activeDefect.id, 'reopened', {
        comment: 'Defect re-opened following subsequent site inspection failure or recurring issue.',
      })
    );
  };

  const handleLinkInstructionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDefect || !selectedInstructionToLink) return;
    const ok = await attempt(() => onLinkInstruction(activeDefect.id, selectedInstructionToLink));
    if (ok) {
      setSelectedInstructionToLink('');
      setIsLinkInstructionModalOpen(false);
    }
  };

  const handleAddEvidenceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDefect || !evidencePhoto) return;
    const ok = await attempt(() => onAddEvidence(activeDefect.id, { file: evidencePhoto }));
    if (ok) {
      setEvidencePhoto(null);
      setIsAddEvidenceModalOpen(false);
    }
  };

  // Columns definition for ResponsiveList
  const columns: Column<Defect>[] = [
    {
      header: 'Reference',
      cell: (def) => (
        <div>
          <span className="pcpc-code text-xs font-bold text-portal block">
            {def.reference}
          </span>
          <span className="text-2xs text-muted-foreground uppercase font-mono">
            {def.disciplineName?.split(' ')[0] || 'GEN'}
          </span>
        </div>
      ),
    },
    {
      header: 'Non-Conformance & Location',
      cell: (def) => (
        <div className="space-y-1">
          <div className="font-semibold text-xs sm:text-sm text-foreground leading-snug line-clamp-2">
            {def.title}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
            {def.locationText && (
              <span className="flex items-center gap-1">
                <Icon name="pin" className="size-3 text-portal shrink-0" />
                {def.locationText}
              </span>
            )}
            {def.siteVisitReference && (
              <span className="px-1.5 py-0.5 rounded bg-sunken font-mono">
                From {def.siteVisitReference}
              </span>
            )}
            {def.observationReference && (
              <span className="px-1.5 py-0.5 rounded bg-sunken font-mono">
                Obs: {def.observationReference}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Severity',
      cell: (def) => (
        <Badge tone={DEFECT_SEVERITY_TONE[def.severity]}>
          {DEFECT_SEVERITY_LABEL[def.severity]}
        </Badge>
      ),
    },
    {
      header: 'Status',
      cell: (def) => {
        const overdue = isDefectOverdue(def.dueDate, def.status);
        return (
          <div className="space-y-1">
            <Badge tone={DEFECT_STATUS_TONE[def.status]}>
              {DEFECT_STATUS_LABEL[def.status]}
            </Badge>
            {overdue && (
              <span className="block text-2xs font-extrabold text-danger animate-pulse">
                ⚠ OVERDUE
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'Assigned To',
      cell: (def) => (
        <div className="text-xs space-y-0.5">
          <span className="font-medium text-foreground block truncate max-w-[140px]">
            {def.assignedOrganisationName || 'Unassigned'}
          </span>
          {def.assignedToUserName && (
            <span className="text-2xs text-muted-foreground block truncate max-w-[140px]">
              {def.assignedToUserName}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Target Date',
      numeric: true,
      cell: (def) => {
        const overdue = isDefectOverdue(def.dueDate, def.status);
        return (
          <div className="text-xs space-y-0.5">
            <span className={`num block ${overdue ? 'text-danger font-bold' : 'text-muted-foreground'}`}>
              {formatDate(def.dueDate)}
            </span>
            {def.attachments && def.attachments.length > 0 && (
              <span className="inline-flex items-center gap-1 text-2xs text-primary font-medium">
                <Icon name="camera" className="size-3" />
                {def.attachments.length} {def.attachments.length === 1 ? 'photo' : 'photos'}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner / Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="pcpc-eyebrow">Quality Surveillance & Rectification</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Defects & Non-Conformance Register
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Track site defects through assignment, rectification proof submission, and formal consultant verification closure.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => {
              resetCreateForm();
              setIsCreateModalOpen(true);
            }}
            className="pcpc-btn pcpc-btn-primary flex items-center justify-center gap-2 shrink-0 self-start sm:self-auto"
          >
            <Icon name="plus" className="size-4" />
            <span>Log Defect</span>
          </button>
        )}
      </div>

      {/* KPI Metrics Dashboard Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="pcpc-card p-3.5 space-y-1">
          <span className="pcpc-eyebrow">Total Logged</span>
          <div className="text-xl sm:text-2xl font-extrabold text-foreground num">{totalCount}</div>
          <span className="text-2xs text-muted-foreground block">Surveillance register</span>
        </div>

        <div className="pcpc-card p-3.5 space-y-1">
          <span className="pcpc-eyebrow">High / Critical</span>
          <div className="text-xl sm:text-2xl font-extrabold text-danger num">{criticalMajorCount}</div>
          <span className="text-2xs text-muted-foreground block">Structural / safety risk</span>
        </div>

        <div className="pcpc-card p-3.5 space-y-1">
          <span className="pcpc-eyebrow">In Rectification</span>
          <div className="text-xl sm:text-2xl font-extrabold text-warning num">{inProgressCount}</div>
          <span className="text-2xs text-muted-foreground block">Contractor mobilized</span>
        </div>

        <div className="pcpc-card p-3.5 space-y-1">
          <span className="pcpc-eyebrow">Awaiting Sign-off</span>
          <div className="text-xl sm:text-2xl font-extrabold text-info num">{underVerificationCount}</div>
          <span className="text-2xs text-muted-foreground block">Proof submitted for MCE</span>
        </div>

        <div className="pcpc-card p-3.5 space-y-1 col-span-2 lg:col-span-1">
          <span className="pcpc-eyebrow text-danger">Overdue Defects</span>
          <div className="text-xl sm:text-2xl font-extrabold text-danger num">{overdueCount}</div>
          <span className="text-2xs text-muted-foreground block">Past agreed target date</span>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="pcpc-card p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search box */}
          <div className="relative flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reference, description, location, or contractor..."
              className="w-full h-9 pl-9 pr-3 rounded-md bg-sunken border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <span className="absolute left-3 top-2.5 text-muted-foreground">
              <Icon name="filter" className="size-4" />
            </span>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-3.5" />
              </button>
            )}
          </div>

          {/* Severity selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-2xs font-semibold text-muted-foreground uppercase">Severity:</span>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="h-9 px-2.5 rounded-md bg-sunken border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          {/* Discipline selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-2xs font-semibold text-muted-foreground uppercase">Discipline:</span>
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
              className="h-9 px-2.5 rounded-md bg-sunken border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="all">All Disciplines</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} - {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* Overdue toggle */}
          <button
            type="button"
            onClick={() => setOverdueOnly(!overdueOnly)}
            className={`h-9 px-3 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 ${
              overdueOnly
                ? 'bg-danger text-danger-foreground'
                : 'bg-sunken border border-border text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon name="alert" className="size-3.5" />
            <span>Overdue Only</span>
            {overdueCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-black/20 text-2xs num">
                {overdueCount}
              </span>
            )}
          </button>
        </div>

        {/* Status Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60">
          <span className="text-2xs font-bold text-muted-foreground uppercase mr-1">Status:</span>
          {[
            { id: 'all', label: 'All Items' },
            { id: 'action_needed', label: 'Action Needed' },
            { id: 'open', label: 'Open' },
            { id: 'assigned', label: 'Assigned' },
            { id: 'in_progress', label: 'In Rectification' },
            { id: 'under_verification', label: 'Awaiting Sign-off' },
            { id: 'closed', label: 'Closed & Verified' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1 rounded text-xs transition-colors font-medium ${
                statusFilter === tab.id
                  ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                  : 'bg-sunken hover:bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Defects Register Table / Mobile Cards */}
      {visibleDefects.length === 0 ? (
        <EmptyState
          title="No defects match the selected filters"
          action={
            canCreate && !searchQuery && statusFilter === 'all' ? (
              <button
                type="button"
                onClick={() => {
                  resetCreateForm();
                  setIsCreateModalOpen(true);
                }}
                className="pcpc-btn pcpc-btn-primary"
              >
                Log First Defect
              </button>
            ) : undefined
          }
        >
          {searchQuery || statusFilter !== 'all' || severityFilter !== 'all' || overdueOnly
            ? 'Try adjusting your search query, status filters, or severity criteria.'
            : 'No defects currently logged for this project.'}
        </EmptyState>
      ) : (
        <ResponsiveList<Defect>
          label="Site Defects Register"
          rows={visibleDefects}
          rowKey={(def: Defect) => def.id}
          columns={columns}
          onSelect={(def: Defect) => setSelectedDef(def)}
          renderCard={(def: Defect) => {
            const overdue = isDefectOverdue(def.dueDate, def.status);
            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="pcpc-code text-xs font-bold text-portal">
                      {def.reference}
                    </span>
                    <Badge tone={DEFECT_SEVERITY_TONE[def.severity]}>
                      {DEFECT_SEVERITY_LABEL[def.severity]}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={DEFECT_STATUS_TONE[def.status]}>
                      {DEFECT_STATUS_LABEL[def.status]}
                    </Badge>
                    {overdue && (
                      <span className="text-2xs font-black text-danger">
                        ⚠ OVERDUE
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <h3 className="font-bold text-sm text-foreground leading-snug line-clamp-2">
                    {def.title}
                  </h3>
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {def.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-muted-foreground pt-2 border-t border-border">
                  <div className="flex items-center gap-2">
                    {def.locationText && (
                      <span className="flex items-center gap-1">
                        <Icon name="pin" className="size-3 text-portal shrink-0" />
                        {def.locationText}
                      </span>
                    )}
                    {def.attachments && def.attachments.length > 0 && (
                      <span className="flex items-center gap-1 text-primary font-medium">
                        <Icon name="camera" className="size-3" />
                        {def.attachments.length}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">
                      {def.assignedOrganisationName || 'Unassigned'}
                    </span>
                    <span className={`num ${overdue ? 'text-danger font-bold' : ''}`}>
                      {formatDate(def.dueDate)}
                    </span>
                  </div>
                </div>
              </div>
            );
          }}
        />
      )}

      {/* =================================================================== */}
      {/* DEFECT DETAIL MODAL                                                 */}
      {/* =================================================================== */}
      {activeDefect && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={() => setSelectedDef(null)}
        >
          <div
            className="pcpc-card max-w-4xl w-full bg-surface border border-border shadow-2xl rounded-xl overflow-hidden my-auto max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-border bg-sunken/40 flex items-start justify-between gap-4 shrink-0">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="pcpc-code text-sm font-extrabold text-portal">
                    {activeDefect.reference}
                  </span>
                  <Badge tone={DEFECT_SEVERITY_TONE[activeDefect.severity]}>
                    Severity: {DEFECT_SEVERITY_LABEL[activeDefect.severity]}
                  </Badge>
                  <Badge tone={DEFECT_STATUS_TONE[activeDefect.status]}>
                    {DEFECT_STATUS_LABEL[activeDefect.status]}
                  </Badge>
                  {isDefectOverdue(activeDefect.dueDate, activeDefect.status) && (
                    <span className="px-2 py-0.5 rounded-full bg-danger/10 text-danger text-2xs font-extrabold flex items-center gap-1">
                      <Icon name="alert" className="size-3" />
                      OVERDUE ({formatDate(activeDefect.dueDate)})
                    </span>
                  )}
                </div>
                <h2 className="text-base sm:text-lg font-bold text-foreground leading-snug">
                  {activeDefect.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDef(null)}
                className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors"
              >
                <Icon name="close" className="size-5" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-4 sm:p-6 space-y-6 overflow-y-auto flex-1">
              {/* Specification & Location Details */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 space-y-4">
                  <div>
                    <h3 className="pcpc-eyebrow mb-1">Non-Conformance Description</h3>
                    <div className="p-3.5 bg-sunken rounded-md border border-border text-xs sm:text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                      {activeDefect.description}
                    </div>
                  </div>

                  {/* Location & Discipline Meta */}
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 bg-sunken/40 rounded-md border border-border space-y-1">
                      <span className="pcpc-eyebrow block">Location</span>
                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                        <Icon name="pin" className="size-3.5 text-portal shrink-0" />
                        {activeDefect.locationText || 'Whole Site / General'}
                      </span>
                    </div>

                    <div className="p-3 bg-sunken/40 rounded-md border border-border space-y-1">
                      <span className="pcpc-eyebrow block">Discipline</span>
                      <span className="font-semibold text-foreground">
                        {activeDefect.disciplineName || 'General Works'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Assignment & Identification Sidebar Card */}
                <div className="space-y-3">
                  <div className="p-4 bg-sunken/50 rounded-lg border border-border space-y-3">
                    <h3 className="pcpc-eyebrow">Defect Assignment</h3>

                    <div className="space-y-1 text-xs">
                      <span className="text-2xs text-muted-foreground uppercase block font-bold">
                        Responsible Contractor
                      </span>
                      <span className="font-bold text-foreground block">
                        {activeDefect.assignedOrganisationName || 'Unassigned'}
                      </span>
                      {activeDefect.assignedToUserName && (
                        <span className="text-muted-foreground block text-2xs">
                          Person in charge: {activeDefect.assignedToUserName}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 text-xs border-t border-border/60 pt-2">
                      <span className="text-2xs text-muted-foreground uppercase block font-bold">
                        Target Rectification Date
                      </span>
                      <span className={`num font-bold block ${isDefectOverdue(activeDefect.dueDate, activeDefect.status) ? 'text-danger' : 'text-foreground'}`}>
                        {formatDate(activeDefect.dueDate)}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs border-t border-border/60 pt-2">
                      <span className="text-2xs text-muted-foreground uppercase block font-bold">
                        Identified By
                      </span>
                      <span className="font-medium text-foreground block">
                        {activeDefect.identifiedBy.fullName}
                      </span>
                      <span className="text-2xs text-muted-foreground block">
                        {activeDefect.identifiedBy.role} • {formatDateTime(activeDefect.createdAt)}
                      </span>
                    </div>

                    {activeDefect.closedAt && (
                      <div className="p-2 rounded bg-success/10 border border-success/30 text-2xs text-success space-y-0.5">
                        <span className="font-bold block">Verified Closed</span>
                        <span>{formatDateTime(activeDefect.closedAt)}</span>
                      </div>
                    )}
                  </div>

                  {/* Cross-Link Chips */}
                  <div className="space-y-2">
                    {activeDefect.siteVisitId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onSelectVisit && activeDefect.siteVisitId) {
                            onSelectVisit(activeDefect.siteVisitId);
                          }
                        }}
                        className="w-full text-left p-2.5 rounded-md border border-border bg-sunken/30 hover:border-primary transition-colors text-xs flex items-center justify-between group"
                      >
                        <div>
                          <span className="pcpc-eyebrow block">Originating Site Visit</span>
                          <span className="font-mono font-bold text-portal group-hover:underline">
                            {activeDefect.siteVisitReference || 'View Site Visit'}
                          </span>
                        </div>
                        <Icon name="pin" className="size-4 text-portal" />
                      </button>
                    )}

                    {activeDefect.observationId && (
                      <button
                        type="button"
                        onClick={() => {
                          const obs = observations.find((o) => o.id === activeDefect.observationId);
                          if (onSelectObservation && obs) {
                            onSelectObservation(obs);
                          }
                        }}
                        className="w-full text-left p-2.5 rounded-md border border-border bg-sunken/30 hover:border-primary transition-colors text-xs flex items-center justify-between group"
                      >
                        <div>
                          <span className="pcpc-eyebrow block">Originating Observation</span>
                          <span className="font-mono font-bold text-portal group-hover:underline">
                            {activeDefect.observationReference || 'View Observation'}
                          </span>
                        </div>
                        <Icon name="eye" className="size-4 text-portal" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Linked site instructions */}
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Linked Site Instructions</h3>
                    <p className="text-2xs text-muted-foreground">
                      Linking does not change the status of either record. Each is tracked on its own.
                    </p>
                  </div>
                  {canAssign && (
                    <button
                      type="button"
                      onClick={() => setIsLinkInstructionModalOpen(true)}
                      className="pcpc-btn pcpc-btn-secondary text-xs flex items-center gap-1.5 py-1 px-2.5"
                    >
                      <Icon name="plus" className="size-3.5" />
                      <span>Link Instruction</span>
                    </button>
                  )}
                </div>

                {activeDefect.linkedInstructions && activeDefect.linkedInstructions.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeDefect.linkedInstructions.map((li) => (
                      <div
                        key={li.id}
                        onClick={() => {
                          const ins = instructions.find((i) => i.id === li.id);
                          if (onSelectInstruction && ins) onSelectInstruction(ins);
                        }}
                        className="p-3 rounded-md border border-border bg-sunken/40 hover:border-primary cursor-pointer transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="pcpc-code text-xs font-bold text-portal">
                            {li.reference}
                          </span>
                          <span className="text-2xs text-muted-foreground capitalize font-medium">
                            {li.status.replaceAll('_', ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-foreground font-medium line-clamp-1">
                          {li.title}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 rounded-md border border-dashed border-border text-center text-xs text-muted-foreground">
                    No site instructions currently linked to this defect.
                  </div>
                )}
              </div>

              {/* Photographic Evidence Gallery (Drafting CAD frame) */}
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Photographic Proof & Evidence Gallery</h3>
                    <p className="text-2xs text-muted-foreground">
                      Photos taken on site, with the date and time each was added.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEvidencePhoto(null);
                      setIsAddEvidenceModalOpen(true);
                    }}
                    className="pcpc-btn pcpc-btn-secondary text-xs flex items-center gap-1.5 py-1 px-2.5"
                  >
                    <Icon name="camera" className="size-3.5" />
                    <span>Add Photo</span>
                  </button>
                </div>

                {activeDefect.attachments && activeDefect.attachments.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {activeDefect.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="pcpc-drafting-frame rounded-md overflow-hidden bg-sunken border border-border flex flex-col justify-between"
                      >
                        <div className="aspect-4/3 w-full relative overflow-hidden bg-muted">
                          <AttachmentImage
                            projectId={project.id}
                            attachmentId={att.id}
                            alt={att.caption || 'Defect evidence'}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-2xs font-extrabold uppercase bg-black/75 text-white backdrop-blur-xs">
                            {att.stage || 'evidence'}
                          </span>
                        </div>
                        <div className="p-2.5 text-xs space-y-1 bg-surface">
                          <p className="text-foreground text-2xs leading-snug font-medium line-clamp-2">
                            {att.caption || 'Field defect evidence photograph'}
                          </p>
                          <span className="text-3xs text-muted-foreground num block">
                            {formatDateTime(att.createdAt)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 rounded-md border border-dashed border-border text-center text-xs text-muted-foreground">
                    No photographic evidence attached.
                  </div>
                )}
              </div>

              {/* ============================================================= */}
              {/* LIFECYCLE ACTION PANELS                                       */}
              {/* ============================================================= */}

              {/* Panel 1: Assignment (open or re-assigning) */}
              {canAssign && (activeDefect.status === 'open' || activeDefect.status === 'assigned' || activeDefect.status === 'reopened') && (
                <div className="p-4 rounded-lg border border-primary/40 bg-portal/5 space-y-3">
                  <div className="flex items-center gap-2 text-foreground font-bold text-xs sm:text-sm">
                    <Icon name="users" className="size-4 text-portal" />
                    <span>Assign / Re-Assign Defect to Contractor</span>
                  </div>
                  <form onSubmit={handleAssignSubmit} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="pcpc-eyebrow block mb-1">Contractor Org *</label>
                        <select
                          required
                          value={assignOrgId || activeDefect.assignedProjectOrganisationId || ''}
                          onChange={(e) => setAssignOrgId(e.target.value)}
                          className="w-full h-8 px-2 rounded bg-surface border border-border text-foreground"
                        >
                          <option value="">Select Contractor...</option>
                          {project.organisations
                            .filter((o) => o.projectRole === 'contractor')
                            .map((org) => (
                              <option key={org.id} value={org.id}>
                                {org.organisationName}
                              </option>
                            ))}
                        </select>
                      </div>

                      <div>
                        <label className="pcpc-eyebrow block mb-1">Assignee Person</label>
                        <select
                          value={assignUserId || activeDefect.assignedToUserId || ''}
                          onChange={(e) => setAssignUserId(e.target.value)}
                          className="w-full h-8 px-2 rounded bg-surface border border-border text-foreground"
                        >
                          <option value="">All site staff</option>
                          {members
                            .filter((m) => m.organisationRole === 'contractor')
                            .map((m) => (
                              <option key={m.userId} value={m.userId}>
                                {m.fullName} ({m.role})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div>
                        <label className="pcpc-eyebrow block mb-1">Target Due Date</label>
                        <input
                          type="date"
                          value={assignDueDate || activeDefect.dueDate || ''}
                          onChange={(e) => setAssignDueDate(e.target.value)}
                          className="w-full h-8 px-2 rounded bg-surface border border-border text-foreground num"
                        />
                      </div>
                    </div>

                    <div>
                      <input
                        type="text"
                        value={assignComment}
                        onChange={(e) => setAssignComment(e.target.value)}
                        placeholder="Optional assignment instructions or rectification criteria..."
                        className="w-full h-8 px-2.5 rounded bg-surface border border-border text-xs text-foreground placeholder:text-muted-foreground"
                      />
                    </div>

                    <button
                      type="submit"
                      className="pcpc-btn pcpc-btn-primary text-xs py-1.5 px-3"
                    >
                      Confirm Assignment
                    </button>
                  </form>
                </div>
              )}

              {/* Panel 2: Contractor In-Progress (assigned -> in_progress) */}
              {canRespond && activeDefect.status === 'assigned' && (
                <div className="p-4 rounded-lg border border-warning/40 bg-warning/5 flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="font-bold text-xs text-foreground block">
                      Contractor Action: Begin Rectification
                    </span>
                    <p className="text-2xs text-muted-foreground">
                      Confirm your team has mobilized and is actively addressing the physical non-conformance.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartRectification}
                    className="pcpc-btn pcpc-btn-primary text-xs py-1.5 px-3 shrink-0"
                  >
                    Start Work (In Progress)
                  </button>
                </div>
              )}

              {/* Panel 3: Contractor Submit Rectification (in_progress -> submitted_for_verification) */}
              {canRespond && (activeDefect.status === 'in_progress' || activeDefect.status === 'reopened') && (
                <div className="p-4 rounded-lg border border-portal/40 bg-portal/5 space-y-3">
                  <div className="flex items-center gap-2 text-foreground font-bold text-xs sm:text-sm">
                    <Icon name="check" className="size-4 text-portal" />
                    <span>Submit Proof of Rectification for Verification</span>
                  </div>
                  <form onSubmit={handleSubmitVerification} className="space-y-3">
                    <div>
                      <label className="pcpc-eyebrow block mb-1">Rectification Summary *</label>
                      <textarea
                        required
                        rows={2}
                        value={rectificationComment}
                        onChange={(e) => setRectificationComment(e.target.value)}
                        placeholder="Describe exact physical repairs carried out, materials used, and tests conducted..."
                        className="w-full p-2.5 rounded bg-surface border border-border text-xs text-foreground placeholder:text-muted-foreground"
                      />
                    </div>

                    <PhotoField label="Photo of the completed repair" file={rectificationPhoto} onChange={setRectificationPhoto} />

                    <button
                      type="submit"
                      className="pcpc-btn pcpc-btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
                    >
                      <Icon name="check" className="size-3.5" />
                      <span>Submit for Verification Sign-Off</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Panel 4: Consultant Sign-off (submitted_for_verification -> closed or reject back) */}
              {canVerify && activeDefect.status === 'submitted_for_verification' && (
                <div className="p-4 rounded-lg border border-info/50 bg-info/5 space-y-3">
                  <div className="flex items-center gap-2 text-foreground font-bold text-xs sm:text-sm">
                    <Icon name="clipboard" className="size-4 text-info" />
                    <span>Consultant Verification & Close-out Sign-off</span>
                  </div>
                  <p className="text-2xs text-muted-foreground leading-relaxed">
                    Evidence is not verification. A consultant engineer must physically inspect or verify test data to certify closure.
                  </p>

                  <form onSubmit={handleVerifyClose} className="space-y-3">
                    <div>
                      <label className="pcpc-eyebrow block mb-1">Verification Findings & Verdict Notes *</label>
                      <textarea
                        required
                        rows={2}
                        value={verificationComment}
                        onChange={(e) => setVerificationComment(e.target.value)}
                        placeholder="State your physical inspection observations, compliance confirmation, or rejection remarks..."
                        className="w-full p-2.5 rounded bg-surface border border-border text-xs text-foreground placeholder:text-muted-foreground"
                      />
                    </div>

                    <PhotoField label="Verification sign-off photo (optional)" file={verificationPhoto} onChange={setVerificationPhoto} />

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="submit"
                        className="pcpc-btn bg-success text-success-foreground hover:opacity-90 text-xs py-1.5 px-3 font-bold flex items-center gap-1.5"
                      >
                        <Icon name="check" className="size-3.5" />
                        <span>Accept & Close Defect (Verified)</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRejectProof}
                        disabled={!verificationComment.trim()}
                        className="pcpc-btn bg-danger text-danger-foreground hover:opacity-90 text-xs py-1.5 px-3 font-bold disabled:opacity-50"
                      >
                        Reject Proof (Return to In Progress)
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Panel 5: Re-open if closed (closed -> reopened) */}
              {canVerify && activeDefect.status === 'closed' && (
                <div className="p-3.5 rounded-lg border border-border bg-sunken/40 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-bold text-xs text-foreground block">
                      Defect Successfully Closed & Verified
                    </span>
                    <span className="text-2xs text-muted-foreground">
                      If non-compliance recurs upon further surveillance, the consultant may reopen this item.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleReopen}
                    className="pcpc-btn pcpc-btn-secondary text-xs text-danger hover:border-danger shrink-0"
                  >
                    Reopen Defect
                  </button>
                </div>
              )}

              {/* Audit History Timeline */}
              <div className="space-y-3 pt-2 border-t border-border">
                <h3 className="pcpc-eyebrow">Audit & Transition History</h3>
                <div className="space-y-2">
                  {(activeDefect.history || []).map((entry, idx) => (
                    <div
                      key={entry.id || idx}
                      className="p-3 rounded-md bg-sunken/40 border border-border text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground">
                          {entry.action.toUpperCase()}
                        </span>
                        <span className="text-2xs text-muted-foreground num">
                          {formatDateTime(entry.createdAt)}
                        </span>
                      </div>
                      <div className="text-2xs text-muted-foreground">
                        By {entry.actorName || entry.actorUserId}
                        {entry.previousStatus && entry.newStatus && (
                          <span className="ml-1 font-mono">
                            ({entry.previousStatus} → {entry.newStatus})
                          </span>
                        )}
                      </div>
                      {entry.comment && (
                        <p className="text-xs text-foreground pt-1 italic">
                          &ldquo;{entry.comment}&rdquo;
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-border bg-sunken/30 flex items-center justify-between shrink-0">
              <span className="text-2xs text-muted-foreground font-mono">
                Version {activeDefect.version}
              </span>
              <button
                type="button"
                onClick={() => setSelectedDef(null)}
                className="pcpc-btn pcpc-btn-secondary text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* QUICK LOG DEFECT MODAL                                              */}
      {/* =================================================================== */}
      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={() => setIsCreateModalOpen(false)}
        >
          <div
            className="pcpc-card max-w-xl w-full bg-surface border border-border shadow-2xl rounded-xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-border bg-sunken/40 flex items-center justify-between">
              <div>
                <span className="pcpc-eyebrow">Quality Surveillance</span>
                <h2 className="text-base font-bold text-foreground">Log Site Defect</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-4 sm:p-6 space-y-4">
              <div>
                <label className="pcpc-eyebrow block mb-1">Defect Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Honeycombing on shear wall SW-4 kick-starter"
                  className="w-full h-9 px-3 rounded bg-surface border border-border text-xs sm:text-sm text-foreground placeholder:text-muted-foreground"
                />
              </div>

              <div>
                <label className="pcpc-eyebrow block mb-1">Non-Conformance Specification & Details *</label>
                <textarea
                  required
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Describe observed physical failure, standard compromised, and required rectification..."
                  className="w-full p-2.5 rounded bg-surface border border-border text-xs text-foreground placeholder:text-muted-foreground"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="pcpc-eyebrow block mb-1">Severity Rating *</label>
                  <select
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(e.target.value as DefectSeverity)}
                    className="w-full h-9 px-2.5 rounded bg-surface border border-border text-xs text-foreground"
                  >
                    <option value="critical">Critical (Stop Work / Structural / Safety)</option>
                    <option value="high">High (Major non-conformance)</option>
                    <option value="medium">Medium (Standard punch list defect)</option>
                    <option value="low">Low (Minor aesthetic / cosmetic)</option>
                  </select>
                </div>

                <div>
                  <label className="pcpc-eyebrow block mb-1">Discipline</label>
                  <select
                    value={newDisciplineId}
                    onChange={(e) => setNewDisciplineId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded bg-surface border border-border text-xs text-foreground"
                  >
                    <option value="">Not specified</option>
                    {disciplines.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} - {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="pcpc-eyebrow block mb-1">Physical Location</label>
                  <input
                    type="text"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="e.g. Level 4 Suspended Slab, Zone 2"
                    className="w-full h-9 px-3 rounded bg-surface border border-border text-xs text-foreground"
                  />
                </div>

                <div>
                  <label className="pcpc-eyebrow block mb-1">Target Due Date</label>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className="w-full h-9 px-3 rounded bg-surface border border-border text-xs text-foreground num"
                  />
                </div>
              </div>

              {/* Direct assignment option */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="pcpc-eyebrow block mb-1">Assign to Contractor (Optional)</label>
                  <select
                    value={newAssignedOrgId}
                    onChange={(e) => setNewAssignedOrgId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded bg-surface border border-border text-xs text-foreground"
                  >
                    <option value="">Leave Unassigned (Open)</option>
                    {project.organisations
                      .filter((o) => o.projectRole === 'contractor')
                      .map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.organisationName}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="pcpc-eyebrow block mb-1">Visibility Level</label>
                  <select
                    value={newVisibility}
                    onChange={(e) => setNewVisibility(e.target.value as Visibility)}
                    className="w-full h-9 px-2.5 rounded bg-surface border border-border text-xs text-foreground"
                  >
                    <option value="contractor">Contractor & PLENG (Standard)</option>
                    <option value="internal">PLENG Internal Confidential</option>
                    <option value="client">Client & PLENG (not the contractor)</option>
                    <option value="all_parties">All parties (PLENG, contractor and client)</option>
                  </select>
                </div>
              </div>

              <PhotoField label="Photographic proof (optional)" file={newPhoto} onChange={setNewPhoto} />

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="pcpc-btn pcpc-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="pcpc-btn pcpc-btn-primary text-xs"
                >
                  Create Defect Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* LINK INSTRUCTION MODAL                                              */}
      {/* =================================================================== */}
      {isLinkInstructionModalOpen && activeDefect && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setIsLinkInstructionModalOpen(false)}
        >
          <div
            className="pcpc-card max-w-md w-full bg-surface border border-border shadow-2xl rounded-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-border bg-sunken/40 flex items-center justify-between">
              <div>
                <span className="pcpc-eyebrow">Defect Correlation</span>
                <h3 className="text-sm font-bold text-foreground">Link Site Instruction</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsLinkInstructionModalOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-4" />
              </button>
            </div>

            <form onSubmit={handleLinkInstructionSubmit} className="p-4 space-y-4">
              <p className="text-xs text-muted-foreground">
                Select a contractual instruction to link with defect{' '}
                <strong className="text-foreground">{activeDefect.reference}</strong>.
              </p>

              <div>
                <label className="pcpc-eyebrow block mb-1">Select Instruction *</label>
                <select
                  required
                  value={selectedInstructionToLink}
                  onChange={(e) => setSelectedInstructionToLink(e.target.value)}
                  className="w-full h-9 px-2.5 rounded bg-surface border border-border text-xs text-foreground"
                >
                  <option value="">Choose an instruction...</option>
                  {instructions.map((ins) => (
                    <option key={ins.id} value={ins.id}>
                      {ins.reference} — {ins.title.slice(0, 45)}...
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsLinkInstructionModalOpen(false)}
                  className="pcpc-btn pcpc-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedInstructionToLink}
                  className="pcpc-btn pcpc-btn-primary text-xs disabled:opacity-50"
                >
                  Link Instruction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ADD STANDALONE EVIDENCE MODAL                                       */}
      {/* =================================================================== */}
      {isAddEvidenceModalOpen && activeDefect && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setIsAddEvidenceModalOpen(false)}
        >
          <div
            className="pcpc-card max-w-md w-full bg-surface border border-border shadow-2xl rounded-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-border bg-sunken/40 flex items-center justify-between">
              <div>
                <span className="pcpc-eyebrow">Survey Evidence</span>
                <h3 className="text-sm font-bold text-foreground">Attach Photo Proof</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddEvidenceModalOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-4" />
              </button>
            </div>

            <form onSubmit={handleAddEvidenceSubmit} className="p-4 space-y-3">
              <PhotoField label="Photo" required file={evidencePhoto} onChange={setEvidencePhoto} />

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsAddEvidenceModalOpen(false)}
                  className="pcpc-btn pcpc-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="pcpc-btn pcpc-btn-primary text-xs"
                >
                  Upload & Attach
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
