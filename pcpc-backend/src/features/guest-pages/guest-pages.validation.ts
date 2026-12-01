import { z } from 'zod';

export const tokenParams = z.object({ token: z.string().min(1).max(200) });
export const visitParams = z.object({ projectId: z.uuid(), visitId: z.uuid() });
export const pageParams = z.object({ projectId: z.uuid(), pageId: z.uuid() });
export const createBody = z.object({ recipientUserId: z.uuid() });
export const codeBody = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'The code is six digits') });
export const actionBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('report_done'), instructionId: z.uuid(), note: z.string().trim().min(3, 'Say what was done').max(2000) }),
  z.object({ action: z.literal('verify'), instructionId: z.uuid(), note: z.string().trim().min(5, 'Say what you checked on site').max(2000) }),
  z.object({ action: z.literal('send_back'), instructionId: z.uuid(), note: z.string().trim().min(5, 'Say what must be corrected').max(2000) }),
  z.object({ action: z.literal('reply'), instructionId: z.uuid(), kind: z.enum(['response', 'question']), text: z.string().trim().min(3, 'Write your message first').max(5000) }),
  z.object({ action: z.literal('suggest'), description: z.string().trim().min(3, 'Write your suggestion first').max(5000), locationText: z.string().trim().max(500).optional() }),
]);
export const fileParams = z.object({ token: z.string().min(1).max(200), attachmentId: z.uuid() });
// The file itself is checked by the app's own upload rules (types, sizes); this only says where it goes: one instruction, or one of the
// guest's own suggestions.
export const fileBody = z
  .object({
    instructionId: z.uuid().optional(),
    suggestionId: z.uuid().optional(),
    filename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(1).max(120),
    sizeBytes: z.number().int().positive(),
    clientId: z.string().trim().min(8).max(64).optional(),
    caption: z.string().trim().min(1).max(120).optional(),
  })
  .refine((body) => Number(Boolean(body.instructionId)) + Number(Boolean(body.suggestionId)) === 1, { message: 'Say which instruction or suggestion the file is for' });
export type FileInput = z.infer<typeof fileBody>;
export type ActionInput = z.infer<typeof actionBody>;
