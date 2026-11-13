import { useState, useEffect } from 'react';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { Column, ResponsiveList } from '@/components/ui/ResponsiveList';
import {
  formatDate,
  formatDateTime,
  INSTRUCTION_STATUS_LABEL,
  INSTRUCTION_STATUS_TONE,
  RESPONSE_KIND_LABEL,
  isInstructionOverdue,
  roleLabel,
} from '@/lib/format';
import { EditInstructionDialog, type InstructionEdit } from '@/components/inspection/EditInstructionDialog';
import { InstructionEvidence } from '@/components/inspection/InstructionEvidence';
import { INSTRUCTION_TYPE_INFO, INSTRUCTION_TYPES, instructionTypeLabel } from '@/lib/instruction-types';
import { canDo } from '@/lib/portal';
import { useToast } from '@/lib/toast';
import type { Persona } from '@/lib/persona';
import type { Discipline, Observation, SiteInstruction, SiteVisit } from '@/types/view';
import type { InstructionStatus, InstructionType, ProjectDetail, ResponseKind, Visibility } from '@/types/api';

/**
 * The same instructions, seen from two places:
 *   authoring  Site inspection > Instructions. Where they are WRITTEN: issued, edited, followed up. Everyone else only views them.
 *   progress   Progress > Instructions. Where they are ACTED ON: the contractor acknowledges, works and submits; the clerk of works
 *              verifies on site; the project manager verifies and closes. The people who wrote them only view them.
 */
export type InstructionsMode = 'authoring' | 'progress';

interface InstructionsViewProps {
  /** Where the screen is shown. Defaults to authoring. */
  mode?: InstructionsMode;
  project: ProjectDetail;
  instructions: SiteInstruction[];
  siteVisits: SiteVisit[];
  observations: Observation[];
  disciplines: Discipline[];
  activePersona: Persona;
  selectedInstruction?: SiteInstruction | null;
  onClearSelectedInstruction?: () => void;
  onSelectInstruction?: (ins: SiteInstruction) => void;
  onSelectVisit?: (siteVisitId: string) => void;
  onSelectObservation?: (obs: Observation) => void;
  initialObservationToInstruct?: Observation | null;
  onClearInitialObservationToInstruct?: () => void;
  onCreateInstruction: (data: {
    /** Optional: the server takes it from the first line of the instruction. */
    title?: string;
    body: string;
    instructionType: InstructionType;
    affectsBoq: boolean;
    /** The earlier instruction this one follows up. */
    followsInstructionId?: string;
    /** Required: the clerk of works verifies before it. */
    dueDate: string;
    disciplineId?: string;
    siteVisitId?: string;
    observationId?: string;
    assignedProjectOrganisationId?: string;
    visibility?: Visibility;
    issueImmediately?: boolean;
  }) => void | Promise<void>;
  /** Edits an instruction the contractor has not acknowledged yet. */
  onAmendInstruction: (id: string, edit: InstructionEdit) => Promise<void>;
  onTransitionInstruction: (
    instructionId: string,
    toStatus: InstructionStatus,
    comment?: string
  ) => void | Promise<void>;
  onAddResponse: (instructionId: string, kind: ResponseKind, body: string) => void | Promise<void>;
}

export function InstructionsView({
  mode = 'authoring',
  project,
  instructions,
  siteVisits,
  observations,
  disciplines,
  activePersona,
  selectedInstruction: externalSelectedInstruction,
  onClearSelectedInstruction,
  onSelectInstruction: externalSelectInstruction,
  initialObservationToInstruct,
  onClearInitialObservationToInstruct,
  onCreateInstruction,
  onAmendInstruction,
  onTransitionInstruction,
  onAddResponse,
}: InstructionsViewProps) {
  const toast = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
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
  const [internalSelectedIns, setInternalSelectedIns] = useState<SiteInstruction | null>(null);
  const selectedIns =
    externalSelectedInstruction !== undefined ? externalSelectedInstruction : internalSelectedIns;
  const setSelectedIns = (ins: SiteInstruction | null) => {
    if (externalSelectInstruction && ins) externalSelectInstruction(ins);
    if (onClearSelectedInstruction && !ins) onClearSelectedInstruction();
    setInternalSelectedIns(ins);
  };

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Form state for creating instruction
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newFollowsId, setNewFollowsId] = useState('');
  const [editing, setEditing] = useState(false);
  const [newType, setNewType] = useState<InstructionType | ''>('');
  const [newAffectsBoq, setNewAffectsBoq] = useState(false);
  const [newDueDate, setNewDueDate] = useState('');
  const [newDisciplineId, setNewDisciplineId] = useState<string>('');
  const [newSiteVisitId, setNewSiteVisitId] = useState<string>('');
  const [newObservationId, setNewObservationId] = useState<string>('');
  const [newIssueImmediately, setNewIssueImmediately] = useState<boolean>(true);
  const [newAssignedOrgId, setNewAssignedOrgId] = useState<string>('');
  const contractorOrganisations = project.organisations.filter((o) => o.projectRole === 'contractor');

  // Opening the form from an observation fills it in once. State is adjusted while rendering
  // (not in an effect), so the empty form never flashes first.
  const [prefilledFrom, setPrefilledFrom] = useState<string | null>(null);
  if (initialObservationToInstruct && initialObservationToInstruct.id !== prefilledFrom) {
    const o = initialObservationToInstruct;
    setPrefilledFrom(o.id);
    setNewTitle(`Rectify condition: ${o.description.slice(0, 50)}`);
    setNewBody(
      `Following site observation ${o.reference} (${o.locationText || 'Site'}):\n\nContractor is instructed to rectify the condition observed and submit photographic verification upon completion.`
    );
    setNewObservationId(o.id);
    if (o.siteVisitId) setNewSiteVisitId(o.siteVisitId);
    const found = disciplines.find((d) => d.id === o.disciplineId || d.key === o.disciplineKey);
    if (found) setNewDisciplineId(found.id);
    setIsCreateModalOpen(true);
  }
  useEffect(() => {
    if (initialObservationToInstruct) onClearInitialObservationToInstruct?.();
  }, [initialObservationToInstruct, onClearInitialObservationToInstruct]);

  // Form state for transition / comments
  const [transitionComment, setTransitionComment] = useState('');

  // Form state for threaded response
  const [replyKind, setReplyKind] = useState<ResponseKind>('response');
  const [replyBody, setReplyBody] = useState('');

  // Permissions based on active role
  const authoring = mode === 'authoring';
  // What a person may do depends on where they are: writing happens in Site inspection, acting happens in Progress.
  const canCreate = authoring && canDo(activePersona.session, 'instruction:create', project.id);
  const canIssue = authoring && canDo(activePersona.session, 'instruction:issue', project.id);
  const canAcknowledge = !authoring && canDo(activePersona.session, 'instruction:acknowledge', project.id);
  const mayRespond = canDo(activePersona.session, 'instruction:respond', project.id);
  const canRespond = !authoring && mayRespond;
  // Questions and answers go both ways: the contractor asks in Progress, and the people who write instructions answer where they write.
  const canReply = mayRespond && (!authoring || activePersona.portal === 'internal');
  // Verification has two steps: the clerk of works verifies on site, then the project manager verifies and closes.
  const canVerifySite = !authoring && canDo(activePersona.session, 'instruction:verify_site', project.id);
  const hasVerify = canDo(activePersona.session, 'instruction:verify', project.id);
  const canVerify = !authoring && hasVerify;
  const canAmend = authoring && canDo(activePersona.session, 'instruction:amend', project.id);
  const userPortal = activePersona.portal;

  // Filter instructions
  const visibleInstructions = instructions.filter((ins) => {
    // A draft is still being written. Nothing is acted on until it is issued, so it never appears where instructions are worked through.
    if (!authoring && ins.status === 'draft') return false;
    if (statusFilter === 'action_needed') {
      if (!['issued', 'acknowledged', 'in_progress', 'reopened'].includes(ins.status)) return false;
    } else if (statusFilter === 'verification') {
      if (!['submitted_for_verification', 'site_verified'].includes(ins.status)) return false;
    } else if (statusFilter !== 'all' && ins.status !== statusFilter) {
      return false;
    }


    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchRef = ins.reference.toLowerCase().includes(q);
      const matchTitle = ins.title.toLowerCase().includes(q);
      const matchBody = ins.body.toLowerCase().includes(q);
      if (!matchRef && !matchTitle && !matchBody) return false;
    }
    return true;
  });

  // KPI Calculations
  const totalCount = visibleInstructions.length;
  const actionNeededCount = visibleInstructions.filter((i) =>
    ['issued', 'acknowledged', 'in_progress', 'reopened'].includes(i.status)
  ).length;
  const underVerificationCount = visibleInstructions.filter((i) => ['submitted_for_verification', 'site_verified'].includes(i.status)).length;
  const completedCount = visibleInstructions.filter((i) => i.status === 'completed').length;
  const overdueCount = visibleInstructions.filter((i) => isInstructionOverdue(i.dueDate, i.status)).length;

  const followsReference = selectedIns?.followsInstructionId ? (instructions.find((i) => i.id === selectedIns.followsInstructionId)?.reference ?? null) : null;
  const followUps = selectedIns ? instructions.filter((i) => i.followsInstructionId === selectedIns.id) : [];
  // Only the person who wrote it, or the project manager, edits an instruction.
  const mayEditSelected = selectedIns ? selectedIns.createdBy.userId === activePersona.session.user.userId || hasVerify : false;

  const handleOpenCreateModal = (preselectedObsId?: string, preselectedVisitId?: string, followsId?: string) => {
    setNewTitle('');
    setNewBody('');
    setNewFollowsId(followsId ?? '');
    setNewType('');
    setNewAffectsBoq(false);
    // Default due date to 5 days from today
    const d = new Date();
    d.setDate(d.getDate() + 5);
    setNewDueDate(d.toISOString().slice(0, 10));
    setNewDisciplineId('');
    setNewSiteVisitId(preselectedVisitId || '');
    setNewObservationId(preselectedObsId || '');
    setNewIssueImmediately(true);
    setNewAssignedOrgId(contractorOrganisations.length === 1 ? contractorOrganisations[0]!.id : '');
    setIsCreateModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBody.trim() || !newType || !newDueDate) return;
    const ok = await attempt(() =>
      onCreateInstruction({
        ...(newTitle.trim() ? { title: newTitle.trim() } : {}),
        body: newBody.trim(),
        instructionType: newType,
        affectsBoq: newAffectsBoq,
        ...(newFollowsId ? { followsInstructionId: newFollowsId } : {}),
        dueDate: newDueDate,
        disciplineId: newDisciplineId || undefined,
        siteVisitId: newSiteVisitId || undefined,
        observationId: newObservationId || undefined,
        assignedProjectOrganisationId: newAssignedOrgId || undefined,
        issueImmediately: newIssueImmediately,
      })
    );
    if (ok) setIsCreateModalOpen(false);
  };

  const handleExecuteTransition = async (toStatus: InstructionStatus, comment?: string) => {
    if (!selectedIns) return;
    const ok = await attempt(() => onTransitionInstruction(selectedIns.id, toStatus, comment || transitionComment));
    if (ok) setTransitionComment('');
  };

  const handlePostResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIns || !replyBody.trim()) return;
    const ok = await attempt(() => onAddResponse(selectedIns.id, replyKind, replyBody.trim()));
    if (ok) setReplyBody('');
  };

  const columns: Column<SiteInstruction>[] = [
    {
      header: 'Reference',
      cell: (i) => <span className="pcpc-code font-bold">{i.reference}</span>,
    },
    {
      header: 'Title & Directive',
      cell: (i) => {
        const overdue = isInstructionOverdue(i.dueDate, i.status);
        return (
          <div className="max-w-md">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-xs text-foreground line-clamp-1">{i.title}</span>
              {overdue && (
                <span className="text-2xs font-extrabold text-danger uppercase tracking-wider bg-danger-soft px-1.5 py-0.2 rounded">
                  OVERDUE
                </span>
              )}
            </div>
            <p className="line-clamp-1 text-2xs text-muted-foreground mt-0.5">{i.body}</p>
            <div className="flex items-center gap-2 mt-1 text-2xs text-muted-foreground">
              {i.disciplineName && <span>{i.disciplineName}</span>}
              {i.siteVisitReference && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="pcpc-code text-2xs bg-secondary">{i.siteVisitReference}</span>
                </>
              )}
              {i.observationReference && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="pcpc-code text-2xs bg-secondary">{i.observationReference}</span>
                </>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: 'Status',
      cell: (i) => (
        <Badge tone={INSTRUCTION_STATUS_TONE[i.status]}>
          {INSTRUCTION_STATUS_LABEL[i.status]}
        </Badge>
      ),
    },
    {
      header: 'Due Date',
      numeric: true,
      cell: (i) => {
        const overdue = isInstructionOverdue(i.dueDate, i.status);
        return (
          <span className={`text-xs num ${overdue ? 'text-danger font-bold' : 'text-foreground'}`}>
            {i.dueDate ? formatDate(i.dueDate) : 'No due date'}
          </span>
        );
      },
    },
    {
      header: 'Issued By',
      cell: (i) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">{i.issuedBy?.fullName || i.createdBy.fullName}</p>
          <p className="text-2xs text-muted-foreground">{i.issuedAt ? formatDate(i.issuedAt) : 'Draft'}</p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Title & Issue Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {authoring ? 'Site Instructions (INS)' : 'Instructions to act on'}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            {authoring
              ? 'Formal directives written by the consultants and the project manager. Before the contractor acknowledges one it can be edited; after that, a follow-up is issued. Everyone else views them here.'
              : 'Work through the instructions: the contractor acknowledges, works and submits; the clerk of works verifies on site; the project manager verifies and closes.'}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => handleOpenCreateModal()}
            className="pcpc-btn pcpc-btn-primary shrink-0 self-start sm:self-auto"
          >
            <Icon name="clipboard" className="size-4" />
            Issue Site Instruction
          </button>
        )}
      </div>

      {/* KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Total Registered</div>
          <div className="pcpc-kpi-value text-foreground">{totalCount}</div>
          <div className="text-2xs text-muted-foreground mt-1">Contractual directives</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Action Required</div>
          <div className="pcpc-kpi-value text-warning">{actionNeededCount}</div>
          <div className="text-2xs text-muted-foreground mt-1">Issued or in-progress</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Under Verification</div>
          <div className="pcpc-kpi-value text-info">{underVerificationCount}</div>
          <div className="text-2xs text-muted-foreground mt-1">Proof submitted by contractor</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Overdue Non-Compliance</div>
          <div className={`pcpc-kpi-value ${overdueCount > 0 ? 'text-danger' : 'text-success'}`}>
            {overdueCount}
          </div>
          <div className="text-2xs text-muted-foreground mt-1">
            {overdueCount > 0 ? 'Exceeded due date' : 'All within deadline'}
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="pcpc-card p-3 sm:p-4 bg-card flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Status segmented filters */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          {[
            { id: 'all', label: 'All Instructions' },
            { id: 'action_needed', label: `Action Needed (${actionNeededCount})` },
            { id: 'verification', label: `Verification (${underVerificationCount})` },
            { id: 'completed', label: `Completed (${completedCount})` },
            { id: 'draft', label: 'Drafts' },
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

        {/* Search */}
        <div className="flex items-center gap-2">
          <div className="relative min-w-[170px] sm:w-56">
            <input
              type="text"
              placeholder="Search instructions..."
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

      {/* Instructions Register List */}
      {visibleInstructions.length === 0 ? (
        <EmptyState
          title="No site instructions found"
          action={
            canCreate ? (
              <button
                type="button"
                onClick={() => handleOpenCreateModal()}
                className="pcpc-btn pcpc-btn-primary"
              >
                <Icon name="clipboard" className="size-4" />
                Issue First Instruction
              </button>
            ) : undefined
          }
        >
          {searchQuery || statusFilter !== 'all'
            ? 'No instructions match your search or filter criteria.'
            : 'No instructions have been recorded on this project yet.'}
        </EmptyState>
      ) : (
        <ResponsiveList
          rows={visibleInstructions}
          columns={columns}
          rowKey={(i) => i.id}
          label="Site Instructions Register"
          onSelect={(i) => setSelectedIns(i)}
          renderCard={(i) => {
            const overdue = isInstructionOverdue(i.dueDate, i.status);
            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="pcpc-code font-bold">{i.reference}</span>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={INSTRUCTION_STATUS_TONE[i.status]}>
                      {INSTRUCTION_STATUS_LABEL[i.status]}
                    </Badge>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <p className="font-bold text-foreground text-sm line-clamp-1">{i.title}</p>
                  {overdue && (
                    <span className="text-2xs font-bold text-danger bg-danger-soft px-1.5 py-0.2 rounded shrink-0">
                      OVERDUE
                    </span>
                  )}
                </div>

                <p className="text-xs text-muted-foreground line-clamp-2">{i.body}</p>

                <div className="flex items-center justify-between text-2xs text-muted-foreground pt-1.5 border-t border-border/60">
                  <span className="num">
                    Due: {i.dueDate ? formatDate(i.dueDate) : 'No due date'}
                  </span>
                  <span className="font-medium text-foreground">
                    {i.responses?.length ? `${i.responses.length} responses` : ''}
                  </span>
                </div>
              </div>
            );
          }}
        />
      )}

      {/* ------------------------------------------------------------------ */}
      {/* INSTRUCTION DETAIL & LIFECYCLE MODAL                                */}
      {/* ------------------------------------------------------------------ */}
      {selectedIns && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="pcpc-card w-full max-w-2xl max-h-[92vh] flex flex-col bg-card shadow-lg overflow-hidden border border-border">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-border bg-sunken/40">
              <div className="flex items-center gap-2">
                <span className="pcpc-code font-bold">{selectedIns.reference}</span>
                <Badge tone={INSTRUCTION_STATUS_TONE[selectedIns.status]}>
                  {INSTRUCTION_STATUS_LABEL[selectedIns.status]}
                </Badge>
                {selectedIns.instructionType && <Badge>{instructionTypeLabel(selectedIns.instructionType)}</Badge>}
                {selectedIns.affectsBoq && <Badge tone="warning">Affects BOQ</Badge>}
                {selectedIns.amendmentCount ? <Badge tone="warning">{`Edited \u00d7${selectedIns.amendmentCount}`}</Badge> : null}
              </div>
              <button
                type="button"
                onClick={() => setSelectedIns(null)}
                className="flex size-8 items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
              {/* Directive Statement */}
              <div>
                <div className="pcpc-eyebrow">Contractual Directive</div>
                <h3 className="text-base sm:text-lg font-bold text-foreground mt-1">
                  {selectedIns.title}
                </h3>
                <div className="p-3.5 bg-secondary/40 rounded-md border border-border text-xs sm:text-sm text-foreground mt-2 leading-relaxed">
                  {selectedIns.body}
                </div>
              </div>

              {/* Originating References & Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-secondary/50 rounded-md border border-border text-xs">
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Assigned Contractor
                  </span>
                  <span className="font-semibold text-foreground">
                    {selectedIns.assignedOrganisation?.name || 'Apex Construction'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Compliance Due Date
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-semibold num ${
                        isInstructionOverdue(selectedIns.dueDate, selectedIns.status)
                          ? 'text-danger font-bold'
                          : 'text-foreground'
                      }`}
                    >
                      {selectedIns.dueDate ? formatDate(selectedIns.dueDate) : 'Immediate'}
                    </span>
                    {isInstructionOverdue(selectedIns.dueDate, selectedIns.status) && (
                      <span className="text-2xs text-danger uppercase font-extrabold bg-danger-soft px-1.5 py-0.2 rounded">
                        Past Deadline
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Issued By (Consultant)
                  </span>
                  <span className="font-semibold text-foreground">
                    {selectedIns.issuedBy?.fullName || selectedIns.createdBy.fullName}
                  </span>
                  <span className="text-2xs text-muted-foreground block">
                    {selectedIns.issuedAt ? formatDateTime(selectedIns.issuedAt) : 'Draft'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Inspection Origin Link
                  </span>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5">
                    {selectedIns.siteVisitReference && (
                      <span className="pcpc-code text-primary font-bold">
                        {selectedIns.siteVisitReference}
                      </span>
                    )}
                    {selectedIns.observationReference && (
                      <span className="pcpc-code text-primary font-bold">
                        {selectedIns.observationReference}
                      </span>
                    )}
                    {!selectedIns.siteVisitReference && !selectedIns.observationReference && (
                      <span className="text-muted-foreground italic">Direct Consultant Instruction</span>
                    )}
                  </div>
                </div>
              </div>

              {/* -------------------------------------------------------- */}
              {/* AUDITED WORKFLOW STATE MACHINE ACTIONS                   */}
              {/* -------------------------------------------------------- */}
              <div className="p-4 rounded-md border border-border bg-sunken/40 space-y-3">
                <div className="pcpc-eyebrow flex items-center justify-between">
                  <span>Lifecycle State Actions</span>
                  <span className="text-foreground font-mono">Current: {selectedIns.status.toUpperCase()}</span>
                </div>

                {/* DRAFT -> ISSUED (Consultant) */}
                {selectedIns.status === 'draft' && canIssue && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleExecuteTransition('issued', 'Formally issued to contractor')}
                      className="pcpc-btn pcpc-btn-primary text-xs"
                    >
                      <Icon name="check" className="size-4" />
                      Issue Instruction to Contractor
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExecuteTransition('withdrawn', 'Draft cancelled')}
                      className="pcpc-btn pcpc-btn-secondary text-xs text-danger"
                    >
                      Withdraw Draft
                    </button>
                  </div>
                )}

                {/* ISSUED -> ACKNOWLEDGED (Contractor) */}
                {selectedIns.status === 'issued' && canAcknowledge && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleExecuteTransition(
                          'acknowledged',
                          'Contractor acknowledges receipt & compliance timeline'
                        )
                      }
                      className="pcpc-btn pcpc-btn-primary text-xs"
                    >
                      <Icon name="check" className="size-4" />
                      Acknowledge Instruction Receipt
                    </button>
                  </div>
                )}

                {/* ACKNOWLEDGED -> IN PROGRESS (Contractor) */}
                {selectedIns.status === 'acknowledged' && canRespond && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleExecuteTransition('in_progress', 'Site remediation crew commenced work')
                      }
                      className="pcpc-btn pcpc-btn-primary text-xs"
                    >
                      Mark Remediation In-Progress
                    </button>
                  </div>
                )}

                {/* IN PROGRESS -> SUBMITTED FOR VERIFICATION (Contractor) */}
                {selectedIns.status === 'in_progress' && canRespond && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={transitionComment}
                      onChange={(e) => setTransitionComment(e.target.value)}
                      placeholder="Summary of completed rectification proof (e.g. spacer ties verified)..."
                      className="pcpc-input text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!transitionComment) {
                          toast.error('Please enter a summary of the rectification completed.');
                          return;
                        }
                        handleExecuteTransition('submitted_for_verification', transitionComment);
                      }}
                      className="pcpc-btn pcpc-btn-primary text-xs"
                    >
                      <Icon name="camera" className="size-4" />
                      Submit Rectification for Verification
                    </button>
                  </div>
                )}

                {/* EDIT (until the contractor acknowledges it) or FOLLOW UP (after) */}
                {canAmend && selectedIns.status === 'issued' && mayEditSelected && (
                  <button type="button" onClick={() => setEditing(true)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
                    Edit instruction
                  </button>
                )}
                {canAmend && ['acknowledged', 'in_progress', 'submitted_for_verification', 'site_verified', 'reopened', 'paused'].includes(selectedIns.status) && (
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        handleOpenCreateModal(undefined, undefined, selectedIns.id);
                        if (selectedIns.instructionType) setNewType(selectedIns.instructionType);
                        setNewAffectsBoq(Boolean(selectedIns.affectsBoq));
                      }}
                      className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs"
                    >
                      Issue a follow-up instruction
                    </button>
                    <p className="text-2xs text-muted-foreground">The contractor has acknowledged this, so it can no longer be edited. A follow-up leaves it as it is.</p>
                  </div>
                )}

                {/* STEP 1 OF VERIFICATION: the clerk of works checks the work on site, with evidence */}
                {selectedIns.status === 'submitted_for_verification' && canVerifySite && (
                  <div className="space-y-2.5 p-3 bg-info-soft/30 rounded border border-info/30">
                    <div className="flex items-center gap-2 text-info font-bold text-xs">
                      <Icon name="alert" className="size-4" />
                      Verify on site
                    </div>
                    <p className="text-2xs text-muted-foreground">
                      Check the finished work on site. Attach your own photograph of it under Evidence first, then say what you checked. The
                      project manager then verifies and closes it.
                    </p>
                    <input
                      type="text"
                      value={transitionComment}
                      onChange={(e) => setTransitionComment(e.target.value)}
                      placeholder="What you checked on site..."
                      className="pcpc-input text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button type="button" onClick={() => handleExecuteTransition('site_verified', transitionComment)} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs">
                        <Icon name="check" className="size-4" />
                        Verify on site
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (transitionComment.trim().length < 5) {
                            toast.error('Say what is wrong and what must be corrected.');
                            return;
                          }
                          handleExecuteTransition('in_progress', transitionComment);
                        }}
                        className="pcpc-btn pcpc-btn-danger min-h-11 text-xs"
                      >
                        Send back to the contractor
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 2: the project manager verifies and closes (or closes directly, saying why, if the clerk of works has not) */}
                {(selectedIns.status === 'site_verified' || (selectedIns.status === 'submitted_for_verification' && !canVerifySite)) && canVerify && (
                  <div className="space-y-2.5 p-3 bg-info-soft/30 rounded border border-info/30">
                    <div className="flex items-center gap-2 text-info font-bold text-xs">
                      <Icon name="alert" className="size-4" />
                      {selectedIns.status === 'site_verified' ? 'Verified on site: verify and close' : 'Waiting for the clerk of works'}
                    </div>
                    <p className="text-2xs text-muted-foreground">
                      {selectedIns.status === 'site_verified'
                        ? 'The clerk of works has verified this on site. Verify it yourself to close it, or send it back.'
                        : 'The clerk of works has not verified this on site yet. If the project has one, you can still close it, but you must say why. With no clerk of works, close it directly.'}
                    </p>
                    <input
                      type="text"
                      value={transitionComment}
                      onChange={(e) => setTransitionComment(e.target.value)}
                      placeholder={selectedIns.status === 'site_verified' ? 'Notes (optional), or why it goes back...' : 'Why you are closing it without the clerk of works...'}
                      className="pcpc-input text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button type="button" onClick={() => handleExecuteTransition('completed', transitionComment)} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs">
                        <Icon name="check" className="size-4" />
                        Verify and close
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (transitionComment.trim().length < 5) {
                            toast.error('Say why it goes back and what remains to be fixed.');
                            return;
                          }
                          handleExecuteTransition('in_progress', transitionComment);
                        }}
                        className="pcpc-btn pcpc-btn-danger min-h-11 text-xs"
                      >
                        Send back to the contractor
                      </button>
                    </div>
                  </div>
                )}

                {/* COMPLETED -> REOPENED (Consultant) */}
                {selectedIns.status === 'completed' && canVerify && (
                  <div className="space-y-2 text-xs">
                    <span className="text-success font-semibold flex items-center gap-1.5">
                      <Icon name="check" className="size-4" /> Verified & Closed
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Reason for reopening (required)"
                        className="pcpc-input min-w-0 flex-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={!reopenReason.trim()}
                        onClick={async () => {
                          await handleExecuteTransition('reopened', reopenReason.trim());
                          setReopenReason('');
                        }}
                        className="pcpc-btn pcpc-btn-secondary text-xs text-danger disabled:opacity-50"
                      >
                        Reopen Instruction
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {(followsReference || followUps.length > 0) && (
                <div className="space-y-1 rounded border border-border bg-sunken/30 p-3 text-xs">
                  {followsReference && <p>{`Follows up ${followsReference}.`}</p>}
                  {followUps.length > 0 && <p>{`Follow-ups: ${followUps.map((i) => i.reference).join(', ')}.`}</p>}
                </div>
              )}

              {selectedIns.status !== 'draft' && (
                <InstructionEvidence
                  projectId={project.id}
                  instructionId={selectedIns.id}
                  canAttach={(canRespond || canVerifySite || canVerify) && !['withdrawn', 'completed'].includes(selectedIns.status)}
                />
              )}

              {selectedIns.history && selectedIns.history.length > 0 && (
                <div>
                  <div className="pcpc-eyebrow mb-2">History</div>
                  <ol className="space-y-2">
                    {selectedIns.history.map((entry) => (
                      <li key={entry.id} className="space-y-1 rounded-md border border-border bg-sunken/40 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-foreground">
                            {entry.newStatus ? INSTRUCTION_STATUS_LABEL[entry.newStatus as InstructionStatus] ?? entry.newStatus : entry.action}
                          </span>
                          <span className="num text-2xs text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
                        </div>
                        <div className="text-2xs text-muted-foreground">By {entry.actorName || 'Unknown user'}</div>
                        {entry.comment && <p className="pt-1 text-xs italic text-foreground">&ldquo;{entry.comment}&rdquo;</p>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* -------------------------------------------------------- */}
              {/* THREADED RESPONSES & CLARIFICATIONS                       */}
              {/* -------------------------------------------------------- */}
              <div>
                <div className="pcpc-eyebrow mb-2">
                  Conversation & Clarifications ({selectedIns.responses?.length || 0})
                </div>

                <div className="space-y-2 mb-3">
                  {selectedIns.responses && selectedIns.responses.length > 0 ? (
                    selectedIns.responses.map((resp) => (
                      <div
                        key={resp.id}
                        className={`p-3 rounded-md border text-xs space-y-1 ${
                          resp.kind === 'clarification_request'
                            ? 'bg-warning-soft/30 border-warning/40'
                            : resp.kind === 'clarification_reply'
                            ? 'bg-info-soft/30 border-info/40'
                            : 'bg-card border-border'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 font-bold text-foreground">
                            <span>{resp.author.fullName}</span>
                            <span className="text-2xs font-normal text-muted-foreground">
                              ({roleLabel(resp.author.role)})
                            </span>
                          </div>
                          <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {RESPONSE_KIND_LABEL[resp.kind]} · {formatDate(resp.createdAt)}
                          </span>
                        </div>
                        <p className="text-foreground whitespace-pre-wrap">{resp.body}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground italic py-1">
                      No responses or clarification queries recorded yet.
                    </p>
                  )}
                </div>

                {/* Add Response / Clarification Form */}
                {canReply && selectedIns.status !== 'completed' && selectedIns.status !== 'withdrawn' && selectedIns.status !== 'draft' && (
                  <form onSubmit={handlePostResponse} className="p-3 bg-sunken/40 rounded-md border border-border space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-2xs font-bold uppercase text-muted-foreground">
                        Post Thread Update / Query
                      </span>
                      <select
                        value={replyKind}
                        onChange={(e) => setReplyKind(e.target.value as ResponseKind)}
                        className="pcpc-input text-2xs w-auto py-0.5 px-2 h-7"
                      >
                        <option value="response">Progress Update</option>
                        <option value="clarification_request">Clarification Request</option>
                        {userPortal === 'internal' && (
                          <option value="clarification_reply">Consultant Clarification</option>
                        )}
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Type progress update, photo notes, or engineering query..."
                      className="pcpc-input text-xs py-1.5 h-auto"
                      required
                    />
                    <div className="flex justify-end">
                      <button type="submit" className="pcpc-btn pcpc-btn-primary text-xs">
                        Post Response
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-border bg-sunken/30 flex items-center justify-between">
              <span className="text-2xs text-muted-foreground font-mono">
                Version {selectedIns.version}
              </span>
              <button
                type="button"
                onClick={() => setSelectedIns(null)}
                className="pcpc-btn pcpc-btn-secondary text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* ISSUE SITE INSTRUCTION MODAL                                       */}
      {/* ------------------------------------------------------------------ */}
      {editing && selectedIns && (
        <EditInstructionDialog
          instruction={selectedIns}
          onClose={() => setEditing(false)}
          onConfirm={async (edit) => {
            const ok = await attempt(() => onAmendInstruction(selectedIns.id, edit));
            // Throwing keeps the dialog open with what was typed.
            if (!ok) throw new Error('The edit was not saved');
          }}
        />
      )}

      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="pcpc-card w-full max-w-xl max-h-[92vh] flex flex-col bg-card shadow-lg overflow-hidden border border-border">
            <div className="flex items-center justify-between p-4 border-b border-border bg-sunken/40">
              <div className="flex items-center gap-2">
                <Icon name="clipboard" className="size-5 text-primary" />
                <h3 className="font-bold text-foreground">Issue Site Instruction</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="flex size-8 items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
              >
                <Icon name="close" className="size-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-4">
              <div>
                <label htmlFor="new-instruction-type" className="pcpc-eyebrow block mb-1">What is it for? *</label>
                <select
                  id="new-instruction-type"
                  value={newType}
                  onChange={(e) => {
                    const type = e.target.value as InstructionType | '';
                    setNewType(type);
                    // The type suggests whether it affects the BOQ. That can still be changed.
                    if (type) setNewAffectsBoq(INSTRUCTION_TYPE_INFO[type].affectsBoq);
                  }}
                  className="pcpc-input text-xs"
                  required
                >
                  <option value="">Choose a type</option>
                  {INSTRUCTION_TYPES.map((type) => <option key={type} value={type}>{INSTRUCTION_TYPE_INFO[type].label}</option>)}
                </select>
                <p className="text-2xs text-muted-foreground mt-1 italic">Fixed once the instruction is issued.</p>
              </div>

              {newFollowsId && (
                <p className="rounded border border-info/30 bg-info-soft/30 p-2 text-2xs text-muted-foreground">
                  {`This is a follow-up to ${instructions.find((i) => i.id === newFollowsId)?.reference ?? 'an earlier instruction'}. The contractor has already acknowledged that one, so it stays as it is.`}
                </p>
              )}

              <div>
                <label className="pcpc-eyebrow block mb-1">Detailed Technical Directive *</label>
                <textarea
                  rows={4}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Specify exact contractual instructions, drawings, required rectification standards, and conditions to be met..."
                  className="pcpc-input text-xs py-2 h-auto"
                  required
                />
                <p className="text-2xs text-muted-foreground mt-1 italic">
                  Once issued to the contractor, this text can no longer be edited.
                </p>
              </div>

              <div>
                <label htmlFor="new-instruction-title" className="pcpc-eyebrow block mb-1">Title (optional)</label>
                <input
                  id="new-instruction-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Left empty, it is taken from the first line above"
                  className="pcpc-input text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-instruction-due" className="pcpc-eyebrow block mb-1">Deadline *</label>
                  <input
                    id="new-instruction-due"
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className="pcpc-input text-xs"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="pcpc-eyebrow block mb-1">Engineering Discipline</label>
                <select
                  value={newDisciplineId}
                  onChange={(e) => setNewDisciplineId(e.target.value)}
                  className="pcpc-input text-xs"
                >
                  <option value="">Not specified</option>
                  {disciplines.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="pcpc-eyebrow block mb-1">Assigned Contractor</label>
                <select
                  value={newAssignedOrgId}
                  onChange={(e) => setNewAssignedOrgId(e.target.value)}
                  className="pcpc-input text-xs"
                >
                  <option value="">Not assigned yet</option>
                  {contractorOrganisations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.organisationName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Link to Site Visit & Observation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="pcpc-eyebrow block mb-1">Link to Site Visit</label>
                  <select
                    value={newSiteVisitId}
                    onChange={(e) => setNewSiteVisitId(e.target.value)}
                    className="pcpc-input text-xs"
                  >
                    <option value="">None (Independent Instruction)</option>
                    {siteVisits.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.reference} — {v.purpose.slice(0, 30)}...
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="pcpc-eyebrow block mb-1">Link to Observation</label>
                  <select
                    value={newObservationId}
                    onChange={(e) => setNewObservationId(e.target.value)}
                    className="pcpc-input text-xs"
                  >
                    <option value="">None (General Directive)</option>
                    {observations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.reference} — {o.description.slice(0, 30)}...
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={newAffectsBoq}
                    onChange={(e) => setNewAffectsBoq(e.target.checked)}
                    className="rounded border-input text-primary focus:ring-primary size-4"
                  />
                  <span className="font-semibold text-foreground">Affects the BOQ / has a financial impact</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={newIssueImmediately}
                    onChange={(e) => setNewIssueImmediately(e.target.checked)}
                    className="rounded border-input text-primary focus:ring-primary size-4"
                  />
                  <span className="font-semibold text-foreground">
                    Issue immediately to contractor (skip draft status)
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="pcpc-btn pcpc-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="pcpc-btn pcpc-btn-primary text-xs">
                  {newIssueImmediately ? 'Issue Instruction' : 'Save as Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
