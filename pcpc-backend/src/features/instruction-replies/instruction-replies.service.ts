import { withTransaction } from '../../database/transaction.js';
import type { ReplyDecision, ReplyStatus } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import { can } from '../authorization/index.js';
import { notifyReply } from '../notifications/index.js';
import { getInstruction } from '../site-instructions/index.js';
import * as repo from './instruction-replies.repository.js';
import { replyStatus, routeReply } from './instruction-replies.rules.js';
import type { DecisionInput, ReplyInput } from './instruction-replies.validation.js';

export interface RequestMeta {
  requestId: string;
}

/** A reply can be made as soon as the instruction is issued, and until it is completed or withdrawn. */
const NO_REPLIES = ['draft', 'completed', 'withdrawn'];
const TYPE_WORDS: Record<string, string> = { revision: 'Revision needed', information: 'More information', cost_change: 'Cost will change', time_change: 'More time needed' };
const DECISION_WORDS: Record<string, string> = { accepted: 'Accepted', declined: 'Declined', needs_info: 'Needs more information' };

/** The replies of an instruction with who each is directed to, what they decided, and whether the viewer may answer. */
export async function listReplies(actor: AuthContext, projectId: string, instructionId: string) {
  const instruction = await getInstruction(actor, projectId, instructionId); // the same visibility as the instruction itself
  const replies = await repo.listReplies(instructionId);
  const reviews = await repo.listReviews(replies.map((reply) => reply.id));
  const manager = await can(actor.userId, 'instruction:verify', { projectId });
  return replies.map((reply) => {
    const mine = reviews.filter((review) => review.replyId === reply.id);
    const directed = mine.some((review) => review.userId === actor.userId);
    return {
      id: reply.id,
      type: reply.type,
      body: reply.body,
      amount: reply.amount,
      newDueDate: reply.newDueDate,
      status: reply.status as ReplyStatus,
      authorName: reply.authorName,
      createdAt: reply.createdAt,
      reviewers: mine.map((review) => ({ userId: review.userId, fullName: review.fullName, required: review.required, decision: review.decision, note: review.note, decidedAt: review.decidedAt })),
      canDecide: (directed || manager) && !['completed', 'withdrawn'].includes(instruction.status),
    };
  });
}

export async function addReply(actor: AuthContext, projectId: string, instructionId: string, input: ReplyInput, meta: RequestMeta) {
  const instruction = await getInstruction(actor, projectId, instructionId);
  if (!(await can(actor.userId, 'instruction:respond', { projectId }))) throw new ForbiddenError();
  if (NO_REPLIES.includes(instruction.status)) {
    throw new ConflictError(instruction.status === 'draft' ? 'This instruction has not been issued yet.' : 'This instruction is closed, so it can no longer be replied to.');
  }
  const facts = await repo.instructionFacts(projectId, instructionId);
  if (!facts) throw new NotFoundError('Instruction not found');
  const members = await repo.activeMembers(projectId);
  const reviewers = routeReply(input.type, { drafterId: facts.createdBy, instructionDisciplineKey: facts.disciplineKey, members });

  return withTransaction(async (tx) => {
    const reply = await repo.insertReply(
      { projectId, instructionId, type: input.type, body: input.body, amount: input.amount !== undefined ? input.amount.toFixed(2) : null, newDueDate: input.newDueDate ?? null, authorUserId: actor.userId },
      tx,
    );
    await repo.insertReviews(reply.id, reviewers, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.reply_added',
      entityType: 'instruction',
      entityId: instructionId,
      projectId,
      newValue: { replyId: reply.id, type: input.type, amount: reply.amount, newDueDate: reply.newDueDate, directedTo: reviewers.map((reviewer) => reviewer.userId) },
      reason: `${TYPE_WORDS[input.type]}${input.amount !== undefined ? ` (${input.amount.toFixed(2)})` : ''}${input.newDueDate ? ` (until ${input.newDueDate})` : ''}: ${input.body}`,
      requestId: meta.requestId,
    });
    // The people it is directed to are told, so it does not wait unseen.
    await notifyReply(tx, {
      event: 'instruction.reply_directed',
      actorUserId: actor.userId,
      projectId,
      recipientUserIds: reviewers.map((reviewer) => reviewer.userId),
      instruction: { id: instructionId, reference: instruction.reference, title: instruction.title },
      note: `${TYPE_WORDS[input.type]}${input.amount !== undefined ? ` (${input.amount.toFixed(2)})` : ''}${input.newDueDate ? ` (until ${input.newDueDate})` : ''}: ${input.body}`,
    });
    return { id: reply.id, status: reply.status, directedTo: reviewers.length };
  });
}

/**
 * A reviewer's answer to a reply. The people it was directed to may answer, and so may the project manager, whoever it was directed to
 * (their answer is recorded as theirs, and does not stand in for a required reviewer).
 */
export async function decide(actor: AuthContext, projectId: string, instructionId: string, replyId: string, input: DecisionInput, meta: RequestMeta) {
  const instruction = await getInstruction(actor, projectId, instructionId);
  const reply = await repo.findReply(instructionId, replyId);
  if (!reply) throw new NotFoundError('Reply not found');
  if (['completed', 'withdrawn'].includes(instruction.status)) throw new ConflictError('This instruction is closed, so its replies can no longer be answered.');
  const reviews = await repo.listReviews([replyId]);
  const directed = reviews.some((review) => review.userId === actor.userId);
  if (!directed && !(await can(actor.userId, 'instruction:verify', { projectId }))) throw new ForbiddenError('This reply was not directed to you');

  return withTransaction(async (tx) => {
    await repo.recordDecision(replyId, actor.userId, input.decision as ReplyDecision, input.note?.trim() || null, tx);
    const after = await repo.listReviews([replyId], tx);
    const status = replyStatus(after.map((review) => ({ required: review.required, decision: review.decision as ReplyDecision | null })));
    await repo.setStatus(replyId, status, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.reply_decided',
      entityType: 'instruction',
      entityId: instructionId,
      projectId,
      previousValue: { status: reply.status },
      newValue: { replyId, decision: input.decision, status },
      reason: `${DECISION_WORDS[input.decision]}${input.note?.trim() ? `: ${input.note.trim()}` : ''}`,
      requestId: meta.requestId,
    });
    // The contractor who made the reply is waiting for the answer.
    await notifyReply(tx, {
      event: 'instruction.reply_answered',
      actorUserId: actor.userId,
      projectId,
      recipientUserIds: [reply.authorUserId],
      instruction: { id: instructionId, reference: instruction.reference, title: instruction.title },
      note: `${DECISION_WORDS[input.decision]}${input.note?.trim() ? `: ${input.note.trim()}` : ''}`,
    });
    return { status };
  });
}
