import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import * as repo from './record-removal.repository.js';
import type { RecordKind, RemoveInput } from './record-removal.validation.js';

interface Meta {
  requestId: string;
}

const LABEL: Record<RecordKind, string> = { observation: 'observation', suggestion: 'suggestion' };

/**
 * The Project Lead and the project manager take a wrongly written observation or suggestion off the project. Nothing is erased: the
 * record is hidden everywhere (its photos with it) and can be brought back at any time. One that an instruction was written from stays.
 */
export async function removeRecord(actor: AuthContext, projectId: string, kind: RecordKind, id: string, input: RemoveInput, meta: Meta) {
  const row = await repo.findRecord(projectId, kind, id, false);
  if (!row) throw new NotFoundError(`${LABEL[kind][0]!.toUpperCase()}${LABEL[kind].slice(1)} not found`);
  if ((await repo.countLinkedInstructions(kind, id)) > 0) {
    throw new ConflictError(`An instruction was written from this ${LABEL[kind]}, so it cannot be removed. Withdraw the instruction first.`);
  }
  await withTransaction(async (tx) => {
    if (!(await repo.setRemoved(projectId, kind, id, true, tx))) throw new NotFoundError(`${LABEL[kind]} not found`);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: `${kind}.removed`,
      entityType: kind,
      entityId: id,
      projectId,
      reason: input.reason,
      previousValue: { reference: row.reference, description: row.description },
      requestId: meta.requestId,
    });
  });
  return { id };
}

export async function restoreRecord(actor: AuthContext, projectId: string, kind: RecordKind, id: string, meta: Meta) {
  const row = await repo.findRecord(projectId, kind, id, true);
  if (!row) throw new NotFoundError(`Removed ${LABEL[kind]} not found`);
  await withTransaction(async (tx) => {
    if (!(await repo.setRemoved(projectId, kind, id, false, tx))) throw new NotFoundError(`Removed ${LABEL[kind]} not found`);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: `${kind}.restored`,
      entityType: kind,
      entityId: id,
      projectId,
      newValue: { reference: row.reference },
      requestId: meta.requestId,
    });
  });
  return { id };
}

export async function listRemovedRecords(projectId: string) {
  const [observations, suggestions] = await Promise.all([repo.listRemoved(projectId, 'observation'), repo.listRemoved(projectId, 'suggestion')]);
  return [...observations.map((r) => ({ kind: 'observation' as const, ...r })), ...suggestions.map((r) => ({ kind: 'suggestion' as const, ...r }))]
    .sort((a, b) => (b.deletedAt?.getTime() ?? 0) - (a.deletedAt?.getTime() ?? 0));
}
