import { z } from 'zod';
import { ALERT_DELIVERY_MODES, ALERT_RULE_KEYS, SUMMARY_FREQUENCIES } from '../../shared/constants/database.js';

/** A person's own choices. `snoozeDays` of 0 ends a snooze early. */
export const preferencesBody = z
  .object({
    delivery: z.enum(ALERT_DELIVERY_MODES).optional(),
    summaryFrequency: z.enum(SUMMARY_FREQUENCIES).optional(),
    mutedRules: z.array(z.enum(ALERT_RULE_KEYS)).max(ALERT_RULE_KEYS.length).optional(),
    snoozeDays: z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(7)]).optional(),
  })
  .strict()
  .refine((v) => v.delivery !== undefined || v.summaryFrequency !== undefined || v.mutedRules !== undefined || v.snoozeDays !== undefined, { message: 'Nothing to change' });
export type PreferencesInput = z.infer<typeof preferencesBody>;
