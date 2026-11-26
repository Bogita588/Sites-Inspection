import { z } from 'zod';

export const tokenParams = z.object({ token: z.string().min(1).max(200) });
export const instructionLinkParams = z.object({ projectId: z.uuid(), instructionId: z.uuid() });
export const contactLinkParams = z.object({ projectId: z.uuid(), instructionId: z.uuid(), userId: z.uuid() });
export const attachmentParams = z.object({ token: z.string().min(1).max(200), attachmentId: z.uuid() });
export const codeBody = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'The code is six digits') });
export const actionBody = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['acknowledge', 'start_work']), note: z.string().trim().max(2000).optional() }),
  z.object({ action: z.literal('submit_work'), note: z.string().trim().min(3, 'Say what was done').max(2000) }),
  z.object({ action: z.enum(['ask_question', 'respond']), text: z.string().trim().min(1, 'Write something first').max(5000) }),
]);
