import { describe, expect, it } from 'vitest';

import { canAskNext, nextRequestSuggestion, periodFor, requestProblem, sortRequests } from '@/lib/report-requests';

const base = { requestedFromRole: 'contractor_representative' as const, periodStart: '2026-11-02', periodEnd: '2026-11-08', dueDate: '2026-11-10' };

describe('asking for the next report', () => {
  it('suggests the following week, with the same time to send it', () => {
    expect(nextRequestSuggestion({ ...base, kind: 'weekly' })).toEqual({ kind: 'weekly', periodStart: '2026-11-09', periodEnd: '2026-11-15', dueDate: '2026-11-17' });
  });
  it('suggests the following two weeks after a biweekly report', () => {
    expect(nextRequestSuggestion({ ...base, kind: 'biweekly', periodStart: '2026-11-02', periodEnd: '2026-11-15', dueDate: '2026-11-17' })).toEqual({ kind: 'biweekly', periodStart: '2026-11-16', periodEnd: '2026-11-29', dueDate: '2026-12-01' });
  });
  it('suggests the whole next month after a monthly report, whatever its length', () => {
    expect(nextRequestSuggestion({ ...base, kind: 'monthly', periodStart: '2026-01-01', periodEnd: '2026-01-31', dueDate: '2026-02-05' })).toEqual({ kind: 'monthly', periodStart: '2026-02-01', periodEnd: '2026-02-28', dueDate: '2026-03-05' });
    expect(nextRequestSuggestion({ ...base, kind: 'monthly', periodStart: '2026-12-01', periodEnd: '2026-12-31', dueDate: '2027-01-05' })?.periodEnd).toBe('2027-01-31');
  });
  it('suggests nothing after a special report, which has no pattern', () => {
    expect(nextRequestSuggestion({ ...base, kind: 'special' })).toBeNull();
  });
  it('offers "the next one" only after a request that was answered or skipped, and not for a special report', () => {
    expect(canAskNext({ status: 'submitted', kind: 'weekly' })).toBe(true);
    expect(canAskNext({ status: 'skipped', kind: 'monthly' })).toBe(true);
    expect(canAskNext({ status: 'open', kind: 'weekly' })).toBe(false);
    expect(canAskNext({ status: 'cancelled', kind: 'weekly' })).toBe(false);
    expect(canAskNext({ status: 'submitted', kind: 'special' })).toBe(false);
  });
});

describe('the usual period for each kind', () => {
  const wednesday = new Date(2026, 10, 18); // Wed 18 Nov 2026
  it('is the last whole week, Monday to Sunday', () => {
    expect(periodFor('weekly', wednesday)).toEqual({ periodStart: '2026-11-09', periodEnd: '2026-11-15', dueDate: '2026-11-17' });
  });
  it('is the two whole weeks before this one for biweekly', () => {
    expect(periodFor('biweekly', wednesday)).toEqual({ periodStart: '2026-11-02', periodEnd: '2026-11-15', dueDate: '2026-11-17' });
  });
  it('is the last whole month for monthly', () => {
    expect(periodFor('monthly', wednesday)).toEqual({ periodStart: '2026-10-01', periodEnd: '2026-10-31', dueDate: '2026-11-05' });
  });
  it('on a Sunday still means the week that ended the Sunday before', () => {
    expect(periodFor('weekly', new Date(2026, 10, 15)).periodEnd).toBe('2026-11-08');
  });
});

describe('a request form', () => {
  it('needs a period that does not end before it starts, and a due date', () => {
    expect(requestProblem({ periodStart: '2026-11-09', periodEnd: '2026-11-15', dueDate: '2026-11-17' })).toBeNull();
    expect(requestProblem({ periodStart: '2026-11-15', periodEnd: '2026-11-09', dueDate: '2026-11-17' })).toMatch(/cannot end before/);
    expect(requestProblem({ periodStart: '2026-11-09', periodEnd: '2026-11-15', dueDate: '' })).toMatch(/due/);
  });
});

describe('listing requests', () => {
  it('puts open ones first, the earliest due at the top, then the rest newest first', () => {
    const r = (id: string, status: 'open' | 'submitted', dueDate: string) => ({ id, status, dueDate, createdAt: dueDate });
    expect(sortRequests([r('a', 'submitted', '2026-11-30'), r('b', 'open', '2026-11-20'), r('c', 'open', '2026-11-10'), r('d', 'submitted', '2026-11-12')]).map((x) => x.id)).toEqual(['c', 'b', 'a', 'd']);
  });
});
