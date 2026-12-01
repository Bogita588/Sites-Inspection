import { describe, expect, it } from 'vitest';
import { actionsFor, audienceFor, extendedExpiry, newExpiry, pageState } from '../../src/features/guest-pages/guest-pages.rules.js';

const now = new Date('2026-12-01T09:00:00Z');
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

describe('guest page state', () => {
  it('works until it expires', () => {
    expect(pageState({ revokedAt: null, expiresAt: days(1), now })).toBe('valid');
    expect(pageState({ revokedAt: null, expiresAt: now, now })).toBe('expired');
    expect(pageState({ revokedAt: null, expiresAt: days(-1), now })).toBe('expired');
  });
  it('is withdrawn when revoked, even before it expires or after', () => {
    expect(pageState({ revokedAt: days(-1), expiresAt: days(30), now })).toBe('revoked');
    expect(pageState({ revokedAt: days(-1), expiresAt: days(-30), now })).toBe('revoked');
  });
});

describe('guest page expiry', () => {
  it('lasts 60 days from the day it is made', () => {
    expect(newExpiry(now)).toEqual(days(60));
  });
  it('extends by 60 days from today when it has already run out', () => {
    expect(extendedExpiry(days(-5), now)).toEqual(days(60));
  });
  it('extends by 60 days from its end when it is still running, so no time is lost', () => {
    expect(extendedExpiry(days(10), now)).toEqual(days(70));
  });
});

describe('who may be a guest', () => {
  it('is only the four outside parties', () => {
    expect(audienceFor('contractor_representative')).toBe('contractor');
    expect(audienceFor('client_representative')).toBe('client');
    expect(audienceFor('beneficiary_representative')).toBe('beneficiary');
    expect(audienceFor('clerk_of_works')).toBe('clerk');
  });
  it('is never PLENG staff or anyone without a role', () => {
    for (const role of ['project_manager', 'consultant', 'main_consultant', 'ict_admin', null]) expect(audienceFor(role)).toBeNull();
  });
});

describe('what a guest can do', () => {
  it('lets the contractor report work done on an instruction that is theirs to do', () => {
    for (const status of ['issued', 'acknowledged', 'in_progress', 'reopened']) expect(actionsFor('contractor', status)).toContain('report_done');
  });
  it('does not let anyone report done on a draft, closed, paused or already reported instruction', () => {
    for (const status of ['draft', 'completed', 'withdrawn', 'paused', 'submitted_for_verification', 'site_verified']) expect(actionsFor('contractor', status)).not.toContain('report_done');
  });
  it('never lets the client or beneficiary report work done', () => {
    for (const audience of ['client', 'beneficiary'] as const) expect(actionsFor(audience, 'issued')).not.toContain('report_done');
  });
});

describe('what the clerk of works can do on a page', () => {
  it('may verify, send back and add photos only on an instruction that was reported done', () => {
    expect(actionsFor('clerk', 'submitted_for_verification')).toEqual(expect.arrayContaining(['suggest', 'add_photo', 'verify', 'send_back']));
  });
  it('may only suggest on every other status', () => {
    for (const status of ['draft', 'issued', 'acknowledged', 'in_progress', 'reopened', 'site_verified', 'completed', 'withdrawn', 'paused']) expect(actionsFor('clerk', status)).toEqual(['suggest']);
  });
  it('is never offered report done, and nobody else is offered verify, send back or photos', () => {
    expect(actionsFor('clerk', 'issued')).not.toContain('report_done');
    for (const audience of ['contractor', 'client', 'beneficiary'] as const) {
      for (const action of ['verify', 'send_back', 'add_photo']) expect(actionsFor(audience, 'submitted_for_verification')).not.toContain(action);
    }
  });
});

describe('what the contractor can do besides reporting done', () => {
  it('may add files to an instruction that is theirs to do', () => {
    for (const status of ['issued', 'acknowledged', 'in_progress', 'reopened']) expect(actionsFor('contractor', status)).toContain('add_file');
  });
  it('may reply or ask a question on any instruction still in force, but not on a draft, withdrawn or completed one', () => {
    for (const status of ['issued', 'acknowledged', 'in_progress', 'reopened', 'submitted_for_verification', 'site_verified', 'paused']) expect(actionsFor('contractor', status)).toContain('reply');
    for (const status of ['draft', 'withdrawn', 'completed']) expect(actionsFor('contractor', status)).not.toContain('reply');
  });
  it('may not add files to work that was already reported done', () => {
    expect(actionsFor('contractor', 'submitted_for_verification')).not.toContain('add_file');
  });
  it('never offers the client or beneficiary files on an instruction, or a reply', () => {
    for (const audience of ['client', 'beneficiary'] as const) {
      for (const status of ['issued', 'submitted_for_verification']) {
        for (const action of ['add_file', 'add_photo', 'reply']) expect(actionsFor(audience, status)).not.toContain(action);
      }
    }
  });
});
