import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { addInstructionResponse, transitionInstruction } from '../site-instructions/index.js';
import * as repo from './instruction-records.repository.js';
import type { RecordInput } from './instruction-records.validation.js';

export interface RequestMeta {
  requestId: string;
}

/** A clock a little ahead of the server's is not "the future". */
const CLOCK_SKEW_MS = 5 * 60_000;

const TO = { acknowledge: 'acknowledged', start_work: 'in_progress', submit_work: 'submitted_for_verification' } as const;

/**
 * PLENG writes down what a contractor said or did by phone, WhatsApp or on site. It is done as the contractor, through the same code
 * the app and the email links use, so every rule (state, permission, notification) is the app's own, and it is audited as recorded
 * by the person who wrote it, with how and when. The route has already checked the recorder may issue instructions.
 */
export async function recordForContractor(recorder: AuthContext, projectId: string, instructionId: string, input: RecordInput, meta: RequestMeta, now = new Date()) {
  const facts = await repo.findInstruction(projectId, instructionId);
  if (!facts || facts.status === 'draft') throw new NotFoundError('Instruction not found');
  const rep = await repo.findContractorRep(projectId, input.contactUserId);
  if (!rep) throw new ConflictError('That person is not an active contractor representative on this project.');
  if (input.happenedAt.getTime() > now.getTime() + CLOCK_SKEW_MS) throw new ValidationError('The time cannot be in the future.');
  if (facts.issuedAt && input.happenedAt.getTime() < facts.issuedAt.getTime()) throw new ValidationError('The time cannot be before the instruction was issued.');

  const actor: AuthContext = { userId: rep.userId, organisationId: rep.organisationId, email: rep.email, fullName: rep.fullName };
  const recorded = { by: recorder.userId, byName: await repo.recorderName(recorder.userId), method: input.method, happenedAt: input.happenedAt };
  const via = { requestId: meta.requestId, channel: 'recorded' as const, recorded };

  if (input.action === 'ask_question' || input.action === 'progress' || input.action === 'decline') {
    const kind = input.action === 'ask_question' ? 'clarification_request' : input.action === 'decline' ? 'decline' : 'response';
    await addInstructionResponse(actor, projectId, instructionId, { kind, body: input.note }, via);
  } else {
    const note = input.note?.trim();
    await transitionInstruction(actor, projectId, instructionId, { to: TO[input.action], ...(note ? { comment: note } : {}) }, via);
  }
  return { done: input.action, reference: facts.reference, for: rep.fullName };
}
