import { z } from 'zod';

/** A true/false filter in a query string: ?affectsBoq=true. Anything else is rejected, never guessed. */
export const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');
