import { z } from 'zod';

/**
 * A choice that never ties anyone down: one of the known options, or, when none fits, a short text of their own ("Other"). The text is
 * stored as it is written, and shown as it is written; the known options keep their labels. The project manager can later promote a
 * text that keeps coming back to a real option, because nothing else depends on it being from the list.
 */
export function openChoice(known: readonly string[]) {
  return z
    .string()
    .trim()
    .min(2, 'Say what it is')
    .max(60, 'Keep it to 60 characters')
    .transform((value) => {
      const squeezed = value.replace(/\s+/g, ' ');
      // "Design change" typed out in full is the known option, not a second spelling of it.
      const key = squeezed.toLowerCase().replace(/[\s-]+/g, '_');
      return known.includes(key) ? key : squeezed;
    });
}
