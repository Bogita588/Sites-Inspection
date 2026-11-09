import { withTransaction } from '../../database/transaction.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { nextReference } from '../reference-counters/index.js';
import * as repo from './observations.repository.js';
import type { CreateObservationInput, ListQuery } from './observations.validation.js';

export interface RequestMeta {
  requestId: string;
}

export async function createObservation(actor: AuthContext, projectId: string, input: CreateObservationInput, meta: RequestMeta) {
  if (input.siteVisitId && !(await repo.siteVisitExists(projectId, input.siteVisitId))) {
    throw new ValidationError('siteVisitId does not belong to this project');
  }
  const discipline = input.disciplineKey ? await repo.findDisciplineByKey(input.disciplineKey) : null;
  if (input.disciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.disciplineKey}"`);

  return withTransaction(async (tx) => {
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
      newValue: { reference, visibility: row.visibility, siteVisitId: row.siteVisitId },
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}

export async function listObservations(actor: AuthContext, projectId: string, query: ListQuery) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'site_visit:view', projectId);
  const rows = await repo.listObservations(projectId, visibilities, { siteVisitId: query.siteVisitId }, { limit: query.limit, offset: query.offset });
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
