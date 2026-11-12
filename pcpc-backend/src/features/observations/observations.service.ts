import { withTransaction, type Tx } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { diffRecord } from '../../shared/utils/record-changes.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { nextReference } from '../reference-counters/index.js';
import * as repo from './observations.repository.js';
import type { CreateObservationInput, ListQuery, UpdateObservationInput } from './observations.validation.js';

export interface RequestMeta {
  requestId: string;
}

export async function createObservation(actor: AuthContext, projectId: string, input: CreateObservationInput, meta: RequestMeta, outer?: Tx) {
  if (input.siteVisitId && !(await repo.siteVisitExists(projectId, input.siteVisitId, outer))) {
    throw new ValidationError('siteVisitId does not belong to this project');
  }
  const discipline = input.disciplineKey ? await repo.findDisciplineByKey(input.disciplineKey, outer) : null;
  if (input.disciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.disciplineKey}"`);

  const run = async (tx: Tx) => {
    const reference = await nextReference(tx, projectId, 'observation');
    const row = await repo.insertObservation(
      {
        projectId,
        reference,
        siteVisitId: input.siteVisitId ?? null,
        description: input.description,
        locationText: input.locationText ?? null,
        disciplineId: discipline?.id ?? null,
        visibility: input.visibility,
        category: input.category,
        affectsBoq: input.affectsBoq,
        recordedBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'observation.recorded',
      entityType: 'observation',
      entityId: row.id,
      projectId,
      newValue: { reference, visibility: row.visibility, siteVisitId: row.siteVisitId, category: row.category, affectsBoq: row.affectsBoq },
      requestId: meta.requestId,
    });
    return publicRecord(row);
  };
  return outer ? run(outer) : withTransaction(run);
}

export async function listObservations(actor: AuthContext, projectId: string, query: ListQuery) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'site_visit:view', projectId);
  const rows = await repo.listObservations(projectId, visibilities, { siteVisitId: query.siteVisitId, category: query.category, affectsBoq: query.affectsBoq }, { limit: query.limit, offset: query.offset });
  return rows.map(publicRecord);
}

export async function getObservation(actor: AuthContext, projectId: string, id: string) {
  const row = await repo.findObservation(projectId, id);
  // A record the viewer may not see looks the same as one that does not exist.
  if (!row || !(await can(actor.userId, 'site_visit:view', { projectId, visibility: row.visibility as 'internal' }))) {
    throw new NotFoundError('Observation not found');
  }
  return publicRecord(row);
}

/**
 * Edit an observation. The author may fix their own wording; staff with observation:edit may change any record, and only
 * staff may change who sees it. Every change is a new version with its before and after in the history.
 */
export async function updateObservation(actor: AuthContext, projectId: string, id: string, input: UpdateObservationInput, meta: RequestMeta) {
  const row = await repo.findObservation(projectId, id);
  if (!row || !(await can(actor.userId, 'site_visit:view', { projectId, visibility: row.visibility as 'internal' }))) {
    throw new NotFoundError('Observation not found');
  }
  // A completed visit's SIM page is locked: its records can still be corrected, but never without saying why.
  if (row.siteVisitId && !input.reason && (await repo.siteVisitStatus(projectId, row.siteVisitId)) === 'completed') {
    throw new ValidationError('A reason is required to change a record from a completed visit');
  }
  const staff = await can(actor.userId, 'observation:edit', { projectId, visibility: row.visibility as 'internal' });
  if (row.recordedBy !== actor.userId && !staff) throw new ForbiddenError();
  if (input.visibility !== undefined && input.visibility !== row.visibility && !staff) {
    throw new ForbiddenError('Only staff can change who can see a record');
  }

  let disciplineId: string | null | undefined;
  if (input.disciplineKey !== undefined) {
    if (input.disciplineKey === null) disciplineId = null;
    else {
      const discipline = await repo.findDisciplineByKey(input.disciplineKey);
      if (!discipline) throw new ValidationError(`Unknown discipline "${input.disciplineKey}"`);
      disciplineId = discipline.id;
    }
  }

  const { changes, previous, next } = diffRecord(row, {
    description: input.description,
    locationText: input.locationText,
    disciplineId,
    visibility: input.visibility,
    category: input.category,
    affectsBoq: input.affectsBoq,
  });
  if (Object.keys(changes).length === 0) return publicRecord(row);

  return withTransaction(async (tx) => {
    const updated = await repo.updateObservation(projectId, id, input.expectedVersion, changes, tx);
    if (!updated) throw new ConflictError('The observation was changed by someone else. Reload and try again.');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'observation.updated',
      entityType: 'observation',
      entityId: id,
      projectId,
      previousValue: { version: row.version, ...previous },
      newValue: { version: updated.version, ...next },
      reason: input.reason ?? null,
      requestId: meta.requestId,
    });
    return publicRecord(updated);
  });
}

export async function countObservationsByVisit(actor: AuthContext, projectId: string) {
  return repo.countBySiteVisit(projectId, await getVisibleVisibilities(actor.userId, 'site_visit:view', projectId));
}
