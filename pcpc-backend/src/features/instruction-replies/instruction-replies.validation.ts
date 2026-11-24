import { z } from 'zod';
import { REPLY_DECISIONS, REPLY_TYPES } from '../../shared/constants/database.js';

export const instructionParams = z.object({ projectId: z.uuid(), instructionId: z.uuid() });
export const replyParams = z.object({ projectId: z.uuid(), instructionId: z.uuid(), replyId: z.uuid() });

/** A change of cost needs the amount; a request for more time needs the date it would finish. The others need only words. */
export const replyBody = z
  .object({
    type: z.enum(REPLY_TYPES),
    body: z.string().trim().min(3, 'Say what you want to tell PLENG').max(4000),
    amount: z.coerce.number().refine((value) => Number.isFinite(value) && value !== 0, 'Give the amount of the change').refine((value) => Math.abs(value) < 1e12, 'That amount is too large').optional(),
    newDueDate: z.iso.date().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.type === 'cost_change' && value.amount === undefined) context.addIssue({ code: 'custom', path: ['amount'], message: 'Give the amount of the change' });
    if (value.type === 'time_change' && !value.newDueDate) context.addIssue({ code: 'custom', path: ['newDueDate'], message: 'Give the date the work would finish' });
  });
export type ReplyInput = z.infer<typeof replyBody>;

/** A reviewer's answer. Declining or asking for more needs a reason. */
export const decisionBody = z
  .object({ decision: z.enum(REPLY_DECISIONS), note: z.string().trim().max(2000).optional() })
  .strict()
  .superRefine((value, context) => {
    if (value.decision !== 'accepted' && (value.note?.length ?? 0) < 3) context.addIssue({ code: 'custom', path: ['note'], message: 'Say why, or what is needed' });
  });
export type DecisionInput = z.infer<typeof decisionBody>;
