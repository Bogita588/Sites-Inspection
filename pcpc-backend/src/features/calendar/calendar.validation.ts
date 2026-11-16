import { z } from 'zod';

const day = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Use a date like 2026-11-15');

/** The most days one request may cover: a month grid is six weeks, and a little more leaves room for the padding. */
export const MAX_RANGE_DAYS = 100;

export const calendarQuery = z
  .object({ from: day, to: day, projectId: z.uuid().optional(), history: z.enum(['true', 'false']).transform((v) => v === 'true').optional() })
  .superRefine((value, context) => {
    const from = Date.parse(`${value.from}T00:00:00Z`);
    const to = Date.parse(`${value.to}T00:00:00Z`);
    if (Number.isNaN(from) || Number.isNaN(to)) return context.addIssue({ code: 'custom', path: ['from'], message: 'That is not a real date' });
    if (to < from) return context.addIssue({ code: 'custom', path: ['to'], message: '"to" must not be before "from"' });
    if ((to - from) / 86_400_000 > MAX_RANGE_DAYS) context.addIssue({ code: 'custom', path: ['to'], message: `Ask for at most ${MAX_RANGE_DAYS} days at a time` });
  });
export type CalendarQuery = z.infer<typeof calendarQuery>;
