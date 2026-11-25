import { z } from 'zod';

export const updateEmailBody = z.object({ enabled: z.boolean() });
export type UpdateEmailInput = z.infer<typeof updateEmailBody>;

/** The email sender: which service, the name shown, and who replies go to when an email names nobody. Each part may be changed on its own. */
export const updateEmailSenderBody = z
  .object({
    provider: z.enum(['google', 'mailgun']).nullable(),
    fromName: z.string().trim().max(80),
    replyToFallback: z.union([z.literal(''), z.email()]),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to change' });
export type UpdateEmailSenderInput = z.infer<typeof updateEmailSenderBody>;
