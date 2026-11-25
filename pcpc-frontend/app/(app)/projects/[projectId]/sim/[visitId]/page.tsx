'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';

import { EditInstructionDialog } from '@/components/inspection/EditInstructionDialog';
import { InstructionsView } from '@/components/inspection/InstructionsView';
import { NewObservationDialog } from '@/components/inspection/NewObservationDialog';
import { DecideSuggestionDialog } from '@/components/suggestions/DecideSuggestionDialog';
import { LoadFailed } from '@/components/inspection/PageStates';
import { AcknowledgeSetBanner } from '@/components/sim/AcknowledgeSetBanner';
import { CloseInspectionDialog } from '@/components/sim/CloseInspectionDialog';
import { FollowUpForm } from '@/components/sim/FollowUpForm';
import { EntryLines, type EntryActions } from '@/components/sim/EntryLines';
import { IssuedBanner, type IssuedInstruction } from '@/components/sim/IssuedBanner';
import type { PageChanges } from '@/components/sim/PageDetailsDialog';
import { SimPageView } from '@/components/sim/SimPageView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { toInstruction, toObservation, toSiteVisit, toSuggestion } from '@/lib/adapters';
import { errorMessage } from '@/lib/errors';
import { sourceLabel } from '@/lib/format';
import { useInspectionData, useInstructionDetail } from '@/lib/inspection-data';
import { waitingForYou } from '@/lib/instruction-waiting';
import { uploadOptionsFor, type PendingPage } from '@/lib/paper';
import { usePersona } from '@/lib/persona';
import { canDo, defaultDisciplineId } from '@/lib/portal';
import { useSimLive } from '@/lib/sim-live';
import { useAddResponse, useSimPage, useTransitionInstruction, useUpdatePaperPage, useUploadEvidence, useVisitActions } from '@/lib/queries';
import { useRecordActions } from '@/lib/record';
import { allowedKinds, mergeEntries, type LineRules } from '@/lib/sim-lines';
import { useSuggestionActions } from '@/lib/suggestions';
import { useSave } from '@/lib/use-save';
import type { Observation, SiteInstruction, Suggestion } from '@/types/view';
import { useProjectId } from '@/lib/project-route';

type Open = { kind: 'edit-observation'; observation: Observation } | { kind: 'edit-instruction'; instruction: SiteInstruction } | { kind: 'decide'; suggestion: Suggestion; decision: 'accepted' | 'noted' | 'declined' } | null;

/**
 * One inspection's page of the Site Instruction Manual. Observations and instructions are written with the SAME dialogs as on the
 * Observations and Instructions pages, with this inspection already chosen.
 */
export default function SimPageRoute() {
  const { visitId } = useParams<{ visitId: string }>();
  const projectId = useProjectId();
  const persona = usePersona(projectId);
  const data = useInspectionData(projectId);
  const page = useSimPage(projectId, visitId);
  // Teammates on site write on the same page: what they add shows here within seconds.
  const live = useSimLive(projectId, visitId);
  const record = useRecordActions(projectId, data.disciplines);
  const suggestionActions = useSuggestionActions(projectId);
  const upload = useUploadEvidence(projectId);
  const visits = useVisitActions(projectId);
  const updatePaper = useUpdatePaperPage(projectId);
  const save = useSave();
  const [open, setOpen] = useState<Open>(null);
  const [closing, setClosing] = useState(false);
  // Instructions issued from this page, for the prepared emails.
  const [issued, setIssued] = useState<IssuedInstruction[]>([]);
  // The instruction open for reading and acting on, where it was written.
  const [detailId, setDetailId] = useState<string | null>(null);
  const transition = useTransitionInstruction(projectId);
  const addResponse = useAddResponse(projectId);
  const pageInstructions = page.data?.entries.instructions;
  const opened = useInstructionDetail(projectId, data.lookups && pageInstructions && detailId ? (() => { const entry = pageInstructions.find((item) => item.id === detailId); return entry ? toInstruction(entry, data.lookups) : undefined; })() : undefined, data.lookups);

  if (data.isPending || page.isPending || !persona) return <LoadingBlock label="Loading the Site Instruction Manual page" />;
  if (page.isError || data.isError || !data.project || !data.lookups) return <LoadFailed what="this Site Instruction Manual page" onRetry={() => void page.refetch()} />;

  const lookups = data.lookups;
  const session = persona.session;
  const disciplineNames = new Map(data.disciplines.map((discipline) => [discipline.key, discipline.name]));
  const visit = toSiteVisit(page.data.visit, lookups);
  const observations = page.data.entries.observations.map((entry) => toObservation(entry, lookups));
  const instructions = page.data.entries.instructions.map((entry) => toInstruction(entry, lookups));
  const suggestions = (page.data.entries.suggestions ?? []).map((entry) => toSuggestion(entry, lookups));

  /**
   * Files the pages of the paper manual, one after the other. A page that fails to upload does not undo the others: its position is
   * returned, so it stays in the tray to be tried again.
   */
  async function filePages(items: PendingPage[]): Promise<number[]> {
    const failedAt: number[] = [];
    await save(async () => {
      const failed: string[] = [];
      for (const [index, item] of items.entries()) {
        try {
          await upload.mutateAsync({ entityType: 'site_visit', entityId: visitId, file: item.file, options: uploadOptionsFor(item) });
        } catch (error) {
          failedAt.push(index);
          failed.push(`${item.file.name} (${errorMessage(error)})`);
        }
      }
      if (failed.length > 0) return { warning: `${items.length - failed.length} of ${items.length} pages filed. Did not upload: ${failed.join('; ')}.` };
    }, items.length === 1 ? 'Page filed in the paper manual.' : `${items.length} pages filed in the paper manual.`);
    return failedAt;
  }

  async function updatePage(id: string, changes: PageChanges): Promise<void> {
    await save(async () => void (await updatePaper.mutateAsync({ id, ...changes })), 'Page details saved.');
  }

  const can = { observation: canDo(session, 'observation:create', projectId), instruction: canDo(session, 'instruction:create', projectId), suggestion: canDo(session, 'suggestion:create', projectId) };
  const canIssue = canDo(session, 'instruction:issue', projectId);
  const rules: LineRules = { allowed: allowedKinds(can, page.data.canWrite), defaultDisciplineId: defaultDisciplineId(session, projectId, data.disciplines), onBehalf: can.observation };
  const sections = { observations: canDo(session, 'site_visit:view', projectId), instructions: canDo(session, 'instruction:view', projectId), suggestions: canDo(session, 'suggestion:view', projectId) };
  const savedCount = mergeEntries(sections.observations ? observations : [], sections.instructions ? instructions : [], sections.suggestions ? suggestions : []).length;
  const actions: EntryActions = {
    observation: record.logObservation,
    suggestion: suggestionActions.write,
    instruction: (form, options) => record.issueInstruction(form, options),
  };

  /** Issues one draft. Says which was issued so its email can be prepared; a failure is already shown by the save. */
  async function issueDraft(instruction: SiteInstruction): Promise<void> {
    try {
      await save(async () => {
        await transition.mutateAsync({ instructionId: instruction.id, to: 'issued' });
        setIssued((current) => [...current, { id: instruction.id, reference: instruction.reference }]);
      }, 'Instruction issued.');
    } catch {
      // The save has already told the person why.
    }
  }

  async function issueAllDrafts(): Promise<void> {
    for (const instruction of instructions.filter((entry) => entry.status === 'draft')) await issueDraft(instruction);
  }

  return (
    <>
      {live.paused && page.data.canWrite && <p role="status" className="mb-3 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs font-bold">Live updating paused: no signal. Your teammates&apos; entries will appear when the signal returns.</p>}
      <SimPageView
        projectId={projectId}
        project={{ name: data.project.name, organisations: data.project.organisations }}
        visit={visit}
        canWrite={page.data.canWrite}
        canClose={page.data.canClose}
        lockedReason={page.data.lockedReason}
        observations={observations}
        instructions={instructions}
        sourceOf={(key) => sourceLabel(key, key ? disciplineNames.get(key) : undefined)}
        files={page.data.files}
        entryFiles={page.data.attachments ?? {}}
        sections={sections}
        suggestions={suggestions}
        {...(rules.allowed.length > 0
          ? {
              writeArea: (
                <EntryLines
                  pageKey={`${session?.user.userId ?? 'anonymous'}:${visitId}`}
                  visitId={visitId}
                  rules={rules}
                  disciplines={data.disciplines}
                  observations={observations}
                  contractors={data.project.organisations.filter((organisation) => organisation.projectRole === 'contractor')}
                  savedCount={savedCount}
                  canIssue={canIssue}
                  actions={actions}
                  onIssued={(entry) => setIssued((current) => [...current, entry])}
                />
              ),
            }
          : {})}
        followUp={sections.instructions ? <FollowUpForm projectId={projectId} visitId={visitId} currentUserId={session?.user.userId} /> : undefined}
        issuedBanner={
          <>
            {page.data.visit.status === 'closed' && (
              <AcknowledgeSetBanner
                count={instructions.filter((entry) => entry.status === 'issued').length}
                canAcknowledge={canDo(session, 'instruction:acknowledge', projectId)}
                canRecord={canIssue && !canDo(session, 'instruction:acknowledge', projectId)}
                contractors={data.members.filter((member) => member.status === 'active' && member.role === 'contractor_representative')}
                onAcknowledge={async () => save(async () => void (await visits.acknowledgeSet.mutateAsync({ visitId })), 'All acknowledged.')}
                onRecord={async (contactUserId) =>
                  save(async () => void (await visits.acknowledgeSet.mutateAsync({ visitId, acknowledgement: { contactUserId, method: 'in_person', happenedAt: new Date().toISOString() } })), 'Acknowledgement recorded.')
                }
              />
            )}
            <IssuedBanner projectId={projectId} issued={issued} canEmail={canIssue} onDismiss={() => setIssued([])} />
          </>
        }
        {...(canIssue ? { onIssueDraft: (instruction: SiteInstruction) => void issueDraft(instruction), onIssueAllDrafts: () => void issueAllDrafts() } : {})}
        onOpenInstruction={(instruction) => setDetailId(instruction.id)}
        waitingFor={(instruction) =>
          instruction.awaitingYou
            ? (waitingForYou(instruction.status, {
                issue: canDo(session, 'instruction:issue', projectId),
                acknowledge: canDo(session, 'instruction:acknowledge', projectId),
                respond: canDo(session, 'instruction:respond', projectId),
                verifySite: canDo(session, 'instruction:verify_site', projectId),
                verify: canDo(session, 'instruction:verify', projectId),
              }) ?? 'Answer the contractor\'s question')
            : null
        }
        {...(canDo(session, 'suggestion:decide', projectId) ? { onDecideSuggestion: (suggestion: Suggestion, decision: 'accepted' | 'noted' | 'declined') => setOpen({ kind: 'decide', suggestion, decision }) } : {})}
        canAddSuggestionPhotos={(suggestion) => suggestion.status === 'submitted' && suggestion.recordedBy.userId === session?.user.userId}
        canFilePages={page.data.canFilePages}
        onEditObservation={(observation) => setOpen({ kind: 'edit-observation', observation })}
        onEditInstruction={(instruction) => setOpen({ kind: 'edit-instruction', instruction })}
        onSetReportKinds={async (reportKinds) => save(async () => void (await visits.setReportKinds.mutateAsync({ visitId, reportKinds })), 'Saved.')}
        onCloseInspection={() => setClosing(true)}
        onFilePages={filePages}
        onUpdatePage={updatePage}
      />

      {opened && data.project && (
        <InstructionsView
          mode="inspection"
          detailOnly
          project={data.project}
          instructions={instructions}
          siteVisits={[visit]}
          observations={observations}
          disciplines={data.disciplines}
          activePersona={persona}
          selectedInstruction={opened}
          onClearSelectedInstruction={() => setDetailId(null)}
          onSelectInstruction={() => undefined}
          onCreateInstruction={record.issueInstruction}
          onAmendInstruction={(id, edit) => record.editInstruction(instructions.find((entry) => entry.id === id)!, edit)}
          onTransitionInstruction={(instructionId, to, comment) => save(async () => void (await transition.mutateAsync({ instructionId, to, comment: comment?.trim() || undefined })), 'Instruction updated.')}
          onAddResponse={(instructionId, kind, body) => save(async () => void (await addResponse.mutateAsync({ instructionId, kind, body })), 'Reply sent.')}
        />
      )}
      {open?.kind === 'decide' && (
        <DecideSuggestionDialog reference={open.suggestion.reference} decision={open.decision} onConfirm={(reason) => suggestionActions.decide(open.suggestion.id, open.decision, reason)} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'edit-observation' && (
        <NewObservationDialog
          mode="edit"
          disciplines={data.disciplines}
          siteVisits={[visit]}
          observation={open.observation}
          onSave={(values) => record.editObservation(open.observation, values)}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'edit-instruction' && (
        <EditInstructionDialog
          instruction={open.instruction}
          onClose={() => setOpen(null)}
          onConfirm={(edit) => record.editInstruction(open.instruction, edit)}
        />
      )}
      {closing && (
        <CloseInspectionDialog
          reference={page.data.visit.reference}
          members={data.members}
          onClose={() => setClosing(false)}
          drafts={instructions.filter((entry) => entry.status === 'draft').map((entry) => ({ id: entry.id, reference: entry.reference, title: entry.title }))}
          onConfirm={async (values) => save(async () => void (await visits.close.mutateAsync({ visitId, ...values })), 'Inspection closed.')}
        />
      )}
    </>
  );
}
