import { z } from 'zod';

export const updateEmailBody = z.object({ enabled: z.boolean() });
export type UpdateEmailInput = z.infer<typeof updateEmailBody>;
