'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { InstructionsView } from '@/components/inspection/InstructionsView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { AddPhotos } from '@/components/ui/AddPhotos';
import { AuthorTag } from '@/components/sim/AuthorTag';
import { EntryFiles } from '@/components/sim/SimEntries';
import { DecideSuggestionForm, type SuggestionDecision } from '@/components/suggestions/DecideSuggestionDialog';
import { SUGGESTION_STATUS_LABEL, formatDateTime } from '@/lib/format';
import { useInspectionData, useInstructionDetail } from '@/lib/inspection-data';
import { usePersona } from '@/lib/persona';
import { canDo, defaultDisciplineId } from '@/lib/portal';
import { useProjectPath } from '@/lib/project-route';
import { useAddResponse, useAttachments, useMembers, useTransitionInstruction } from '@/lib/queries';
import { useRecordActions } from '@/lib/record';
import { useSession } from '@/lib/session';
import { useSuggestionActions } from '@/lib/suggestions';
import { useSave } from '@/lib/use-save';
import type { Observation, Suggestion } from '@/types/view';

/**
 * What a Follow-up row opens into, in place: the whole entry (its words, its photographs and sketches, what happened, and the buttons for what
 * this person may do next), so a team follows an entry up in one shared place without leaving the list or meeting a new dialog.
 */

/** An instruction: the full instruction, with its replies, who must answer, its photographs, its history and every action this person may take. */
export function InstructionInline({ projectId, instructionId, onClose }: { projectId: string; instructionId: string; onClose: () => void }) {
  const { session } = useSession();
  const data = useInspectionData(projectId);
  const persona = usePersona(projectId);
  const save = useSave();
  const record = useRecordActions(projectId, data.disciplines);
  const transition = useTransitionInstruction(projectId);
  const addResponse = useAddResponse(projectId);
  const instruction = data.instructions.find((entry) => entry.id === instructionId);
  const detail = useInstructionDetail(projectId, instruction, data.lookups);

  if (data.isPending || !persona) return <LoadingBlock label="Loading the instruction" />;
  if (!detail || !data.project) return <p className="text-xs text-muted-foreground">This instruction is no longer available.</p>;

  return (
    <InstructionsView
      mode="inspection"
      detailOnly
      inline
      project={data.project}
      instructions={data.instructions}
      siteVisits={data.visits}
      observations={data.observations}
      disciplines={data.disciplines}
      defaultDisciplineId={defaultDisciplineId(session, projectId, data.disciplines)}
      activePersona={persona}
      selectedInstruction={detail}
      onClearSelectedInstruction={onClose}
      onCreateInstruction={record.issueInstruction}
      onAmendInstruction={(id, edit) => record.editInstruction(data.instructions.find((entry) => entry.id === id)!, edit)}
      onTransitionInstruction={(id, to, comment) => save(async () => void (await transition.mutateAsync({ instructionId: id, to, comment: comment?.trim() || undefined })), 'Instruction updated.')}
      onAddResponse={(id, kind, body) => save(async () => void (await addResponse.mutateAsync({ instructionId: id, kind, body })), 'Reply sent.')}
    />
  );
}

/** A suggestion: what was asked, by whom, its photographs, and the project manager's decision made right here. */
export function SuggestionInline({ projectId, suggestion, instructionReference }: { projectId: string; suggestion: Suggestion; instructionReference?: string }) {
  const router = useRouter();
  const path = useProjectPath(projectId);
  const { session } = useSession();
  const files = useAttachments(projectId, 'suggestion', suggestion.id);
  const actions = useSuggestionActions(projectId);
  const [deciding, setDeciding] = useState<SuggestionDecision | null>(null);
  const mayDecide = canDo(session, 'suggestion:decide', projectId) && suggestion.status === 'submitted';
  const mayDirect = canDo(session, 'suggestion:decide', projectId) && suggestion.status === 'accepted' && !instructionReference;
  const members = useMembers(projectId, { enabled: canDo(session, 'suggestion:decide', projectId) });
  const writers = (members.data ?? []).filter((member) => member.status === 'active' && member.role === 'consultant').map((member) => ({ userId: member.userId, fullName: member.fullName }));
  const [directing, setDirecting] = useState(false);
  const mayInstruct = canDo(session, 'instruction:create', projectId) && suggestion.status === 'accepted' && !instructionReference;
  const mine = suggestion.status === 'submitted' && suggestion.recordedBy.userId === session?.user.userId;
  const button = 'pcpc-btn min-h-11 text-xs';

  return (
    <div className="space-y-3">
      <div>
        <div className="pcpc-eyebrow">What was suggested</div>
        <p className="mt-1 whitespace-pre-line text-sm">{suggestion.description}</p>
        {suggestion.locationText && <p className="mt-1 text-xs text-muted-foreground">{suggestion.locationText}</p>}
        <AuthorTag label="Suggested by" person={suggestion.recordedBy} at={suggestion.recordedAt} forName={suggestion.onBehalfOfName} />
      </div>
      <section aria-label="Sketches, photos and files" className="space-y-2">
        <div className="pcpc-eyebrow">Sketches, photos and files</div>
        {(files.data ?? []).length === 0 ? <p className="text-xs text-muted-foreground">Nothing attached.</p> : <EntryFiles projectId={projectId} files={files.data ?? []} />}
        {mine && <AddPhotos projectId={projectId} entityType="suggestion" entityId={suggestion.id} reference={suggestion.reference} />}
      </section>
      {suggestion.status !== 'submitted' && (
        <div className="rounded-md border border-border bg-surface p-3 text-xs">
          <p className="font-bold">{`${SUGGESTION_STATUS_LABEL[suggestion.status]} by ${suggestion.decidedBy?.fullName ?? 'the project manager'}${suggestion.decidedAt ? `, ${formatDateTime(suggestion.decidedAt)}` : ''}`}</p>
          {suggestion.decisionReason && <p className="mt-0.5 whitespace-pre-line text-muted-foreground">{suggestion.decisionReason}</p>}
        </div>
      )}
      {mayDecide && (
        <div className="space-y-2 rounded-md border border-border bg-sunken/40 p-3" role="group" aria-label={`Decide ${suggestion.reference}`}>
          <div className="pcpc-eyebrow">What you can do now</div>
          {deciding ? (
            <DecideSuggestionForm reference={suggestion.reference} decision={deciding} onConfirm={(reason, writerId) => (writerId ? actions.decide(suggestion.id, deciding, reason, writerId) : actions.decide(suggestion.id, deciding, reason))} onClose={() => setDeciding(null)} writers={writers} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`${button} pcpc-btn-primary`} onClick={() => setDeciding('accepted')}>Approve</button>
              <button type="button" className={`${button} pcpc-btn-secondary`} onClick={() => setDeciding('declined')}>Close, no instruction</button>
            </div>
          )}
        </div>
      )}
      {suggestion.status === 'accepted' && (
        <div className="space-y-2 rounded-md border border-border bg-surface p-3 text-xs" role="group" aria-label="Who writes the instruction">
          <p className="font-bold">
            {instructionReference
              ? `Instruction ${instructionReference} was written from it.`
              : suggestion.writer
                ? `Directed to ${suggestion.writer.fullName} to write the instruction.`
                : 'The project manager writes the instruction.'}
          </p>
          {mayDirect && !directing && (
            <button type="button" className={`${button} pcpc-btn-secondary`} onClick={() => setDirecting(true)}>
              {suggestion.writer ? 'Change who writes it' : 'Direct to a consultant'}
            </button>
          )}
          {mayDirect && directing && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={`writer-${suggestion.id}`} className="sr-only">Consultant</label>
              <select id={`writer-${suggestion.id}`} className="pcpc-input min-h-11 w-auto text-xs" defaultValue={suggestion.writer?.userId ?? ''} onChange={(event) => void actions.direct(suggestion.id, event.target.value || null).then(() => setDirecting(false))}>
                <option value="">The project manager writes it</option>
                {writers.map((person) => <option key={person.userId} value={person.userId}>{person.fullName}</option>)}
              </select>
              <button type="button" className={`${button} pcpc-btn-secondary`} onClick={() => setDirecting(false)}>Cancel</button>
            </div>
          )}
        </div>
      )}
      {mayInstruct && (
        <button type="button" className={`${button} pcpc-btn-secondary`} onClick={() => router.push(path(`/sim/instructions?suggestion=${suggestion.id}`))}>
          Write instruction from this suggestion
        </button>
      )}
    </div>
  );
}

/** An observation: what was seen and where, its photographs and sketches, and the way to write the instruction it calls for. */
export function ObservationInline({ projectId, observation, instructionReference }: { projectId: string; observation: Observation; instructionReference?: string }) {
  const router = useRouter();
  const path = useProjectPath(projectId);
  const { session } = useSession();
  const files = useAttachments(projectId, 'observation', observation.id);
  const mayInstruct = canDo(session, 'instruction:create', projectId) && !instructionReference;

  return (
    <div className="space-y-3">
      <div>
        <div className="pcpc-eyebrow">What was seen</div>
        <p className="mt-1 whitespace-pre-line text-sm">{observation.description}</p>
        {(observation.locationText || observation.disciplineName) && <p className="mt-1 text-xs text-muted-foreground">{[observation.locationText, observation.disciplineName].filter(Boolean).join(' · ')}</p>}
        <AuthorTag person={observation.recordedBy} at={observation.recordedAt} />
      </div>
      <section aria-label="Sketches, photos and files" className="space-y-2">
        <div className="pcpc-eyebrow">Sketches, photos and files</div>
        {(files.data ?? []).length === 0 ? <p className="text-xs text-muted-foreground">Nothing attached.</p> : <EntryFiles projectId={projectId} files={files.data ?? []} />}
      </section>
      {instructionReference && <p className="text-xs text-muted-foreground">{`Led to instruction ${instructionReference}.`}</p>}
      <div className="flex flex-wrap gap-2">
        {mayInstruct && (
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => router.push(path(`/sim/instructions?observation=${observation.id}`))}>
            Write an instruction from this
          </button>
        )}
        {observation.siteVisitId && (
          <Link href={path(`/sim/${observation.siteVisitId}`)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
            {`Open inspection ${observation.siteVisitReference ?? ''}`.trim()}
          </Link>
        )}
      </div>
    </div>
  );
}
