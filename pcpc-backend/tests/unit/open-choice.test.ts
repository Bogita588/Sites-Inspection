import { describe, expect, it } from 'vitest';
import { openChoice } from '../../src/shared/utils/open-choice.js';

const choice = openChoice(['design_change', 'follow_up']);

describe('a choice with "Other"', () => {
  it('keeps a known option as itself, however it is spelled out', () => {
    expect(choice.parse('design_change')).toBe('design_change');
    expect(choice.parse('Design change')).toBe('design_change');
    expect(choice.parse(' follow-up ')).toBe('follow_up');
  });

  it('keeps anything else as the person wrote it, with the spaces tidied', () => {
    expect(choice.parse('  Pre-handover   snag walk ')).toBe('Pre-handover snag walk');
  });

  it('refuses nothing, one letter, or more than 60 characters', () => {
    expect(choice.safeParse('').success).toBe(false);
    expect(choice.safeParse('x').success).toBe(false);
    expect(choice.safeParse('y'.repeat(61)).success).toBe(false);
  });
});
