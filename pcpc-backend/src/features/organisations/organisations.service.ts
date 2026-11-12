import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { isUniqueViolation } from '../../shared/utils/db-errors.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { recordAudit } from '../audit-logs/index.js';
import { can } from '../authorization/index.js';
import * as repo from './organisations.repository.js';
import type { CreateOrganisationInput, ListQuery } from './organisations.validation.js';

export async function createOrganisation(actor: AuthContext, input: CreateOrganisationInput, meta: { requestId: string }) {
  // A project manager adds clients, contractors and others while setting up a project. PLENG's own organisations are the
  // administrator's: a PM could otherwise add one and give it the consultant role on a project.
  if (input.type === 'pleng' && !(await can(actor.userId, 'user:manage'))) {
    throw new ForbiddenError('Only an administrator can create a PLENG organisation');
  }
  try {
    return await withTransaction(async (tx) => {
      const row = await repo.insertOrganisation(
        {
          name: input.name,
          type: input.type,
          registrationNumber: input.registrationNumber ?? null,
          contactEmail: input.contactEmail ?? null,
          contactPhone: input.contactPhone ?? null,
        },
        tx,
      );
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: 'organisation.created',
        entityType: 'organisation',
        entityId: row.id,
        newValue: { name: row.name, type: row.type },
        requestId: meta.requestId,
      });
      return publicRecord(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('An organisation with this name already exists');
    throw error;
  }
}

export async function listOrganisations(query: ListQuery) {
  const rows = await repo.listOrganisations({ type: query.type }, { limit: query.limit, offset: query.offset });
  return rows.map(publicRecord);
}
