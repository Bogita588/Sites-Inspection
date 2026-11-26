import { useState, useEffect } from 'react';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { WithdrawInstruction } from '@/components/inspection/WithdrawInstruction';
import { EntryShell } from '@/components/inspection/EntryShell';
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
import { NewInstructionDialog, type InstructionFormData } from '@/components/inspection/NewInstructionDialog';
import { Disclosure } from '@/components/ui/Disclosure';
import { ContractorAnswer } from '@/components/inspection/ContractorAnswer';
import { RecordForContractorDialog } from '@/components/inspection/RecordForContractorDialog';
import { recordedText } from '@/lib/instruction-records';
import { EmailContractorDialog, InstructionEmailPanel } from '@/components/inspection/InstructionEmailPanel';
import { InstructionEmailLinks } from '@/components/inspection/InstructionEmailLinks';
import { announceIssued, clearIssued, useJustIssued } from '@/lib/instruction-emails';
import { InstructionEvidence } from '@/components/inspection/InstructionEvidence';
import { InstructionReplies } from '@/components/inspection/InstructionReplies';
import { historyTitle, nextStep } from '@/lib/instruction-story';
import { numberingFor } from '@/lib/instruction-groups';
import { instructionTypeLabel } from '@/lib/instruction-types';
import { canDo } from '@/lib/portal';
import { useToast } from '@/lib/toast';
import type { Persona } from '@/lib/persona';
import type { Discipline, Observation, SiteInstruction, SiteVisit, Suggestion } from '@/types/view';
import type { InstructionStatus, ProjectDetail, ResponseKind } from '@/types/api';

/**
 * The same instructions, seen from two places:
 *   authoring  Site inspection > Instructions. Where they are WRITTEN: issued, edited, followed up. Everyone else only views them.
 *   progress   Progress > Instructions. Where they are ACTED ON: the contractor replies and reports the work; the clerk of works
 *              verifies on site; the project manager verifies and closes. The people who wrote them only view them.
 *   inspection An inspection's page of the Site Instruction Book: writing AND acting together, each by the person's own permission, so
 *              the contractor, the clerk of works, the consultants and the project manager all work on an instruction where it was written.
 */
const REPLY_KIND_LABEL: Record<ResponseKind, string> = { response: 'Progress update', clarification_request: 'Clarification request', clarification_reply: 'Clarification', decline: 'Decline' };

export type InstructionsMode = 'authoring' | 'progress' | 'inspection';

interface InstructionsViewProps {
  /** Where the screen is shown. Defaults to authoring. */
  mode?: InstructionsMode;
  /** Shows only the open instruction (and its dialogs), without the list: the inspection page has its own list. */
  detailOnly?: boolean;
  /** With detailOnly: the instruction is shown in place inside another page (a row of Follow-up), with no frame and no Close button of its own. */
  inline?: boolean;
  /** Starts on the instructions waiting for this person (a link from the Site Instruction Book's reminder). */
  startOnWaiting?: boolean;
  project: ProjectDetail;
  instructions: SiteInstruction[];
  siteVisits: SiteVisit[];
  observations: Observation[];
  disciplines: Discipline[];
  /** The author's own discipline, which a new instruction starts with. */
  defaultDisciplineId?: string;
  activePersona: Persona;
  selectedInstruction?: SiteInstruction | null;
  onClearSelectedInstruction?: () => void;
  onSelectInstruction?: (ins: SiteInstruction) => void;
  onSelectVisit?: (siteVisitId: string) => void;
  onSelectObservation?: (obs: Observation) => void;
  initialObservationToInstruct?: Observation | null;
  /** An accepted client suggestion to write an instruction from (opened from the Suggestions screen). */
  initialSuggestionToInstruct?: Suggestion | null;
  onClearInitialSuggestionToInstruct?: () => void;
  onClearInitialObservationToInstruct?: () => void;
  onCreateInstruction: (data: InstructionFormData) => void | Promise<void>;
  /** Corrects an issued instruction (or edits a draft). */
  onAmendInstruction: (id: string, edit: InstructionEdit) => Promise<void>;
  onTransitionInstruction: (
    instructionId: string,
    toStatus: InstructionStatus,
    comment?: string
  ) => void | Promise<void>;
  onAddResponse: (instructionId: string, kind: ResponseKind, body: string) => void | Promise<void>;
}

/** Where the work can be checked on site: issued (the normal route), acknowledged (old), reopened, and the old in-progress and submitted states. */
const CHECKABLE: readonly string[] = ['issued', 'acknowledged', 'reopened', 'in_progress', 'submitted_for_verification'];

export function InstructionsView({
  mode = 'authoring',
  detailOnly = false,
  inline = false,
  startOnWaiting = false,
  project,
  instructions,
  siteVisits,
  observations,
  disciplines,
  defaultDisciplineId,
  activePersona,
  selectedInstruction: externalSelectedInstruction,
  onClearSelectedInstruction,
  onSelectInstruction: externalSelectInstruction,
  initialObservationToInstruct,
  onClearInitialObservationToInstruct,
  initialSuggestionToInstruct,
  onClearInitialSuggestionToInstruct,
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
  // The clerk of works' check, for the project manager's decision: the latest time it was verified on site, with what they checked.
  const siteCheck = selectedIns?.history ? [...selectedIns.history].reverse().find((entry) => entry.newStatus === 'site_verified') : undefined;
  const setSelectedIns = (ins: SiteInstruction | null) => {
    if (externalSelectInstruction && ins) externalSelectInstruction(ins);
    if (onClearSelectedInstruction && !ins) onClearSelectedInstruction();
    setInternalSelectedIns(ins);
  };

  const [statusFilter, setStatusFilter] = useState<string>(startOnWaiting ? 'waiting_you' : 'all');
  const [searchQuery, setSearchQuery] = useState('');
  // The instruction being written, and where it started from: an observation, an inspection, or an earlier instruction it follows up.
  const [creating, setCreating] = useState<{ observationId?: string; suggestionId?: string; suggestionReference?: string; visitId?: string; followsId?: string; initial?: { title?: string; body?: string; disciplineId?: string } } | null>(null);
  const [editing, setEditing] = useState(false);

  // Opening the form from an observation fills it in once. State is adjusted while rendering
  // (not in an effect), so the empty form never flashes first.
  const [prefilledFrom, setPrefilledFrom] = useState<string | null>(null);
  if (initialObservationToInstruct && initialObservationToInstruct.id !== prefilledFrom) {
    const o = initialObservationToInstruct;
    setPrefilledFrom(o.id);
    const found = disciplines.find((d) => d.id === o.disciplineId || d.key === o.disciplineKey);
    setCreating({
      observationId: o.id,
      ...(o.siteVisitId ? { visitId: o.siteVisitId } : {}),
      initial: {
        title: `Rectify condition: ${o.description.slice(0, 50)}`,
        body:
        `Following site observation ${o.reference} (${o.locationText || 'Site'}):\n\nContractor is instructed to rectify the condition observed and submit photographic verification upon completion.`,
        ...(found ? { disciplineId: found.id } : {}),
      },
    });
  }
  useEffect(() => {
    if (initialObservationToInstruct) onClearInitialObservationToInstruct?.();
  }, [initialObservationToInstruct, onClearInitialObservationToInstruct]);

  // Writing an instruction from an accepted suggestion: the same, once. The instruction is linked to the suggestion and changes nothing on it.
  const [prefilledFromSuggestion, setPrefilledFromSuggestion] = useState<string | null>(null);
  if (initialSuggestionToInstruct && initialSuggestionToInstruct.id !== prefilledFromSuggestion) {
    const s = initialSuggestionToInstruct;
    setPrefilledFromSuggestion(s.id);
    setCreating({
      suggestionId: s.id,
      suggestionReference: s.reference,
      ...(s.siteVisitId ? { visitId: s.siteVisitId } : {}),
      initial: { body: `Following the client's suggestion ${s.reference}${s.locationText ? ` (${s.locationText})` : ''}:\n\n${s.description}\n\nContractor is instructed to ` },
    });
  }
  useEffect(() => {
    if (initialSuggestionToInstruct) onClearInitialSuggestionToInstruct?.();
  }, [initialSuggestionToInstruct, onClearInitialSuggestionToInstruct]);

  // Form state for transition / comments
  const [transitionComment, setTransitionComment] = useState('');

  // Form state for threaded response
  const [replyKind, setReplyKind] = useState<ResponseKind>('response');
  const [replyBody, setReplyBody] = useState('');

  // Permissions based on active role
  const authoring = mode === 'authoring';
  // Writing happens in the book (authoring, inspection); acting happens in Progress and on an inspection's page. Each is still limited by permission.
  const writes = mode !== 'progress';
  const acts = mode !== 'authoring';
  // What a person may do depends on where they are: writing happens in Site inspection, acting happens in Progress.
  const canCreate = writes && canDo(activePersona.session, 'instruction:create', project.id);
  const canIssue = writes && canDo(activePersona.session, 'instruction:issue', project.id);
  const mayRespond = canDo(activePersona.session, 'instruction:respond', project.id);
  const canRespond = acts && mayRespond;
  // Questions and answers go both ways: the contractor asks in Progress, and the people who write instructions answer where they write.
  // The contractor sends progress updates and asks questions; the people who write instructions answer them. Each kind needs its own permission.
  const replyKinds: ResponseKind[] = [
    ...(acts && mayRespond ? (['response', 'clarification_request'] as const) : []),
    ...(canDo(activePersona.session, 'instruction:create', project.id) ? (['clarification_reply'] as const) : []),
  ];
  const canReply = replyKinds.length > 0;
  const kindToPost: ResponseKind = replyKinds.includes(replyKind) ? replyKind : (replyKinds[0] ?? 'response');
  // Verification has two steps: the clerk of works verifies on site, then the project manager verifies and closes. Both are shown wherever the
  // instruction is opened (the project manager works from Site inspection too), to whoever holds the permission at that step.
  const canVerifySite = canDo(activePersona.session, 'instruction:verify_site', project.id);
  const hasVerify = canDo(activePersona.session, 'instruction:verify', project.id);
  // The project manager verifies and closes; so does the consultant who wrote or issued the instruction (instruction:close_own).
  const myId = activePersona.session.user.userId;
  const writtenByMe = selectedIns ? selectedIns.createdBy.userId === myId || selectedIns.issuedBy?.userId === myId : false;
  const canVerify = hasVerify || (writtenByMe && canDo(activePersona.session, 'instruction:close_own', project.id));
  // The contractor's last question or decline nobody has answered: from the conversation when it is loaded, else from the list.
  const openAsk = (() => {
    if (!selectedIns) return null;
    const talk = (selectedIns.responses ?? []).filter((r) => ['clarification_request', 'clarification_reply', 'decline'].includes(r.kind));
    if (talk.length > 0) {
      const last = talk[talk.length - 1]!;
      return last.kind === 'clarification_reply' ? null : { kind: last.kind as 'clarification_request' | 'decline', body: last.body };
    }
    return selectedIns.openAsk ?? null;
  })();
  const live = selectedIns ? !['draft', 'withdrawn', 'completed'].includes(selectedIns.status) : false;
  const hasMore = Boolean(selectedIns) && live && (canIssue || canDo(activePersona.session, 'instruction:withdraw', project.id)) || (selectedIns ? selectedIns.status !== 'draft' && canDo(activePersona.session, 'project:edit', project.id) : false);
  const canAmend = writes && canDo(activePersona.session, 'instruction:amend', project.id);

  // What waits on this person: the server's answer, the same one the sidebar's number is made from.
  const waitsOnMe = (ins: SiteInstruction) => ins.awaitingYou === true;
  const waitingCount = instructions.filter(waitsOnMe).length;

  // Filter instructions
  const visibleInstructions = instructions.filter((ins) => {
    // A draft is still being written. Nothing is acted on until it is issued, so it never appears where instructions are worked through.
    if (mode === 'progress' && ins.status === 'draft') return false;
    if (statusFilter === 'waiting_you') {
      if (!waitsOnMe(ins)) return false;
    } else if (statusFilter === 'action_needed') {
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
  // Anyone who writes instructions (a consultant or the clerk of works) may edit one, while it is issued or a draft.
  const mayEditSelected = Boolean(selectedIns) && canAmend;

  const handleOpenCreateModal = (preselectedObsId?: string, preselectedVisitId?: string, followsId?: string) =>
    setCreating({ ...(preselectedObsId ? { observationId: preselectedObsId } : {}), ...(preselectedVisitId ? { visitId: preselectedVisitId } : {}), ...(followsId ? { followsId } : {}) });

  const justIssued = useJustIssued();
  const [recording, setRecording] = useState(false);
  const handleExecuteTransition = async (toStatus: InstructionStatus, comment?: string) => {
    if (!selectedIns) return;
    const ok = await attempt(() => onTransitionInstruction(selectedIns.id, toStatus, comment || transitionComment));
    if (ok) {
      setTransitionComment('');
      if (toStatus === 'issued' && canIssue) announceIssued(selectedIns.id);
    }
  };

  const handlePostResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIns || !replyBody.trim()) return;
    const ok = await attempt(() => onAddResponse(selectedIns.id, kindToPost, replyBody.trim()));
    if (ok) setReplyBody('');
  };

  const numbering = numberingFor(instructions);

  const columns: Column<SiteInstruction>[] = [
    {
      header: 'Reference',
      cell: (i) => {
        const place = numbering.get(i.id);
        return (
          <div>
            <span className="pcpc-code font-bold">{i.reference}</span>
            {i.awaitingYou && <div className="mt-1"><Badge tone="warning">Waiting for you</Badge></div>}
            {place && <span className="block text-xs text-muted-foreground">{`${place.n} of ${place.of} on ${place.observationReference}`}</span>}
          </div>
        );
      },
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
            <p className="line-clamp-1 text-xs text-muted-foreground mt-0.5">{i.body}</p>
            <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
              {i.disciplineName && <span>{i.disciplineName}</span>}
              {i.siteVisitReference && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="pcpc-code text-xs bg-secondary">{i.siteVisitReference}</span>
                </>
              )}
              {i.observationReference && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="pcpc-code text-xs bg-secondary">{i.observationReference}</span>
                </>
              )}
              {i.suggestionReference && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="pcpc-code text-xs bg-secondary">{`From ${i.suggestionReference}`}</span>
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
          <p className="text-xs text-muted-foreground">{i.issuedAt ? formatDate(i.issuedAt) : 'Draft'}</p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {!detailOnly && !selectedIns && (
      <>
      {/* Title & Issue Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {mode === 'progress' ? 'Instructions to act on' : 'Site Instructions (INS)'}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            {mode === 'inspection'
              ? 'Every instruction on the project. Open one to read its thread and act on it: the contractor replies and reports the work; the clerk of works verifies on site; the project manager verifies and closes. An issued instruction can be corrected; to change what it asks for, issue a follow-up.'
              : authoring
              ? 'Formal directives written by the consultants and the project manager. An issued instruction can be corrected; to change what it asks for, issue a follow-up. Everyone else views them here.'
              : 'Work through the instructions: the contractor replies and reports the work; the clerk of works verifies on site; the project manager verifies and closes.'}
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
          <div className="text-xs text-muted-foreground mt-1">Contractual directives</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Action Required</div>
          <div className="pcpc-kpi-value text-warning">{actionNeededCount}</div>
          <div className="text-xs text-muted-foreground mt-1">Issued or in-progress</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Under Verification</div>
          <div className="pcpc-kpi-value text-info">{underVerificationCount}</div>
          <div className="text-xs text-muted-foreground mt-1">Proof submitted by contractor</div>
        </div>
        <div className="pcpc-card pcpc-kpi bg-card">
          <div className="pcpc-eyebrow">Overdue Non-Compliance</div>
          <div className={`pcpc-kpi-value ${overdueCount > 0 ? 'text-danger' : 'text-success'}`}>
            {overdueCount}
          </div>
          <div className="text-xs text-muted-foreground mt-1">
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
            ...(waitingCount > 0 || statusFilter === 'waiting_you' ? [{ id: 'waiting_you', label: `Waiting for you (${waitingCount})` }] : []),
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
        <div className="flex w-full items-center gap-2 md:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
            <input
              type="text"
              placeholder="Search instructions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pcpc-input text-xs pl-8 h-11"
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
                    {i.awaitingYou && <Badge tone="warning">Waiting for you</Badge>}
                    <Badge tone={INSTRUCTION_STATUS_TONE[i.status]}>
                      {INSTRUCTION_STATUS_LABEL[i.status]}
                    </Badge>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <p className="font-bold text-foreground text-sm line-clamp-1">{i.title}</p>
                  {overdue && (
                    <span className="text-xs font-bold text-danger bg-danger-soft px-1.5 py-0.2 rounded shrink-0">
                      OVERDUE
                    </span>
                  )}
                </div>

                <p className="text-xs text-muted-foreground line-clamp-2">{i.body}</p>

                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1.5 border-t border-border/60">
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

      </>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* INSTRUCTION DETAIL & LIFECYCLE MODAL                                */}
      {/* ------------------------------------------------------------------ */}
      {selectedIns && (
        <EntryShell
          asPage={!detailOnly}
          inline={inline}
          title={`Instruction ${selectedIns.reference}`}
          onClose={() => setSelectedIns(null)}
          heading={
            <>
              <span className="pcpc-code font-bold">{selectedIns.reference}</span>
              <Badge tone={INSTRUCTION_STATUS_TONE[selectedIns.status]}>{INSTRUCTION_STATUS_LABEL[selectedIns.status]}</Badge>
              {selectedIns.instructionType && <Badge>{instructionTypeLabel(selectedIns.instructionType)}</Badge>}
              {selectedIns.amendmentCount ? <Badge tone="warning">{`Edited \u00d7${selectedIns.amendmentCount}`}</Badge> : null}
            </>
          }
        >
            <div className="space-y-5">
              {/* WHAT HAPPENS NEXT, for this person */}
              {(() => {
                const step = nextStep(selectedIns.status, { issue: canIssue, respond: canRespond, verifySite: canVerifySite, verify: canVerify }, openAsk ? { kind: openAsk.kind, mine: canDo(activePersona.session, 'instruction:create', project.id) && selectedIns.createdBy.userId === myId } : null);
                const style = step.tone === 'you' ? 'border-primary bg-primary-soft' : step.tone === 'done' ? 'border-success/40 bg-success-soft/40' : 'border-border bg-sunken/40';
                return (
                  <section aria-label="What happens next" className={`rounded-md border p-3 ${style}`}>
                    <p className="text-sm font-bold">{step.headline}</p>
                    {step.detail && <p className="mt-0.5 text-xs text-muted-foreground">{step.detail}</p>}
                  </section>
                );
              })()}

              {canRespond && !canVerifySite && !hasVerify && (
                <ContractorAnswer
                  status={selectedIns.status}
                  ask={openAsk}
                  busy={isSaving}
                  onAcknowledge={() => attempt(() => onTransitionInstruction(selectedIns.id, 'acknowledged', ''))}
                  onSend={(mode, words) =>
                    attempt(() =>
                      mode === 'done'
                        ? onTransitionInstruction(selectedIns.id, 'submitted_for_verification', words)
                        : onAddResponse(selectedIns.id, mode === 'ask' ? 'clarification_request' : 'decline', words),
                    )
                  }
                />
              )}

              {/* Directive Statement */}
              <div>
                <div className="pcpc-eyebrow">What PLENG asks the contractor to do</div>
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
                    For
                  </span>
                  <span className="font-semibold text-foreground">
                    {selectedIns.assignedOrganisation?.name || 'No contractor assigned'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Due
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
                    Issued by
                  </span>
                  <span className="font-semibold text-foreground">
                    {selectedIns.issuedBy?.fullName || selectedIns.createdBy.fullName}
                  </span>
                  <span className="text-xs text-muted-foreground block">
                    {selectedIns.issuedAt ? formatDateTime(selectedIns.issuedAt) : 'Draft'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-2xs uppercase font-bold">
                    Written at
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
                    {selectedIns.suggestionReference && (
                      <span className="pcpc-code text-primary font-bold">{`From suggestion ${selectedIns.suggestionReference}`}</span>
                    )}
                    {!selectedIns.siteVisitReference && !selectedIns.observationReference && !selectedIns.suggestionReference && (
                      <span className="text-muted-foreground italic">Written directly, not at an inspection</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Photographs come BEFORE the buttons: a verifier attaches their own photograph first, then verifies. */}
              {selectedIns.status !== 'draft' && (
                <InstructionEvidence
                  projectId={project.id}
                  instructionId={selectedIns.id}
                  currentUserId={activePersona.session.user.userId}
                  canAttach={(canRespond || canVerifySite || canVerify) && !['withdrawn', 'completed'].includes(selectedIns.status)}
                />
              )}

              {/* -------------------------------------------------------- */}
              {/* AUDITED WORKFLOW STATE MACHINE ACTIONS                   */}
              {/* -------------------------------------------------------- */}
              <div className="p-4 rounded-md border border-border bg-sunken/40 space-y-3">
                <div className="pcpc-eyebrow flex flex-wrap items-center justify-between gap-x-3">
                  <span>What you can do now</span>
                  <span className="text-foreground">{`Now: ${INSTRUCTION_STATUS_LABEL[selectedIns.status] ?? selectedIns.status}`}</span>
                </div>

                {/* DRAFT -> ISSUED (Consultant) */}
                {selectedIns.status === 'draft' && canIssue && (
                  <div className="flex flex-wrap items-center gap-2 [&>.pcpc-btn]:w-full sm:[&>.pcpc-btn]:w-auto">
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

                {/* EDIT (a draft, or an issued instruction) or FOLLOW UP (once work is under way) */}
                {((canAmend && selectedIns.status === 'issued' && mayEditSelected) || (canCreate && selectedIns.status === 'draft')) && (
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
                      }}
                      className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs"
                    >
                      Issue a follow-up instruction
                    </button>
                    <p className="text-xs text-muted-foreground">This is already in force, so a follow-up leaves it as it is.</p>
                  </div>
                )}

                {(CHECKABLE.includes(selectedIns.status) && !canVerifySite && !canVerify) || (selectedIns.status === 'site_verified' && !canVerify) ? (
                  <p className="text-xs text-muted-foreground">
                    {selectedIns.status === 'site_verified'
                      ? 'Verified on site. Waiting for the project manager to verify and close it.'
                      : selectedIns.status === 'submitted_for_verification'
                        ? 'Submitted. Waiting for it to be verified.'
                        : 'Issued. The clerk of works checks the work on site at the next visit. You can reply below if the cost, the time or the instruction itself needs to change.'}
                  </p>
                ) : null}

                {/* STEP 1 OF VERIFICATION: the clerk of works checks the work on site, with evidence */}
                {CHECKABLE.includes(selectedIns.status) && canVerifySite && (
                  <div className="space-y-2.5 p-3 bg-info-soft/30 rounded border border-info/30">
                    <div className="flex items-center gap-2 text-info font-bold text-xs">
                      <Icon name="alert" className="size-4" />
                      Verify on site
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Check the work on site. Attach your own photograph of it in the Evidence section just above, then say what you checked. The
                      project manager then verifies and closes it.
                    </p>
                    <input
                      type="text"
                      value={transitionComment}
                      onChange={(e) => setTransitionComment(e.target.value)}
                      placeholder="What you checked on site..."
                      className="pcpc-input text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2 pt-1 [&>.pcpc-btn]:w-full sm:[&>.pcpc-btn]:w-auto">
                      <button type="button" onClick={() => handleExecuteTransition('site_verified', transitionComment)} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs">
                        <Icon name="check" className="size-4" />
                        Verify on site
                      </button>
                      {selectedIns.status === 'submitted_for_verification' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (transitionComment.trim().length < 5) {
                              toast.error('Say what is wrong and what must be corrected.');
                              return;
                            }
                            handleExecuteTransition('issued', transitionComment);
                          }}
                          className="pcpc-btn pcpc-btn-danger min-h-11 text-xs"
                        >
                          Send back to the contractor
                        </button>
                      )}

                    </div>
                  </div>
                )}

                {/* STEP 2: the project manager verifies and closes (or closes directly, saying why, if the clerk of works has not) */}
                {(selectedIns.status === 'site_verified' || (CHECKABLE.includes(selectedIns.status) && !canVerifySite)) && canVerify && (
                  <div className="space-y-2.5 p-3 bg-info-soft/30 rounded border border-info/30">
                    <div className="flex items-center gap-2 text-info font-bold text-xs">
                      <Icon name="alert" className="size-4" />
                      {selectedIns.status === 'site_verified' ? 'Verified on site: verify and close' : 'Waiting for the clerk of works to check it'}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {selectedIns.status === 'site_verified'
                        ? 'The clerk of works has verified this on site. Verify it yourself to close it, or send it back.'
                        : 'The clerk of works has not verified this on site yet. If the project has one, you can still close it, but you must say why. With no clerk of works, close it directly.'}
                    </p>
                    {selectedIns.status === 'site_verified' && siteCheck && (
                      <p className="rounded border border-border bg-card px-2 py-1.5 text-xs">
                        <span className="font-bold">{`${siteCheck.actorName ?? 'Clerk of works'} checked on site: `}</span>
                        {siteCheck.comment ?? 'verified.'}
                      </p>
                    )}
                    <input
                      type="text"
                      value={transitionComment}
                      onChange={(e) => setTransitionComment(e.target.value)}
                      placeholder={selectedIns.status === 'site_verified' ? 'Notes (optional), or why it goes back...' : 'Why you are closing it without the clerk of works...'}
                      className="pcpc-input text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2 pt-1 [&>.pcpc-btn]:w-full sm:[&>.pcpc-btn]:w-auto">
                      <button type="button" onClick={() => handleExecuteTransition('completed', transitionComment)} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs">
                        <Icon name="check" className="size-4" />
                        Verify and close
                      </button>
                      {(selectedIns.status === 'site_verified' || selectedIns.status === 'submitted_for_verification') && (
                        <button
                          type="button"
                          onClick={() => {
                            if (transitionComment.trim().length < 5) {
                              toast.error('Say why it goes back and what remains to be fixed.');
                              return;
                            }
                            handleExecuteTransition('issued', transitionComment);
                          }}
                          className="pcpc-btn pcpc-btn-danger min-h-11 text-xs"
                        >
                          Send back to the contractor
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* COMPLETED -> REOPENED (Consultant) */}
                {selectedIns.status === 'completed' && canVerify && (
                  <div className="space-y-2 text-xs">
                    <span className="text-success font-semibold flex items-center gap-1.5">
                      <Icon name="check" className="size-4" /> Verified & Closed
                    </span>
                    <div className="flex flex-wrap items-center gap-2 [&>.pcpc-btn]:w-full sm:[&>.pcpc-btn]:w-auto">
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


              {selectedIns.status !== 'draft' && selectedIns.status !== 'issued' && (
                <Disclosure title="Cost, time and other replies">
                  <InstructionReplies projectId={project.id} instructionId={selectedIns.id} status={selectedIns.status} canReply={canRespond} />
                </Disclosure>
              )}

              {/* -------------------------------------------------------- */}
              {/* THREADED RESPONSES & CLARIFICATIONS                       */}
              {/* -------------------------------------------------------- */}
              <Disclosure title="Conversation and questions" count={selectedIns.responses?.length || 0} defaultOpen={Boolean(openAsk)}>
                <div>

                <div className="space-y-2 mb-3">
                  {selectedIns.responses && selectedIns.responses.length > 0 ? (
                    selectedIns.responses.map((resp) => (
                      <div
                        key={resp.id}
                        className={`p-3 rounded-md border text-xs space-y-1 ${
                          resp.kind === 'clarification_request' || resp.kind === 'decline'
                            ? 'bg-warning-soft/30 border-warning/40'
                            : resp.kind === 'clarification_reply'
                            ? 'bg-info-soft/30 border-info/40'
                            : 'bg-card border-border'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 font-bold text-foreground">
                            <span>{resp.author.fullName}</span>
                            <span className="text-xs font-normal text-muted-foreground">
                              ({roleLabel(resp.author.role)})
                            </span>
                          </div>
                          <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {RESPONSE_KIND_LABEL[resp.kind]} · {formatDate(resp.createdAt)}
                          </span>
                        </div>
                        <p className="text-foreground whitespace-pre-wrap">{resp.body}</p>
                        {resp.recorded && <p className="text-2xs font-semibold text-muted-foreground">{recordedText(resp.recorded)}</p>}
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
                      {replyKinds.length > 1 ? (
                        <select
                          aria-label="Kind of update"
                          value={kindToPost}
                          onChange={(e) => setReplyKind(e.target.value as ResponseKind)}
                          className="pcpc-input text-xs w-auto py-0.5 px-2 h-7"
                        >
                          {replyKinds.map((kind) => (
                            <option key={kind} value={kind}>{REPLY_KIND_LABEL[kind]}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-semibold">{REPLY_KIND_LABEL[kindToPost]}</span>
                      )}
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
              </Disclosure>

              {hasMore && (
                <Disclosure title="Other things you can do" defaultOpen={typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('remind') === '1'}>
              {!['withdrawn', 'completed'].includes(selectedIns.status) && canIssue && (
                <section aria-label="Record for the contractor" className="space-y-2">
                  <div className="pcpc-eyebrow">Record for the contractor</div>
                  <p className="text-xs text-muted-foreground">The contractor told you by phone, WhatsApp or on site? Write it down here, and the instruction moves on as if they had done it.</p>
                  <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setRecording(true)}>
                    Record for the contractor
                  </button>
                </section>
              )}

              {!['withdrawn', 'completed'].includes(selectedIns.status) && canIssue && (
                <InstructionEmailPanel projectId={project.id} instructionId={selectedIns.id} remindFirst={typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('remind') === '1'} />
              )}

              {!['withdrawn', 'completed'].includes(selectedIns.status) &&
                (canDo(activePersona.session, 'instruction:withdraw', project.id) || (canIssue && !['submitted_for_verification', 'site_verified'].includes(selectedIns.status))) && (
                <section aria-label="Withdraw this instruction" className="space-y-2">
                  <WithdrawInstruction reference={selectedIns.reference} onWithdraw={(reason) => attempt(() => onTransitionInstruction(selectedIns.id, 'withdrawn', reason))} />
                </section>
              )}

              {canDo(activePersona.session, 'project:edit', project.id) && (
                <InstructionEmailLinks projectId={project.id} instructionId={selectedIns.id} />
              )}

                </Disclosure>
              )}

              {selectedIns.history && selectedIns.history.length > 0 && (
                <Disclosure title="What happened" count={selectedIns.history.length}>
                  <div>
                  <ol className="space-y-2">
                    {selectedIns.history.map((entry) => (
                      <li key={entry.id} className="space-y-1 rounded-md border border-border bg-sunken/40 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-foreground">
                            {historyTitle(entry)}
                          </span>
                          <span className="num text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">{`By ${entry.actorName || 'Unknown user'}${entry.via === 'email_link' ? ' (via email link)' : ''}`}</div>
                        {entry.recorded && <div className="text-xs font-semibold text-foreground">{recordedText(entry.recorded)}</div>}
                        {entry.comment && <p className="pt-1 text-xs italic text-foreground">&ldquo;{entry.comment}&rdquo;</p>}
                      </li>
                    ))}
                  </ol>
                  </div>
                </Disclosure>
              )}
            </div>

            {/* Modal Footer */}
            {!inline && (
              <div className="mt-4 flex items-center justify-end border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedIns(null)}
                  className="pcpc-btn pcpc-btn-secondary text-xs"
                >
                  {detailOnly ? 'Close' : 'Back'}
                </button>
              </div>
            )}
        </EntryShell>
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

      {recording && selectedIns && <RecordForContractorDialog projectId={project.id} instructionId={selectedIns.id} reference={selectedIns.reference} onClose={() => setRecording(false)} />}

      {justIssued && canIssue && <EmailContractorDialog projectId={project.id} instructionId={justIssued} onClose={clearIssued} />}

      {creating && (
        <NewInstructionDialog
          disciplines={disciplines}
          {...(defaultDisciplineId ? { defaultDisciplineId } : {})}
          organisations={project.organisations}
          siteVisits={siteVisits.filter((visit) => visit.status === 'open')}
          observations={observations}
          instructions={instructions}
          {...(creating.visitId ? { initialVisitId: creating.visitId } : {})}
          {...(creating.observationId ? { initialObservationId: creating.observationId } : {})}
          {...(creating.suggestionId ? { suggestionId: creating.suggestionId } : {})}
          {...(creating.suggestionReference ? { suggestionReference: creating.suggestionReference } : {})}
          {...(creating.initial ? { initial: creating.initial } : {})}
          {...(creating.followsId ? { followsInstructionId: creating.followsId } : {})}
          onClose={() => setCreating(null)}
          onSave={async (data) => {
            const ok = await attempt(() => onCreateInstruction(data));
            // Throwing keeps the dialog open with what was typed.
            if (!ok) throw new Error('The instruction was not saved');
          }}
        />
      )}
    </div>
  );
}
