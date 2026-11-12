'use client';

/**
 * lib/inspection-data.ts
 *
 * What the inspection screens (site visits, observations, instructions, defects) are given:
 * raw API records turned into view models, plus the extra detail of whichever record is open.
 * Lists are cheap and loaded together; detail (history, photos, replies) is only fetched for
 * the one record a person opens.
 */

import { useMemo } from 'react';

import {
  buildLookups,
  toAuditEntry,
  toDiscipline,
  toInstruction,
  toInstructionResponse,
  toObservation,
  toObservationAttachment,
  toSiteVisit,
  type Lookups,
} from '@/lib/adapters';
import { buildDirectory } from '@/lib/directory';
import { canDo } from '@/lib/portal';
import {
  useApiInstructions,
  useApiObservations,
  useApiSiteVisits,
  useAttachments,
  useDisciplines,
  useInstructionHistory,
  useInstructionResponses,
  useMembers,
  useProject,
} from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { Discipline, Observation, SiteInstruction, SiteVisit } from '@/types/view';

export function useInspectionData(projectId: string | undefined) {
  const { session } = useSession();
  const project = useProject(projectId);
  const members = useMembers(projectId);
  const disciplinesQuery = useDisciplines();

  // Fetch only what this person is allowed to see; the server would refuse the rest.
  const mayVisits = canDo(session, 'site_visit:view', projectId);
  const mayInstructions = canDo(session, 'instruction:view', projectId);
  const visitsQuery = useApiSiteVisits(projectId, { enabled: mayVisits });
  const observationsQuery = useApiObservations(projectId, { enabled: mayVisits });
  const instructionsQuery = useApiInstructions(projectId, { enabled: mayInstructions });

  const directory = useMemo(
    () => (project.data && members.data ? buildDirectory(members.data, project.data, session?.user) : undefined),
    [project.data, members.data, session?.user],
  );
  const disciplines = useMemo<Discipline[]>(() => (disciplinesQuery.data ?? []).map(toDiscipline), [disciplinesQuery.data]);

  const lookups = useMemo<Lookups | undefined>(
    () => (directory ? buildLookups({ directory, disciplines, visits: visitsQuery.data, observations: observationsQuery.data }) : undefined),
    [directory, disciplines, visitsQuery.data, observationsQuery.data],
  );

  const visits = useMemo<SiteVisit[]>(() => (lookups ? (visitsQuery.data ?? []).map((v) => toSiteVisit(v, lookups)) : []), [lookups, visitsQuery.data]);
  const observations = useMemo<Observation[]>(() => (lookups ? (observationsQuery.data ?? []).map((o) => toObservation(o, lookups)) : []), [lookups, observationsQuery.data]);
  const instructions = useMemo<SiteInstruction[]>(() => (lookups ? (instructionsQuery.data ?? []).map((i) => toInstruction(i, lookups)) : []), [lookups, instructionsQuery.data]);

  const queries = [project, members, disciplinesQuery, visitsQuery, observationsQuery, instructionsQuery];
  return {
    project: project.data,
    members: members.data ?? [],
    disciplines,
    lookups,
    visits,
    observations,
    instructions,
    /** Still waiting for the first answer from something this screen needs. */
    isPending: queries.some((q) => q.isPending && q.fetchStatus !== 'idle'),
    /** The basics (project, people) could not be loaded. */
    isError: project.isError || members.isError || disciplinesQuery.isError,
    refetch: () => Promise.all(queries.map((q) => q.refetch())),
  };
}

/* ---------------------- detail of the open record ---------------------- */


/** The open instruction with its replies and history added. */
export function useInstructionDetail(projectId: string | undefined, selected: SiteInstruction | undefined, lookups: Lookups | undefined): SiteInstruction | undefined {
  const id = selected?.id ?? null;
  const responses = useInstructionResponses(projectId, id);
  const history = useInstructionHistory(projectId, id);
  return useMemo(() => {
    if (!selected || !lookups) return selected;
    return {
      ...selected,
      responses: responses.data?.map((r) => toInstructionResponse(r, lookups)),
      history: history.data?.map((entry, index) => toAuditEntry(entry, index, lookups)),
    };
  }, [selected, lookups, responses.data, history.data]);
}

/** The open observation with its photos added. */
export function useObservationDetail(projectId: string | undefined, selected: Observation | undefined): Observation | undefined {
  const files = useAttachments(projectId, 'observation', selected?.id ?? null);
  return useMemo(() => (selected ? { ...selected, attachments: files.data?.map(toObservationAttachment) } : selected), [selected, files.data]);
}
