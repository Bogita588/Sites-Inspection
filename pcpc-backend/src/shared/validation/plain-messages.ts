import { z } from 'zod';

/**
 * Plain-English text for the validation rules that have no message of their own, so a person never sees "Too small: expected string to
 * have >=2 characters". A rule with its own message keeps it: this runs only for the ones that do not. Returning nothing leaves the default.
 */
export function plainMessage(issue: { code?: string; origin?: string; minimum?: unknown; maximum?: unknown; format?: string; input?: unknown }): string | undefined {
  const count = (value: unknown): string => String(typeof value === 'bigint' ? Number(value) : value);
  switch (issue.code) {
    case 'invalid_type':
      return issue.input === undefined || issue.input === null ? 'This is required.' : 'Check this value.';
    case 'too_small':
      if (issue.origin === 'string') return Number(issue.minimum) <= 1 ? 'This is required.' : `Enter at least ${count(issue.minimum)} characters.`;
      if (issue.origin === 'array' || issue.origin === 'set') return Number(issue.minimum) <= 1 ? 'Choose at least one.' : `Choose at least ${count(issue.minimum)}.`;
      return `Enter ${count(issue.minimum)} or more.`;
    case 'too_big':
      if (issue.origin === 'string') return `Use at most ${count(issue.maximum)} characters.`;
      if (issue.origin === 'array' || issue.origin === 'set') return `Choose at most ${count(issue.maximum)}.`;
      return `Enter ${count(issue.maximum)} or less.`;
    case 'invalid_format':
      if (issue.format === 'email') return 'Enter a valid email address.';
      return 'Check this value.';
    case 'invalid_value':
      return 'Choose one of the options.';
    case 'unrecognized_keys':
      return 'Check this value.';
    default:
      return undefined;
  }
}

z.config({ customError: (issue) => plainMessage(issue as Parameters<typeof plainMessage>[0]) });
