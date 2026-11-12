import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { Column, ResponsiveList } from '@/components/ui/ResponsiveList';
import {
  formatDate,
  formatDateTime,
  VISIT_STATUS_LABEL,
  VISIT_STATUS_TONE,
  VISIT_TYPE_LABEL,
  roleLabel,
} from '@/lib/format';
import { canDo } from '@/lib/portal';
import { emergencyReasonError, mayDecideVisit, mayRequestVisit, MIN_EMERGENCY_REASON } from '@/lib/visit-rules';
import { useToast } from '@/lib/toast';
import type { Persona } from '@/lib/persona';
import type { Discipline, Observation, SiteVisit } from '@/types/view';
import type { ProjectDetail, ProjectMember, SiteVisitType } from '@/types/api';

interface SiteVisitsViewProps {
  project: ProjectDetail;
  siteVisits: SiteVisit[];
  observations: Observation[];
  members: ProjectMember[];
  disciplines: Discipline[];
  activePersona: Persona;
  onRequestVisit: (data: {
    visitType: SiteVisitType;
    purpose: string;
    locationText?: string;
    constructionStage?: string;
    scheduledAt?: string;
    emergencyReason?: string;
  }) => void | Promise<void>;
  /** Attendees are chosen by the office when the visit is approved. */
  onDecideVisit: (
    visitId: string,
    decision: 'approve' | 'reject',
    reason?: string,
    scheduledAt?: string,
    attendeeUserIds?: string[]
  ) => void | Promise<void>;
  onCompleteVisit: (visitId: string, attendedUserIds: string[]) => void | Promise<void>;
  onCancelVisit: (visitId: string, reason?: string) => void | Promise<void>;
  onOpenObservationModal: (siteVisitId?: string) => void;
  /** Opens a visit's page of the Site Instruction Manual. */
  onOpenSim?: (visit: SiteVisit) => void;
  onSelectObservation?: (obs: Observation) => void;
}

export function SiteVisitsView({
  project,
  siteVisits,
  observations,
  members,
  activePersona,
  onRequestVisit,
  onDecideVisit,
  onCompleteVisit,
  onCancelVisit,
  onOpenObservationModal,
  onOpenSim,
  onSelectObservation,
}: SiteVisitsViewProps) {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVisit, setSelectedVisit] = useState<SiteVisit | null>(null);
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false);

  // Form state for new visit request
  const [visitType, setVisitType] = useState<SiteVisitType>('routine');
  const [purpose, setPurpose] = useState('');
  const [locationText, setLocationText] = useState('');
  const [constructionStage, setConstructionStage] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  // Mandatory for an emergency visit (the server refuses one without it).
  const [emergencyReason, setEmergencyReason] = useState('');
  const [reasonTouched, setReasonTouched] = useState(false);
  // Chosen when the visit is approved. null = nobody changed the default (the requester).
  const [approvalAttendeeIds, setApprovalAttendeeIds] = useState<string[] | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Form state for decision
  const [decisionReason, setDecisionReason] = useState('');
  const [approvedDate, setApprovedDate] = useState('');

  // Attendance checklist state
  const [attendedIds, setAttendedIds] = useState<string[]>([]);

  // Each time a different visit is opened, start its decision form from scratch.
  const [formVisitId, setFormVisitId] = useState<string | undefined>(undefined);
  if (selectedVisit?.id !== formVisitId) {
    setFormVisitId(selectedVisit?.id);
    setApprovalAttendeeIds(null);
    setIsCancelling(false);
    setCancelReason('');
    setDecisionReason('');
    setApprovedDate('');
  }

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

  // Permissions
  const canRequest = mayRequestVisit(activePersona.session, project.id);
  const canRecord = canDo(activePersona.session, 'site_visit:record', project.id);

  // Filtering
  const filteredVisits = siteVisits.filter((v) => {
    if (statusFilter !== 'all' && v.status !== statusFilter) return false;
    if (typeFilter !== 'all' && v.visitType !== typeFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchRef = v.reference.toLowerCase().includes(q);
      const matchPurpose = v.purpose.toLowerCase().includes(q);
      const matchLoc = v.locationText?.toLowerCase().includes(q);
      const matchStage = v.constructionStage?.toLowerCase().includes(q);
      if (!matchRef && !matchPurpose && !matchLoc && !matchStage) return false;
    }
    return true;
  });

  // KPI stats
  const totalVisits = siteVisits.length;
  const requestedCount = siteVisits.filter((v) => v.status === 'requested').length;
  const approvedCount = siteVisits.filter((v) => v.status === 'approved').length;
  const completedCount = siteVisits.filter((v) => v.status === 'completed').length;

  const handleOpenRequestModal = () => {
    setVisitType('routine');
    setPurpose('');
    setLocationText('');
    setConstructionStage('');
    setScheduledAt('');
    setEmergencyReason('');
    setReasonTouched(false);
    setIsRequestModalOpen(true);
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purpose.trim()) return;
    if (emergencyReasonError(visitType, emergencyReason)) {
      setReasonTouched(true);
      return;
    }
    const ok = await attempt(() =>
      onRequestVisit({
        visitType,
        purpose: purpose.trim(),
        locationText: locationText.trim() || undefined,
        constructionStage: constructionStage.trim() || undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        emergencyReason: visitType === 'emergency' ? emergencyReason.trim() : undefined,
      })
    );
    if (ok) setIsRequestModalOpen(false);
  };

  const handleStartAttendance = (visit: SiteVisit) => {
    setAttendedIds(
      visit.attendees.filter((a) => a.attendance === 'attended').map((a) => a.userId)
    );
    setIsAttendanceModalOpen(true);
  };

  const handleFinishAttendance = async () => {
    if (!selectedVisit) return;
    const ok = await attempt(() => onCompleteVisit(selectedVisit.id, attendedIds));
    if (ok) {
      setIsAttendanceModalOpen(false);
      setSelectedVisit(null);
    }
  };

  const columns: Column<SiteVisit>[] = [
    {
      header: 'Reference',
      cell: (v) => <span className="pcpc-code font-bold">{v.reference}</span>,
    },
    {
      header: 'Type',
      cell: (v) => (
        <span className="font-medium text-foreground text-xs">
          {VISIT_TYPE_LABEL[v.visitType] || v.visitType}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (v) => (
        <Badge tone={VISIT_STATUS_TONE[v.status]}>
          {VISIT_STATUS_LABEL[v.status]}
        </Badge>
      ),
    },
    {
      header: 'Location / Stage',
      cell: (v) => (
        <div className="max-w-xs truncate text-xs">
          <p className="truncate font-medium text-foreground">{v.locationText || 'Site-wide'}</p>
          {v.constructionStage && (
            <p className="truncate text-2xs text-muted-foreground">{v.constructionStage}</p>
          )}
        </div>
      ),
    },
    {
      header: 'Purpose',
      cell: (v) => (
        <p className="max-w-sm truncate text-xs text-muted-foreground" title={v.purpose}>
          {v.purpose}
        </p>
      ),
    },
    {
      header: 'Scheduled',
      numeric: true,
      cell: (v) => (
        <span className="text-xs text-muted-foreground num">
          {v.scheduledAt ? formatDateTime(v.scheduledAt) : 'Unscheduled'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Title & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Site Visits & Inspections
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            Official engineering site visits, stage inspection approvals, and on-site attendance logs.
          </p>
        </div>
        {canRequest && (
          <button
            type="button"
            onClick={handleOpenRequestModal}
            className="pcpc-btn pcpc-btn-primary shrink-0 self-start sm:self-auto"
          >
            <Icon name="plus" className="size-4" />
            Request Site Visit
          </button>
        )}
      </div>

      {/* KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Total Registered</div>
          <div className="pcpc-kpi-value text-foreground">{totalVisits}</div>
          <div className="text-2xs text-muted-foreground mt-1">Recorded for project</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Pending Decision</div>
          <div className="pcpc-kpi-value text-warning">{requestedCount}</div>
          <div className="text-2xs text-muted-foreground mt-1">Awaiting MCE review</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Approved / Upcoming</div>
          <div className="pcpc-kpi-value text-info">{approvedCount}</div>
          <div className="text-2xs text-muted-foreground mt-1">Scheduled for site</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Completed Inspections</div>
          <div className="pcpc-kpi-value text-success">{completedCount}</div>
          <div className="text-2xs text-muted-foreground mt-1">With recorded attendance</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="pcpc-card p-3 sm:p-4 bg-card flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          {[
            { id: 'all', label: 'All Visits' },
            { id: 'requested', label: `Requested (${requestedCount})` },
            { id: 'approved', label: `Approved (${approvedCount})` },
            { id: 'completed', label: `Completed (${completedCount})` },
            { id: 'cancelled', label: 'Cancelled' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                statusFilter === tab.id
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="pcpc-input text-xs w-auto py-1 px-2.5 h-9"
          >
            <option value="all">All Visit Types</option>
            <option value="routine">Routine Inspection</option>
            <option value="stage_inspection">Stage Inspection</option>
            <option value="cow_requested">CoW Requested</option>
            <option value="contractor_requested">Contractor Requested</option>
            <option value="emergency">Emergency Inspection</option>
          </select>
          <div className="relative min-w-[180px] sm:w-60">
            <input
              type="text"
              placeholder="Search reference, location..."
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

      {/* Visits List */}
      {filteredVisits.length === 0 ? (
        <EmptyState
          title="No site visits found"
          action={
            canRequest ? (
              <button
                type="button"
                onClick={handleOpenRequestModal}
                className="pcpc-btn pcpc-btn-primary"
              >
                <Icon name="plus" className="size-4" />
                Schedule First Site Visit
              </button>
            ) : undefined
          }
        >
          {searchQuery || statusFilter !== 'all' || typeFilter !== 'all'
            ? 'Try adjusting your search criteria or filter status.'
            : 'No site visits have been recorded for this project yet.'}
        </EmptyState>
      ) : (
        <ResponsiveList
          rows={filteredVisits}
          columns={columns}
          rowKey={(v) => v.id}
          label="Site Visits Register"
          onSelect={(v) => setSelectedVisit(v)}
          renderCard={(v) => (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="pcpc-code font-bold">{v.reference}</span>
                <Badge tone={VISIT_STATUS_TONE[v.status]}>
                  {VISIT_STATUS_LABEL[v.status]}
                </Badge>
              </div>
              <p className="font-semibold text-foreground text-sm leading-snug">
                {v.purpose}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
                <span>{VISIT_TYPE_LABEL[v.visitType]}</span>
                {v.locationText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{v.locationText}</span>
                  </>
                )}
                {v.scheduledAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="num font-semibold text-foreground">
                      {formatDate(v.scheduledAt)}
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
        />
      )}

      {/* Detail Modal */}
      {selectedVisit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="pcpc-card w-full max-w-2xl max-h-[90vh] flex flex-col bg-card shadow-lg overflow-hidden border border-border">
            <div className="flex items-center justify-between p-4 border-b border-border bg-sunken/40">
              <div className="flex items-center gap-2">
                <span className="pcpc-code font-bold">{selectedVisit.reference}</span>
                <Badge tone={VISIT_STATUS_TONE[selectedVisit.status]}>
                  {VISIT_STATUS_LABEL[selectedVisit.status]}
                </Badge>
                <span className="text-2xs text-muted-foreground hidden sm:inline">
                  {VISIT_TYPE_LABEL[selectedVisit.visitType]}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVisit(null)}
                className="flex size-8 items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
              <div>
                <div className="pcpc-eyebrow">Inspection Purpose</div>
                <h3 className="text-base sm:text-lg font-bold text-foreground mt-1">
                  {selectedVisit.purpose}
                </h3>
                {selectedVisit.visitType === 'emergency' && selectedVisit.emergencyReason && (
                  <div className="mt-3 rounded-md border border-danger/30 bg-danger-soft p-3">
                    <div className="pcpc-eyebrow text-danger">Emergency: why it cannot wait</div>
                    <p className="mt-1 text-xs text-foreground">{selectedVisit.emergencyReason}</p>
                  </div>
                )}
                {selectedVisit.constructionStage && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Construction Stage:{' '}
                    <span className="font-semibold text-foreground">
                      {selectedVisit.constructionStage}
                    </span>
                  </p>
                )}
                {selectedVisit.locationText && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Location:{' '}
                    <span className="font-semibold text-foreground">
                      {selectedVisit.locationText}
                    </span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-secondary/50 rounded-md border border-border text-xs">
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Requested By
                  </span>
                  <span className="font-medium text-foreground">
                    {selectedVisit.requestedBy.fullName}
                  </span>
                  <span className="text-2xs text-muted-foreground block">
                    {selectedVisit.requestedBy.role} · {formatDateTime(selectedVisit.createdAt)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Scheduled Date & Time
                  </span>
                  <span className="font-medium text-foreground num">
                    {selectedVisit.scheduledAt
                      ? formatDateTime(selectedVisit.scheduledAt)
                      : 'Not scheduled yet'}
                  </span>
                </div>
                {selectedVisit.decidedBy && (
                  <div>
                    <span className="text-muted-foreground block text-2xs uppercase font-bold">
                      Decided By (MCE)
                    </span>
                    <span className="font-medium text-foreground">
                      {selectedVisit.decidedBy.fullName}
                    </span>
                    <span className="text-2xs text-muted-foreground block">
                      {formatDateTime(selectedVisit.decidedAt)}
                    </span>
                  </div>
                )}
                {selectedVisit.decisionReason && (
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground block text-2xs uppercase font-bold">
                      Decision Note
                    </span>
                    <span className="text-foreground italic">
                      &ldquo;{selectedVisit.decisionReason}&rdquo;
                    </span>
                  </div>
                )}
                {selectedVisit.completedAt && (
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground block text-2xs uppercase font-bold">
                      Completed On Site
                    </span>
                    <span className="font-medium text-success num">
                      {formatDateTime(selectedVisit.completedAt)}
                    </span>
                  </div>
                )}
              </div>

              {/* Attendance Checklist */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="pcpc-eyebrow">
                    Participants & Attendance ({selectedVisit.attendees.length})
                  </div>
                  {selectedVisit.status === 'approved' && canRecord && (
                    <button
                      type="button"
                      onClick={() => handleStartAttendance(selectedVisit)}
                      className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
                    >
                      <Icon name="user-check" className="size-4" />
                      Record On-Site Attendance
                    </button>
                  )}
                </div>

                {selectedVisit.attendees.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">
                    No individual attendees invited.
                  </p>
                ) : (
                  <div className="border border-border rounded-md divide-y divide-border overflow-hidden">
                    {selectedVisit.attendees.map((att) => (
                      <div
                        key={att.userId}
                        className="flex items-center justify-between px-3 py-2 text-xs bg-card"
                      >
                        <div>
                          <p className="font-medium text-foreground">{att.fullName}</p>
                          <p className="text-2xs text-muted-foreground">
                            {roleLabel(att.role)} · {att.organisationName}
                          </p>
                        </div>
                        <Badge
                          tone={
                            att.attendance === 'attended'
                              ? 'success'
                              : att.attendance === 'absent'
                              ? 'danger'
                              : 'neutral'
                          }
                        >
                          {att.attendance.toUpperCase()}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Linked Observations */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="pcpc-eyebrow">
                    Site Observations Linked ({observations.filter((o) => o.siteVisitId === selectedVisit.id).length})
                  </div>
                  {canRecord && selectedVisit.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenObservationModal(selectedVisit.id);
                        setSelectedVisit(null);
                      }}
                      className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
                    >
                      <Icon name="plus" className="size-4" />
                      Log Observation on Visit
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {observations
                    .filter((o) => o.siteVisitId === selectedVisit.id)
                    .map((obs) => (
                      <div
                        key={obs.id}
                        onClick={() => {
                          if (onSelectObservation) {
                            setSelectedVisit(null);
                            onSelectObservation(obs);
                          }
                        }}
                        className="p-3 border border-border rounded-md bg-sunken/30 hover:bg-accent/40 cursor-pointer transition-colors text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="pcpc-code font-bold">{obs.reference}</span>
                          <span className="text-2xs font-semibold text-muted-foreground">
                            {obs.disciplineName}
                          </span>
                        </div>
                        <p className="text-foreground font-medium line-clamp-2">
                          {obs.description}
                        </p>
                        <p className="text-2xs text-muted-foreground">
                          {obs.locationText} · Recorded by {obs.recordedBy.fullName}
                        </p>
                      </div>
                    ))}
                  {observations.filter((o) => o.siteVisitId === selectedVisit.id).length === 0 && (
                    <p className="text-xs text-muted-foreground italic py-1">
                      No observations recorded for this visit yet.
                    </p>
                  )}
                </div>
              </div>

              {/* MCE Decision Actions */}
              {onOpenSim && (selectedVisit.status === 'approved' || selectedVisit.status === 'completed') && (
                <div className="mt-3">
                  <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => onOpenSim(selectedVisit)}>
                    <Icon name="clipboard" className="size-4" />
                    Open the SIM page
                  </button>
                </div>
              )}
              {selectedVisit.status === 'requested' && mayDecideVisit(activePersona.session, project.id, selectedVisit.visitType) && (
                <div className="p-4 bg-warning-soft/40 border border-warning/30 rounded-md space-y-3">
                  <div className="flex items-center gap-2 text-warning font-bold text-xs uppercase tracking-wider">
                    <Icon name="alert" className="size-4" />
                    Decision required
                  </div>
                  <p className="text-xs text-foreground">
                    Open this visit so the people you choose can write on its SIM page, or decline it
                    with a reason.
                  </p>
                  <div className="space-y-2">
                    <input
                      type="datetime-local"
                      value={approvedDate}
                      onChange={(e) => setApprovedDate(e.target.value)}
                      placeholder="Confirm date & time"
                      className="pcpc-input text-xs"
                    />
                    <input
                      type="text"
                      value={decisionReason}
                      onChange={(e) => setDecisionReason(e.target.value)}
                      placeholder="Decision notes or inspection directives (optional)..."
                      className="pcpc-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="pcpc-eyebrow mb-1 block">Who may write on this visit&apos;s SIM page?</label>
                    <p className="mb-1 text-2xs text-muted-foreground">Only these people, and the project manager, can add to the page while it is open.</p>
                    <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-border p-2">
                      {members.filter((m) => m.status === 'active').map((member) => {
                        const chosen = approvalAttendeeIds ?? [selectedVisit.requestedBy.userId];
                        return (
                          <label key={member.userId} className="flex min-h-11 cursor-pointer items-center gap-2 rounded p-1.5 text-xs hover:bg-accent">
                            <input
                              type="checkbox"
                              checked={chosen.includes(member.userId)}
                              onChange={(e) =>
                                setApprovalAttendeeIds(
                                  e.target.checked ? [...chosen, member.userId] : chosen.filter((id) => id !== member.userId)
                                )
                              }
                              className="size-5 rounded border-input text-primary focus:ring-primary"
                            />
                            <span className="font-medium text-foreground">{member.fullName}</span>
                            <span className="ml-auto text-2xs text-muted-foreground">{roleLabel(member.role)}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await attempt(() =>
                          onDecideVisit(
                            selectedVisit.id,
                            'approve',
                            decisionReason.trim() || undefined,
                            approvedDate ? new Date(approvedDate).toISOString() : selectedVisit.scheduledAt,
                            approvalAttendeeIds ?? [selectedVisit.requestedBy.userId]
                          )
                        );
                        if (ok) setSelectedVisit(null);
                      }}
                      className="pcpc-btn pcpc-btn-primary text-xs"
                    >
                      <Icon name="check" className="size-4" />
                      Open the visit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!decisionReason.trim()) {
                          toast.error('Please say why the visit is declined.');
                          return;
                        }
                        const ok = await attempt(() => onDecideVisit(selectedVisit.id, 'reject', decisionReason.trim()));
                        if (ok) setSelectedVisit(null);
                      }}
                      className="pcpc-btn pcpc-btn-danger text-xs"
                    >
                      Decline visit
                    </button>
                  </div>
                </div>
              )}

              {/* Complete Visit Action */}
              {selectedVisit.status === 'approved' && canRecord && (
                <div className="p-4 bg-info-soft/30 border border-info/30 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-xs text-foreground">
                      Site Visit is Approved & Ready for Inspection
                    </p>
                    <p className="text-2xs text-muted-foreground">
                      Once walkthrough is completed, verify physical attendance and lock notes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStartAttendance(selectedVisit)}
                    className="pcpc-btn pcpc-btn-primary text-xs shrink-0"
                  >
                    <Icon name="check" className="size-4" />
                    Complete Inspection
                  </button>
                </div>
              )}
            </div>

            <div className="p-3 border-t border-border bg-sunken/30 flex items-center justify-between">
              {selectedVisit.status === 'requested' && canRequest && (
                isCancelling ? (
                  <div className="flex w-full flex-wrap items-center gap-2 pr-3">
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Reason for cancelling (optional)"
                      className="pcpc-input min-w-0 flex-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await attempt(() => onCancelVisit(selectedVisit.id, cancelReason.trim() || undefined));
                        if (ok) setSelectedVisit(null);
                      }}
                      className="pcpc-btn pcpc-btn-danger text-xs"
                    >
                      Confirm cancel
                    </button>
                    <button type="button" onClick={() => setIsCancelling(false)} className="pcpc-btn pcpc-btn-secondary text-xs">
                      Keep it
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsCancelling(true)}
                    className="min-h-11 text-xs font-semibold text-danger hover:underline"
                  >
                    Cancel Visit Request
                  </button>
                )
              )}
              <div className="ml-auto">
                <button
                  type="button"
                  onClick={() => setSelectedVisit(null)}
                  className="pcpc-btn pcpc-btn-secondary text-xs"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Modal */}
      {isAttendanceModalOpen && selectedVisit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="pcpc-card w-full max-w-lg bg-card shadow-lg border border-border p-5 space-y-4">
            <div>
              <div className="pcpc-eyebrow">Record who was physically on site</div>
              <h3 className="text-base font-bold text-foreground mt-0.5">
                Record Physical Attendance ({selectedVisit.reference})
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Project membership is NOT attendance. Select every team member physically present
                on site for this inspection.
              </p>
            </div>

            <div className="space-y-2 border border-border rounded-md p-3 max-h-60 overflow-y-auto">
              {selectedVisit.attendees.map((att) => {
                const isAttended = attendedIds.includes(att.userId);
                return (
                  <label
                    key={att.userId}
                    className="flex items-center justify-between p-2 rounded hover:bg-accent cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isAttended}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setAttendedIds([...attendedIds, att.userId]);
                          } else {
                            setAttendedIds(attendedIds.filter((id) => id !== att.userId));
                          }
                        }}
                        className="rounded border-input text-primary focus:ring-primary size-4"
                      />
                      <div>
                        <p className="font-semibold text-foreground">{att.fullName}</p>
                        <p className="text-2xs text-muted-foreground">
                          {roleLabel(att.role)} · {att.organisationName}
                        </p>
                      </div>
                    </div>
                    <Badge tone={isAttended ? 'success' : 'danger'}>
                      {isAttended ? 'ATTENDED' : 'ABSENT'}
                    </Badge>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setIsAttendanceModalOpen(false)}
                className="pcpc-btn pcpc-btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleFinishAttendance}
                className="pcpc-btn pcpc-btn-primary text-xs"
              >
                Confirm Attendance & Close Inspection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Visit Modal */}
      {isRequestModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="pcpc-card w-full max-w-xl max-h-[90vh] flex flex-col bg-card shadow-lg overflow-hidden border border-border">
            <div className="flex items-center justify-between p-4 border-b border-border bg-sunken/40">
              <div className="flex items-center gap-2">
                <Icon name="pin" className="size-5 text-primary" />
                <h3 className="font-bold text-foreground">Request Site Visit</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsRequestModalOpen(false)}
                className="flex size-8 items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRequest} className="p-4 sm:p-6 overflow-y-auto space-y-4">
              <div>
                <label className="pcpc-eyebrow block mb-1">Visit Type</label>
                <select
                  value={visitType}
                  onChange={(e) => setVisitType(e.target.value as SiteVisitType)}
                  className="pcpc-input text-xs"
                  required
                >
                  <option value="routine">Routine Inspection</option>
                  <option value="stage_inspection">Stage Inspection (Pour / Shutter / Reinforcement)</option>
                  <option value="cow_requested">Clerk of Works Requested</option>
                  <option value="contractor_requested">Contractor Requested</option>
                  <option value="emergency">Emergency Inspection</option>
                  <option value="follow_up">Follow-up Verification</option>
                  <option value="final_inspection">Final Practical Completion</option>
                </select>
              </div>

              {visitType === 'emergency' && (
                <div>
                  <label htmlFor="emergency-reason" className="pcpc-eyebrow block mb-1">Why can this not wait? *</label>
                  <textarea
                    id="emergency-reason"
                    rows={2}
                    value={emergencyReason}
                    onChange={(e) => setEmergencyReason(e.target.value)}
                    onBlur={() => setReasonTouched(true)}
                    placeholder="Describe the danger or damage that needs attention now..."
                    className="pcpc-input text-xs py-2 h-auto"
                    aria-invalid={reasonTouched && emergencyReasonError(visitType, emergencyReason) ? true : undefined}
                    aria-describedby="emergency-reason-help"
                    required
                    minLength={MIN_EMERGENCY_REASON}
                  />
                  <p id="emergency-reason-help" className="mt-1 text-2xs text-muted-foreground">
                    The project manager approves emergency visits. A reason is required.
                  </p>
                  {reasonTouched && emergencyReasonError(visitType, emergencyReason) && (
                    <p role="alert" className="mt-1 text-2xs text-danger">{emergencyReasonError(visitType, emergencyReason)}</p>
                  )}
                </div>
              )}

              <div>
                <label className="pcpc-eyebrow block mb-1">Inspection Purpose *</label>
                <textarea
                  rows={3}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Detail the exact works, tests, or defects to be inspected on site..."
                  className="pcpc-input text-xs py-2 h-auto"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="pcpc-eyebrow block mb-1">Construction Stage</label>
                  <input
                    type="text"
                    value={constructionStage}
                    onChange={(e) => setConstructionStage(e.target.value)}
                    placeholder="e.g. 4th Floor Slab Pour"
                    className="pcpc-input text-xs"
                  />
                </div>
                <div>
                  <label className="pcpc-eyebrow block mb-1">Location on Site</label>
                  <input
                    type="text"
                    value={locationText}
                    onChange={(e) => setLocationText(e.target.value)}
                    placeholder="e.g. Block A, Grid B3-B5"
                    className="pcpc-input text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="pcpc-eyebrow block mb-1">Proposed Date & Time</label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="pcpc-input text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsRequestModalOpen(false)}
                  className="pcpc-btn pcpc-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="pcpc-btn pcpc-btn-primary text-xs">
                  Submit Visit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
