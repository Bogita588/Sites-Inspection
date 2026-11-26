import { z } from 'zod';
import { RECORD_METHODS } from '../../shared/constants/database.js';

export const recordParams = z.object({ projectId: z.uuid(), instructionId: z.uuid() });

const base = {
  contactUserId: z.uuid(),
  method: z.enum(RECORD_METHODS),
  /** When the contractor said or did it. */
  happenedAt: z.coerce.date(),
};

/** What PLENG writes down for a contractor. A question, a decline, a note and finished work need words; an acknowledgement and starting work do not. */
export const recordBody = z.discriminatedUnion('action', [
  z.object({ ...base, action: z.literal('acknowledge'), note: z.string().trim().max(2000).optional() }).strict(),
  z.object({ ...base, action: z.literal('start_work'), note: z.string().trim().max(2000).optional() }).strict(),
  z.object({ ...base, action: z.literal('submit_work'), note: z.string().trim().min(3, 'Say what was reported as done').max(2000) }).strict(),
  z.object({ ...base, action: z.literal('decline'), note: z.string().trim().min(5, 'Say why the contractor declines').max(4000) }).strict(),
  z.object({ ...base, action: z.literal('ask_question'), note: z.string().trim().min(3, 'Write the question').max(4000) }).strict(),
  z.object({ ...base, action: z.literal('progress'), note: z.string().trim().min(3, 'Write what was said').max(4000) }).strict(),
]);
export type RecordInput = z.infer<typeof recordBody>;
