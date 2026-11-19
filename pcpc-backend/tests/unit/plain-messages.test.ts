import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import '../../src/shared/validation/plain-messages.js';

const first = (schema: z.ZodType, value: unknown): string => {
  const result = schema.safeParse(value);
  return result.success ? 'ok' : (result.error.issues[0]?.message ?? '');
};

describe('plain validation messages', () => {
  it('say what is wrong in plain words, with no Zod wording', () => {
    expect(first(z.string().min(2), 'a')).toBe('Enter at least 2 characters.');
    expect(first(z.string().min(1), '')).toBe('This is required.');
    expect(first(z.string().max(5), 'abcdef')).toBe('Use at most 5 characters.');
    expect(first(z.object({ name: z.string() }), {})).toBe('This is required.');
    expect(first(z.object({ name: z.string() }), { name: 4 })).toBe('Check this value.');
    expect(first(z.string().email(), 'nope')).toBe('Enter a valid email address.');
    expect(first(z.enum(['a', 'b']), 'c')).toBe('Choose one of the options.');
    expect(first(z.array(z.string()).min(1), [])).toBe('Choose at least one.');
    expect(first(z.array(z.string()).max(2), ['a', 'b', 'c'])).toBe('Choose at most 2.');
    expect(first(z.number().min(3), 1)).toBe('Enter 3 or more.');
  });

  it('leaves a rule that has its own message alone', () => {
    expect(first(z.string().min(6, 'Use at least 6 characters for the password.'), 'abc')).toBe('Use at least 6 characters for the password.');
  });
});
