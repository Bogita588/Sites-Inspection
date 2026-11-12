import { withTransaction } from '../../database/transaction.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import { listAttachmentsFor, listAttachmentsForVisibleRecords } from '../attachments/index.js';
import { can } from '../authorization/index.js';
import { countDefectsByVisit, createDefect, linkDefectToInstruction, listDefects } from '../defects/index.js';
import { countObservationsByVisit, createObservation, listObservations } from '../observations/index.js';
import { countInstructionsByVisit, createInstruction, listInstructions } from '../site-instructions/index.js';
import { assertSimWriter, getSimAccess, listVisits } from '../site-visits/index.js';
import type { SaveEntriesInput } from './sim.validation.js';

export interface RequestMeta {
  requestId: string;
}

const PAGE = { limit: 200, offset: 0 } as const;

/**
 * The Site Instruction Manual of a project is the list of its visits' pages. Each page shows what was recorded on that visit,
 * limited to what the viewer's audience may see.
 */
export async function listPages(actor: AuthContext, projectId: string) {
  const visits = await listVisits(projectId, { ...PAGE } as Parameters<typeof listVisits>[1]);
  const [observations, defects, instructions, manager] = await Promise.all([
    countObservationsByVisit(actor, projectId),
    countDefectsByVisit(actor, projectId),
    countInstructionsByVisit(actor, projectId),
    can(actor.userId, 'sim_page:manage', { projectId }),
  ]);
  return visits.map((visit) => ({
    ...visit,
    counts: { observations: observations[visit.id] ?? 0, defects: defects[visit.id] ?? 0, instructions: instructions[visit.id] ?? 0 },
    canWrite: visit.status === 'approved' && (manager || visit.attendees.some((attendee) => attendee.userId === actor.userId && attendee.attendance !== 'absent')),
  }));
}

/** One visit's page: the visit, whether this person may write on it, and every entry they are allowed to see. */
export async function getPage(actor: AuthContext, projectId: string, siteVisitId: string) {
  const access = await getSimAccess(actor, projectId, siteVisitId);
  const query = { ...PAGE, siteVisitId } as never;
  const [observations, defects, instructions, files] = await Promise.all([
    listObservations(actor, projectId, query),
    listDefects(actor, projectId, query),
    listInstructions(actor, projectId, query),
    // Someone who cannot see files simply sees none.
    listAttachmentsFor(actor, projectId, { entityType: 'site_visit', entityId: siteVisitId }).catch(() => []),
  ]);
  // The files of the entries above. Each file follows its entry's audience, and the entries were already limited to the viewer.
  const attachmentGroups = await Promise.all([
    listAttachmentsForVisibleRecords(projectId, 'observation', observations.map((entry) => entry.id)),
    listAttachmentsForVisibleRecords(projectId, 'defect', defects.map((entry) => entry.id)),
    listAttachmentsForVisibleRecords(projectId, 'instruction', instructions.map((entry) => entry.id)),
  ]);
  return {
    visit: access.visit,
    canWrite: access.canWrite,
    lockedReason: access.lockedReason,
    entries: { observations, defects, instructions },
    /** Files of each entry, by the entry's id. */
    attachments: Object.assign({}, ...attachmentGroups) as (typeof attachmentGroups)[number],
    files,
  };
}

/**
 * Saves observations, defects and instructions together on a visit's page, in ONE transaction: if any item is refused,
 * nothing is saved. Items may point at each other by name (a defect raised from an observation, an instruction that answers
 * defects), and the links are made in the same step.
 */
export async function saveEntries(actor: AuthContext, projectId: string, siteVisitId: string, input: SaveEntriesInput, meta: RequestMeta) {
  await assertSimWriter(actor, projectId, siteVisitId);

  // What a person may write depends on their role, item by item.
  if (input.observations.length > 0 && !(await can(actor.userId, 'site_visit:record', { projectId }))) throw new ForbiddenError('Your role may not record observations');
  if (input.defects.length > 0 && !(await can(actor.userId, 'defect:create', { projectId }))) throw new ForbiddenError('Your role may not raise defects');
  if (input.instructions.length > 0 && !(await can(actor.userId, 'instruction:create', { projectId }))) throw new ForbiddenError('Your role may not write instructions');
  if (input.instructions.some((item) => item.issueNow) && !(await can(actor.userId, 'instruction:issue', { projectId }))) {
    throw new ForbiddenError('Your role may write instructions but not issue them. Save them as drafts instead.');
  }

  return withTransaction(async (tx) => {
    const idByRef = new Map<string, string>();
    const created = {
      observations: [] as ({ ref: string | null } & Awaited<ReturnType<typeof createObservation>>)[],
      defects: [] as ({ ref: string | null } & Awaited<ReturnType<typeof createDefect>>)[],
      instructions: [] as ({ ref: string | null } & Awaited<ReturnType<typeof createInstruction>>)[],
    };

    for (const { ref, ...fields } of input.observations) {
      const record = await createObservation(actor, projectId, { ...fields, siteVisitId }, meta, tx);
      if (ref) idByRef.set(ref, record.id);
      created.observations.push({ ref: ref ?? null, ...record });
    }

    for (const { ref, observationRef, observationId, ...fields } of input.defects) {
      const linked = observationRef ? idByRef.get(observationRef) : observationId;
      const record = await createDefect(actor, projectId, { ...fields, siteVisitId, ...(linked ? { observationId: linked } : {}) }, meta, tx);
      if (ref) idByRef.set(ref, record.id);
      created.defects.push({ ref: ref ?? null, ...record });
    }

    for (const { ref, observationRef, observationId, defectRefs, issueNow, ...fields } of input.instructions) {
      const linked = observationRef ? idByRef.get(observationRef) : observationId;
      const record = await createInstruction(actor, projectId, { ...fields, siteVisitId, ...(linked ? { observationId: linked } : {}) }, meta, tx, { issueNow });
      for (const defectRef of defectRefs) {
        const defectId = idByRef.get(defectRef);
        if (defectId) await linkDefectToInstruction(tx, actor, projectId, defectId, record.id, meta);
      }
      if (ref) idByRef.set(ref, record.id);
      created.instructions.push({ ref: ref ?? null, ...record });
    }

    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'sim.entries_recorded',
      entityType: 'site_visit',
      entityId: siteVisitId,
      projectId,
      newValue: {
        observations: created.observations.map((item) => item.reference),
        defects: created.defects.map((item) => item.reference),
        instructions: created.instructions.map((item) => item.reference),
      },
      requestId: meta.requestId,
    });

    return { siteVisitId, created };
  });
}
