import { describe, expect, it } from 'vitest';
import { linkState, READ_ONLY_DAYS_AFTER_CLOSE } from '../../src/features/access-links/access-links.rules.js';
import { hashToken, looksLikeToken, newToken } from '../../src/features/access-links/access-links.token.js';

const DAY = 86_400_000;
const closedAt = new Date('2027-01-10T08:00:00Z');
const facts = (over: object = {}) => ({ revokedAt: null, instructionStatus: 'issued', instructionUpdatedAt: closedAt, now: new Date('2030-01-01T00:00:00Z'), ...over });

describe('when an email link works', () => {
  it('works for as long as the instruction is open, however old', () => {
    expect(linkState(facts())).toBe('valid');
    expect(linkState(facts({ instructionStatus: 'in_progress' }))).toBe('valid');
  });

  it('keeps working for 90 days after the instruction is closed, then expires', () => {
    for (const status of ['completed', 'withdrawn']) {
      expect(linkState(facts({ instructionStatus: status, now: new Date(closedAt.getTime() + (READ_ONLY_DAYS_AFTER_CLOSE - 1) * DAY) }))).toBe('valid');
      expect(linkState(facts({ instructionStatus: status, now: new Date(closedAt.getTime() + READ_ONLY_DAYS_AFTER_CLOSE * DAY) }))).toBe('expired');
    }
  });

  it('says withdrawn, not expired, for a link that was revoked', () => {
    expect(linkState(facts({ revokedAt: new Date(), instructionStatus: 'completed' }))).toBe('revoked');
  });
});

describe('link tokens', () => {
  it('are long, random and URL-safe, and only their hash is compared', () => {
    const a = newToken();
    expect(looksLikeToken(a)).toBe(true);
    expect(newToken()).not.toBe(a);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).not.toContain(a);
  });

  it('turns away anything that cannot be one of ours', () => {
    for (const bad of ['', 'abc', 'x'.repeat(42), 'x'.repeat(44), `${'x'.repeat(42)}!`, '../etc/passwd']) expect(looksLikeToken(bad)).toBe(false);
  });
});
