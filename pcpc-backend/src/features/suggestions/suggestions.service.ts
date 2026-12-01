import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { notifySuggestion } from '../notifications/index.js';
import { assertSimOpen } from '../sim-access/index.js';
import { nextReference } from '../reference-counters/index.js';
import * as repo from './suggestions.repository.js';
import type { AssignInput, CreateSuggestionInput, DecisionInput, ListQuery } from './suggestions.validation.js';

export interface RequestMeta {
  requestId: string;
}

/**
 * Writes a suggestion. The client writes their own; PLENG staff (who can record observations) write one on the client's behalf and must
 * say whose it is. It may be written at any time, whether or not an inspection is open, and it is read by every party on the project.
 */
export async function createSuggestion(actor: AuthContext, projectId: string, input: CreateSuggestionInput, meta: RequestMeta, guest?: { pageId: string }) {
  // A guest writes as themselves, on an inspection that may already be closed (they write after they receive its report).
  const onBehalf = guest ? false : await can(actor.userId, 'observation:create', { projectId });
  if (onBehalf && !input.onBehalfOfName) throw new ValidationError('Say whose suggestion this is (the person in the client team who made it)');
  if (!onBehalf && input.onBehalfOfName) throw new ValidationError('Only PLENG staff write a suggestion on someone else’s behalf');
  if (input.siteVisitId && !(await repo.siteVisitExists(projectId, input.siteVisitId))) throw new ValidationError('siteVisitId does not belong to this project');
  // Written on an inspection, it goes on that inspection's page, so the page must still be open (a closed page takes nothing more).
  if (input.siteVisitId && !guest) await assertSimOpen(projectId, input.siteVisitId);

  return withTransaction(async (tx) => {
    const reference = await nextReference(tx, projectId, 'suggestion');
    const row = await repo.insertSuggestion(
      {
        projectId,
        reference,
        siteVisitId: input.siteVisitId ?? null,
        description: input.description,
        locationText: input.locationText ?? null,
        onBehalfOfName: input.onBehalfOfName ?? null,
        // A guest's suggestion is for PLENG only until the project manager decides it; then it is shown to every party like any other.
        visibility: guest ? 'internal' : 'all_parties',
        ...(guest ? { submittedViaPageId: guest.pageId } : {}),
        recordedBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'suggestion.created',
      entityType: 'suggestion',
      entityId: row.id,
      projectId,
      newValue: { reference, siteVisitId: row.siteVisitId, onBehalfOfName: row.onBehalfOfName, ...(guest ? { viaGuestPage: guest.pageId } : {}) },
      requestId: meta.requestId,
    });
    await notifySuggestion(tx, {
      event: 'suggestion.raised',
      actorUserId: actor.userId,
      projectId,
      suggestion: { id: row.id, reference, description: row.description, recordedBy: row.recordedBy },
    });
    return publicRecord(row);
  });
}

export async function listSuggestions(actor: AuthContext, projectId: string, query: ListQuery) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'suggestion:view', projectId);
  const rows = await repo.listSuggestions(projectId, visibilities, { siteVisitId: query.siteVisitId, status: query.status }, { limit: query.limit, offset: query.offset });
  return rows.map(publicRecord);
}

export async function getSuggestion(actor: AuthContext, projectId: string, id: string) {
  const row = await repo.findSuggestion(projectId, id);
  if (!row || !(await can(actor.userId, 'suggestion:view', { projectId, visibility: row.visibility as 'internal' }))) throw new NotFoundError('Suggestion not found');
  return publicRecord(row);
}

/**
 * The project manager's decision: accepted, noted or declined (a decline needs a reason). Made once. Deciding changes nothing else:
 * an accepted suggestion does not create an instruction.
 */
export async function decideSuggestion(actor: AuthContext, projectId: string, id: string, input: DecisionInput, meta: RequestMeta) {
  const row = await repo.findSuggestion(projectId, id);
  if (!row || !(await can(actor.userId, 'suggestion:view', { projectId, visibility: row.visibility as 'internal' }))) throw new NotFoundError('Suggestion not found');
  if (row.status !== 'submitted') throw new ConflictError('This suggestion has already been decided');

  if (input.writerId) await assertCanWrite(projectId, input.writerId);

  return withTransaction(async (tx) => {
    const updated = await repo.decide(projectId, id, { status: input.decision, decisionReason: input.reason ?? null, decidedBy: actor.userId, writerId: input.writerId ?? null, visibility: 'all_parties' }, tx);
    if (!updated) throw new ConflictError('This suggestion has already been decided');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'suggestion.decided',
      entityType: 'suggestion',
      entityId: id,
      projectId,
      previousValue: { status: row.status, version: row.version },
      newValue: { status: updated.status, version: updated.version },
      reason: input.reason ?? null,
      requestId: meta.requestId,
    });
    await notifySuggestion(tx, {
      event: `suggestion.${input.decision}`,
      actorUserId: actor.userId,
      projectId,
      suggestion: { id, reference: row.reference, description: row.description, recordedBy: row.recordedBy },
      note: input.reason,
    });
    if (input.writerId) {
      await notifySuggestion(tx, { event: 'suggestion.assigned', actorUserId: actor.userId, projectId, suggestion: { id, reference: row.reference, description: row.description, recordedBy: row.recordedBy }, writerId: input.writerId });
    }
    return publicRecord(updated);
  });
}

/** The person directed to write an instruction must be allowed to write instructions on this project. */
async function assertCanWrite(projectId: string, writerId: string): Promise<void> {
  if (!(await can(writerId, 'instruction:create', { projectId }))) throw new ValidationError('That person cannot write instructions on this project');
}

/**
 * The project manager directs an approved suggestion to a consultant to write the instruction (or takes it back, with null).
 * Only while no instruction has been written from it. The consultant is told.
 */
export async function assignWriter(actor: AuthContext, projectId: string, id: string, input: AssignInput, meta: RequestMeta) {
  const row = await repo.findSuggestion(projectId, id);
  if (!row || !(await can(actor.userId, 'suggestion:view', { projectId, visibility: row.visibility as 'internal' }))) throw new NotFoundError('Suggestion not found');
  if (row.status !== 'accepted') throw new ConflictError('Only an approved suggestion can be directed to someone');
  if (await repo.hasInstruction(projectId, id)) throw new ConflictError('An instruction has already been written from this suggestion');
  if (input.writerId) await assertCanWrite(projectId, input.writerId);

  return withTransaction(async (tx) => {
    const updated = await repo.setWriter(projectId, id, input.writerId, tx);
    if (!updated) throw new ConflictError('This suggestion can no longer be directed');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'suggestion.writer_set',
      entityType: 'suggestion',
      entityId: id,
      projectId,
      previousValue: { writerId: row.writerId },
      newValue: { writerId: updated.writerId },
      requestId: meta.requestId,
    });
    if (input.writerId) {
      await notifySuggestion(tx, { event: 'suggestion.assigned', actorUserId: actor.userId, projectId, suggestion: { id, reference: row.reference, description: row.description, recordedBy: row.recordedBy }, writerId: input.writerId });
    }
    return publicRecord(updated);
  });
}

export async function countSuggestionsByVisit(actor: AuthContext, projectId: string) {
  return repo.countBySiteVisit(projectId, await getVisibleVisibilities(actor.userId, 'suggestion:view', projectId));
}
