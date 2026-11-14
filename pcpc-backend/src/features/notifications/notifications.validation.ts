import { z } from 'zod';

export const inboxQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type InboxQuery = z.infer<typeof inboxQuery>;

export const notificationParams = z.object({ notificationId: z.uuid() });
