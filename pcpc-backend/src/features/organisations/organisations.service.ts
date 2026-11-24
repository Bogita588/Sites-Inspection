import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { isUniqueViolation } from '../../shared/utils/db-errors.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { recordAudit } from '../audit-logs/index.js';
import { can } from '../authorization/index.js';
import * as repo from './organisations.repository.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import { MAX_LOGO_BYTES, type CreateOrganisationInput, type ListQuery, type LogoInput, type UpdateOrganisationInput } from './organisations.validation.js';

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
  const rows = await repo.listOrganisations({ type: query.type, includeInactive: query.all === true }, { limit: query.limit, offset: query.offset });
  return rows.map(publicRecord);
}

/**
 * Edits an organisation's details, or switches it off and on. An organisation with people who can still sign in (or are invited)
 * cannot be switched off: move or disable them first. Its records stay either way; it just stops being offered for new people and projects.
 */
export async function updateOrganisation(actor: AuthContext, id: string, input: UpdateOrganisationInput, meta: { requestId: string }) {
  const current = await repo.findOrganisation(id);
  if (!current) throw new NotFoundError('Organisation not found');

  // The Project Lead may correct names and contacts, but switching an organisation off or on stays with the administrator.
  if (input.isActive !== undefined && !(await can(actor.userId, 'user:manage', {}))) throw new ForbiddenError();

  const patch: Parameters<typeof repo.updateOrganisation>[1] = {};
  const previous: Record<string, unknown> = {};
  const next: Record<string, unknown> = {};
  const note = <K extends keyof typeof patch>(key: K, value: (typeof patch)[K]) => {
    if (value === undefined || value === current[key as keyof typeof current]) return;
    patch[key] = value;
    previous[key] = current[key as keyof typeof current];
    next[key] = value;
  };
  note('name', input.name);
  note('registrationNumber', input.registrationNumber);
  note('contactEmail', input.contactEmail);
  note('contactPhone', input.contactPhone);
  note('isActive', input.isActive);
  if (Object.keys(patch).length === 0) return publicRecord(current);

  if (patch.isActive === false) {
    const people = await repo.countCurrentPeople(id);
    if (people > 0) {
      throw new ConflictError(`${people} ${people === 1 ? 'person is' : 'people are'} still active or invited in this organisation. Disable or move them first.`);
    }
  }

  try {
    return await withTransaction(async (tx) => {
      const row = await repo.updateOrganisation(id, patch, tx);
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: patch.isActive === undefined ? 'organisation.updated' : patch.isActive ? 'organisation.reactivated' : 'organisation.deactivated',
        entityType: 'organisation',
        entityId: id,
        previousValue: previous,
        newValue: next,
        requestId: meta.requestId,
      });
      return publicRecord(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('An organisation with this name already exists');
    throw error;
  }
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

export async function setLogo(actor: AuthContext, id: string, input: LogoInput, meta: { requestId: string }) {
  if (!(await repo.findOrganisation(id))) throw new NotFoundError('Organisation not found');
  const data = Buffer.from(input.dataBase64, 'base64');
  if (data.length === 0 || data.length > MAX_LOGO_BYTES) throw new ValidationError(`The logo must be smaller than ${MAX_LOGO_BYTES / 1024} KB`);
  const signature = input.contentType === 'image/png' ? PNG : JPEG;
  if (!data.subarray(0, signature.length).equals(signature)) throw new ValidationError('The file is not a real PNG or JPEG image');
  await withTransaction(async (tx) => {
    await repo.saveLogo(id, input.contentType, data, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'organisation.logo_set', entityType: 'organisation', entityId: id, newValue: { contentType: input.contentType, bytes: data.length }, requestId: meta.requestId });
  });
}

export async function clearLogo(actor: AuthContext, id: string, meta: { requestId: string }) {
  if (!(await repo.findOrganisation(id))) throw new NotFoundError('Organisation not found');
  await withTransaction(async (tx) => {
    if (await repo.removeLogo(id, tx)) {
      await recordAudit(tx, { actorUserId: actor.userId, action: 'organisation.logo_removed', entityType: 'organisation', entityId: id, requestId: meta.requestId });
    }
  });
}

export async function getLogo(id: string) {
  const logo = await repo.findLogo(id);
  if (!logo) throw new NotFoundError('This organisation has no logo');
  return logo;
}
