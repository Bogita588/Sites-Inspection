import { describe, expect, it } from 'vitest';

import { emergencyReasonError, mayDecideVisit, mayRequestVisit, MIN_EMERGENCY_REASON } from '@/lib/visit-rules';
import type { Membership, Session } from '@/types/api';

const as = (...permissions: string[]): Session => ({
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p', role: 'x', organisationRole: 'consultant', permissions } as Membership] },
});

describe('the reason an emergency visit needs', () => {
  it('is only asked of an emergency visit', () => {
    for (const type of ['routine', 'stage_inspection', 'follow_up'] as const) expect(emergencyReasonError(type, '')).toBeNull();
  });

  it('must be given, and must say enough', () => {
    expect(emergencyReasonError('emergency', '')).toMatch(/why this cannot wait/i);
    expect(emergencyReasonError('emergency', '   ')).toMatch(/why this cannot wait/i);
    expect(emergencyReasonError('emergency', 'too short')).toMatch(String(MIN_EMERGENCY_REASON));
    expect(emergencyReasonError('emergency', 'A crack has opened in the Level 2 beam')).toBeNull();
  });

  it('counts the real text, not the spaces around it', () => {
    expect(emergencyReasonError('emergency', `   ${'x'.repeat(MIN_EMERGENCY_REASON)}   `)).toBeNull();
    expect(emergencyReasonError('emergency', `   ${'x'.repeat(MIN_EMERGENCY_REASON - 1)}   `)).not.toBeNull();
  });
});

describe('who may request a visit', () => {
  it('is anyone who may request an ordinary or an emergency visit', () => {
    expect(mayRequestVisit(as('site_visit:request'), 'p')).toBe(true);
    expect(mayRequestVisit(as('site_visit:request_emergency'), 'p')).toBe(true);
    expect(mayRequestVisit(as('site_visit:view'), 'p')).toBe(false);
    expect(mayRequestVisit(null, 'p')).toBe(false);
  });
});

describe('who may decide a visit', () => {
  it('lets the project manager decide an emergency visit but not an ordinary one', () => {
    const pm = as('site_visit:approve_emergency');
    expect(mayDecideVisit(pm, 'p', 'emergency')).toBe(true);
    expect(mayDecideVisit(pm, 'p', 'routine')).toBe(false);
    expect(mayDecideVisit(pm, 'p', 'stage_inspection')).toBe(false);
  });

  it('lets whoever holds the ordinary approval decide any visit', () => {
    const approver = as('site_visit:approve');
    expect(mayDecideVisit(approver, 'p', 'routine')).toBe(true);
    expect(mayDecideVisit(approver, 'p', 'emergency')).toBe(true);
  });

  it('gives nothing to people with neither', () => {
    expect(mayDecideVisit(as('site_visit:view', 'site_visit:request'), 'p', 'emergency')).toBe(false);
    expect(mayDecideVisit(null, 'p', 'emergency')).toBe(false);
  });
});
