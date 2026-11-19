'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { DecideSuggestionDialog } from '@/components/suggestions/DecideSuggestionDialog';
import { NewSuggestionDialog } from '@/components/suggestions/NewSuggestionDialog';
import { SuggestionEntry } from '@/components/suggestions/SuggestionEntry';
import { SibTabs } from '@/components/sim/SibTabs';
import { Icon } from '@/components/ui/Icon';
import { LoadingBlock } from '@/components/ui/Spinner';
import { toSiteVisit, toSuggestion } from '@/lib/adapters';
import { buildDirectory } from '@/lib/directory';
import { canDo } from '@/lib/portal';
import { useProjectId, useProjectPath } from '@/lib/project-route';
import { useAwaitingYou, useApiInstructions, useApiSiteVisits, useApiSuggestions, useAttachments, useMembers, useProject } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSuggestionActions } from '@/lib/suggestions';
import type { SuggestionStatus } from '@/types/api';
import type { Suggestion } from '@/types/view';

type Decision = Exclude<SuggestionStatus, 'submitted'>;

function WithFiles({ projectId, suggestion, ...rest }: { projectId: string; suggestion: Suggestion; onDecide?: (decision: Decision) => void; canAddPhotos?: boolean; open: boolean; onWriteInstruction?: () => void; instructionRefs: string[] }) {
  const files = useAttachments(projectId, 'suggestion', suggestion.id);
  return <SuggestionEntry projectId={projectId} suggestion={suggestion} {...(files.data ? { files: files.data } : {})} {...rest} />;
}

/** The client's suggestions: written by the client (or by PLENG for them), decided by the project manager, read by everyone. */
export default function SuggestionsPage() {
  const projectId = useProjectId();
  const path = useProjectPath(projectId);
  const router = useRouter();
  const { session } = useSession();
  const awaiting = useAwaitingYou(projectId);
  const openId = useSearchParams().get('open');
  const project = useProject(projectId);
  const members = useMembers(projectId);
  const list = useApiSuggestions(projectId);
  const visits = useApiSiteVisits(projectId, { enabled: canDo(session, 'site_visit:view', projectId) });
  // The instructions already written from each suggestion, for those who may read instructions.
  const instructions = useApiInstructions(projectId, { enabled: canDo(session, 'instruction:view', projectId) });
  const actions = useSuggestionActions(projectId);
  const [writing, setWriting] = useState(false);
  const [deciding, setDeciding] = useState<{ suggestion: Suggestion; decision: Decision } | null>(null);

  const directory = useMemo(() => (project.data && members.data ? buildDirectory(members.data, project.data, session?.user) : undefined), [project.data, members.data, session?.user]);
  const lookups = useMemo(() => (directory ? { directory, visitReference: new Map((visits.data ?? []).map((visit) => [visit.id, visit.reference])) } : undefined), [directory, visits.data]);
  const siteVisits = useMemo(() => (lookups ? (visits.data ?? []).filter((visit) => visit.status === 'open').map((visit) => toSiteVisit(visit, { ...lookups, disciplines: new Map(), observationReference: new Map() })) : []), [lookups, visits.data]);

  if (list.isPending || !lookups) return <LoadingBlock label="Loading suggestions" />;
  if (list.isError) return <LoadFailed what="suggestions" onRetry={() => void list.refetch()} />;

  const suggestions = list.data.map((entry) => toSuggestion(entry, lookups));
  const mayWrite = canDo(session, 'suggestion:create', projectId);
  const mayDecide = canDo(session, 'suggestion:decide', projectId);
  // PLENG staff write on the client's behalf; the client writes their own.
  const onBehalf = canDo(session, 'observation:create', projectId);
  const mayInstruct = canDo(session, 'instruction:create', projectId);
  const refsFor = (id: string) => (instructions.data ?? []).filter((entry) => entry.suggestionId === id).map((entry) => entry.reference);

  return (
    <div className="space-y-4">
      <SibTabs projectId={projectId} waiting={awaiting} current="suggestions" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold md:text-2xl">Suggestions</h1>
          <p className="text-xs text-muted-foreground">The client&apos;s ideas for the work. The project manager accepts, notes or declines each one.</p>
        </div>
        {mayWrite && (
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-sm" onClick={() => setWriting(true)}>
            <Icon name="plus" className="size-4" />
            Write a suggestion
          </button>
        )}
      </div>

      {suggestions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">No suggestions yet.</p>
      ) : (
        <ul className="space-y-2">
          {suggestions.map((suggestion) => (
            <WithFiles key={suggestion.id} projectId={projectId} suggestion={suggestion} {...(suggestion.status === 'submitted' && suggestion.recordedBy.userId === session?.user.userId ? { canAddPhotos: true } : {})} open={openId === suggestion.id} instructionRefs={refsFor(suggestion.id)} {...(mayInstruct ? { onWriteInstruction: () => router.push(path(`/sim/instructions?suggestion=${suggestion.id}`)) } : {})} {...(mayDecide ? { onDecide: (decision: Decision) => setDeciding({ suggestion, decision }) } : {})} />
          ))}
        </ul>
      )}

      {writing && <NewSuggestionDialog onBehalf={onBehalf} siteVisits={siteVisits} onSave={actions.write} onClose={() => setWriting(false)} />}
      {deciding && (
        <DecideSuggestionDialog
          reference={deciding.suggestion.reference}
          decision={deciding.decision}
          onConfirm={(reason) => actions.decide(deciding.suggestion.id, deciding.decision, reason)}
          onClose={() => setDeciding(null)}
        />
      )}
    </div>
  );
}
