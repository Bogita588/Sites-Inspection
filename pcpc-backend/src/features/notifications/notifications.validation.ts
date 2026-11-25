import { z } from 'zod';
import { NOTIFICATION_CATEGORIES, THREAD_MODES } from '../../shared/constants/database.js';

export const inboxQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type InboxQuery = z.infer<typeof inboxQuery>;

export const notificationParams = z.object({ notificationId: z.uuid() });

export const preferenceParams = z.object({ category: z.enum(NOTIFICATION_CATEGORIES) });
export const preferenceBody = z.object({ emailEnabled: z.boolean() }).strict();
export type PreferenceBody = z.infer<typeof preferenceBody>;

/** How the person's project emails are grouped in their mail app. */
export const emailPreferencesBody = z.object({ threadMode: z.enum(THREAD_MODES) }).strict();
export type EmailPreferencesBody = z.infer<typeof emailPreferencesBody>;
