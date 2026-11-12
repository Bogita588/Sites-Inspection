import { describe, expect, it } from 'vitest';

import {
  barWidth,
  buildReportChanges,
  buildReportPayload,
  defaultPeriod,
  emptyReportForm,
  extensionDecisionProblem,
  extensionRequestProblem,
  formFromReport,
  parseDays,
  parsePercent,
  recommendationProblem,
  reportFormProblem,
  returnProblem,
  sendProblem,
  signOffProblem,
  statusNote,
  verifiedValue,
} from '@/lib/progress';
import { formatDays, formatPercent } from '@/lib/format';
import type { ApiProgressReport } from '@/types/api';

const report = (over: Partial<ApiProgressReport> = {}): ApiProgressReport => ({
  id: 'r1', projectId: 'p', reference: 'PRG-0001', authorOrganisationRole: 'contractor', periodStart: '2026-10-01', periodEnd: '2026-10-31',
  narrative: 'Substructure complete and columns cast to Level 2.', reportedPercent: 35, workItems: [{ name: 'Substructure', percent: 100 }],
  delaysConstraints: null, status: 'draft', visibility: 'contractor', verifiedPercent: null, verificationReason: null, decisionReason: null, decidedBy: null,
  decidedAt: null, submittedAt: null, createdBy: 'u1', createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z', version: 1, ...over,
});

describe('percentages typed by people', () => {
  it('reads whole numbers, decimals and a decimal comma', () => {
    expect(parsePercent('35')).toBe(35);
    expect(parsePercent(' 42.5 ')).toBe(42.5);
    expect(parsePercent('42,5')).toBe(42.5);
    expect(parsePercent('0')).toBe(0);
    expect(parsePercent('100')).toBe(100);
  });

  it('treats nothing as not given yet', () => {
    expect(parsePercent('')).toBeNull();
    expect(parsePercent('   ')).toBeNull();
  });

  it('refuses everything else', () => {
    for (const text of ['abc', '101', '-5', '12.345', '1e2', '35%', '4 5', '.5']) expect(parsePercent(text), text).toBe('invalid');
  });
});

describe('the reporting period', () => {
  it('starts as the month that contains today', () => {
    expect(defaultPeriod(new Date(2026, 10, 12))).toEqual({ start: '2026-11-01', end: '2026-11-30' });
    expect(defaultPeriod(new Date(2028, 1, 10))).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(defaultPeriod(new Date(2026, 11, 31))).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });

  it('is what a new report form begins with, otherwise empty', () => {
    expect(emptyReportForm(new Date(2026, 10, 12))).toEqual({ periodStart: '2026-11-01', periodEnd: '2026-11-30', narrative: '', percent: '', workItems: [], delays: '', files: [] });
  });
});

describe('what is wrong with a report form', () => {
  const form = () => formFromReport(report());

  it('accepts a complete form, and a bare one with only a period', () => {
    expect(reportFormProblem(form())).toBeNull();
    expect(reportFormProblem(emptyReportForm(new Date(2026, 10, 12)))).toBeNull();
  });

  it('needs a period that does not end before it starts', () => {
    expect(reportFormProblem({ ...form(), periodStart: '' })).toMatch(/which period/i);
    expect(reportFormProblem({ ...form(), periodStart: '2026-11-02', periodEnd: '2026-11-01' })).toMatch(/cannot end before it starts/i);
  });

  it('needs a real overall percentage when one is given', () => {
    expect(reportFormProblem({ ...form(), percent: '120' })).toMatch(/0 to 100/);
    expect(reportFormProblem({ ...form(), percent: 'lots' })).toMatch(/0 to 100/);
  });

  it('needs each work item that was started to be complete, and ignores rows left empty', () => {
    expect(reportFormProblem({ ...form(), workItems: [{ name: '', percent: '' }, { name: 'Roof', percent: '10' }] })).toBeNull();
    expect(reportFormProblem({ ...form(), workItems: [{ name: 'Roof', percent: '' }] })).toMatch(/each work item/i);
    expect(reportFormProblem({ ...form(), workItems: [{ name: '', percent: '40' }] })).toMatch(/each work item/i);
    expect(reportFormProblem({ ...form(), workItems: [{ name: 'Roof', percent: '140' }] })).toMatch(/each work item/i);
  });
});

describe('the request a new report becomes', () => {
  it('trims what was typed, leaves out what was not given and drops empty work item rows', () => {
    const payload = buildReportPayload({ ...emptyReportForm(new Date(2026, 10, 12)), narrative: '  Works continue as planned.  ', workItems: [{ name: ' Slab ', percent: '60' }, { name: '', percent: '' }] });
    expect(payload).toEqual({ periodStart: '2026-11-01', periodEnd: '2026-11-30', narrative: 'Works continue as planned.', workItems: [{ name: 'Slab', percent: 60 }] });
    expect(payload).not.toHaveProperty('reportedPercent');
    expect(payload).not.toHaveProperty('delaysConstraints');
  });

  it('carries the percentage and the delays when they are given', () => {
    expect(buildReportPayload({ ...emptyReportForm(new Date(2026, 10, 12)), percent: '42,5', delays: ' Rain on four days ' })).toMatchObject({ reportedPercent: 42.5, delaysConstraints: 'Rain on four days' });
  });
});

describe('what an edit sends', () => {
  it('is nothing when nothing changed, even with stray spaces', () => {
    expect(buildReportChanges(report(), formFromReport(report()))).toEqual({});
    expect(buildReportChanges(report(), { ...formFromReport(report()), narrative: `  ${report().narrative}  ` })).toEqual({});
  });

  it('is only the fields that changed', () => {
    const changes = buildReportChanges(report(), { ...formFromReport(report()), narrative: 'Columns cast to Level 3.', percent: '40' });
    expect(changes).toEqual({ narrative: 'Columns cast to Level 3.', reportedPercent: 40 });
  });

  it('clears a percentage or a detail that was emptied, by sending null', () => {
    const changes = buildReportChanges(report({ delaysConstraints: 'Rain' }), { ...formFromReport(report({ delaysConstraints: 'Rain' })), percent: '', delays: '' });
    expect(changes).toEqual({ reportedPercent: null, delaysConstraints: null });
  });

  it('sends the whole list of work items when any of them changed', () => {
    const changes = buildReportChanges(report(), { ...formFromReport(report()), workItems: [{ name: 'Substructure', percent: '100' }, { name: 'Roof', percent: '5' }] });
    expect(changes.workItems).toEqual([{ name: 'Substructure', percent: 100 }, { name: 'Roof', percent: 5 }]);
  });
});

describe('when a report may be sent', () => {
  it('needs the work described and a percentage', () => {
    expect(sendProblem(report())).toBeNull();
    expect(sendProblem(report({ narrative: 'Too short' }))).toMatch(/describe the work/i);
    expect(sendProblem(report({ narrative: '   ' }))).toMatch(/describe the work/i);
    expect(sendProblem(report({ reportedPercent: null }))).toMatch(/how far along/i);
  });
});

describe('signing a report off', () => {
  it('accepts the reported figure as it stands when the project manager types none', () => {
    expect(verifiedValue(60, '')).toBe(60);
    expect(signOffProblem({ reported: 60, verifiedText: '', reason: '' })).toBeNull();
    expect(signOffProblem({ reported: 60, verifiedText: '60', reason: '' })).toBeNull();
  });

  it('needs a reason whenever the verified figure differs', () => {
    expect(signOffProblem({ reported: 60, verifiedText: '45', reason: '' })).toMatch(/why the verified figure differs/i);
    expect(signOffProblem({ reported: 60, verifiedText: '45', reason: 'no' })).toMatch(/why the verified figure differs/i);
    expect(signOffProblem({ reported: 60, verifiedText: '45', reason: 'Level 3 is not cast yet' })).toBeNull();
    expect(signOffProblem({ reported: 60, verifiedText: '60.00', reason: '' })).toBeNull();
    // Two decimals are what is stored, so more than that is refused rather than quietly rounded.
    expect(signOffProblem({ reported: 60, verifiedText: '60.001', reason: '' })).toMatch(/0 to 100/);
  });

  it('refuses a figure that is not a percentage', () => {
    expect(verifiedValue(60, '140')).toBe('invalid');
    expect(signOffProblem({ reported: 60, verifiedText: 'lots', reason: 'x'.repeat(10) })).toMatch(/0 to 100/);
  });
});

describe('returning a report and recommending on it', () => {
  it('needs a reason to return, and a comment to query', () => {
    expect(returnProblem('')).toMatch(/what the author should correct/i);
    expect(returnProblem('Recheck the slab figure')).toBeNull();
    expect(recommendationProblem('agree', '')).toBeNull();
    expect(recommendationProblem('query', '  ')).toMatch(/what you are querying/i);
    expect(recommendationProblem('query', 'Looks high')).toBeNull();
  });
});

describe('extensions of time', () => {
  it('reads a whole number of days from 1 to 730', () => {
    expect(parseDays('30')).toBe(30);
    expect(parseDays(' 730 ')).toBe(730);
    for (const text of ['', '0', '731', '1.5', '-3', 'ten', '1000']) expect(parseDays(text), text).toBeNull();
  });

  it('needs days and a real explanation to ask', () => {
    expect(extensionRequestProblem({ daysText: '30', reason: 'Heavy rain stopped concrete works for three weeks' })).toBeNull();
    expect(extensionRequestProblem({ daysText: '', reason: 'Heavy rain stopped concrete works' })).toMatch(/whole number of days/i);
    expect(extensionRequestProblem({ daysText: '30', reason: 'Rain' })).toMatch(/explain what caused/i);
  });

  it('needs a reason to decline, or to grant a different number of days', () => {
    expect(extensionDecisionProblem({ decision: 'grant', requestedDays: 30, daysText: '', reason: '' })).toBeNull();
    expect(extensionDecisionProblem({ decision: 'grant', requestedDays: 30, daysText: '30', reason: '' })).toBeNull();
    expect(extensionDecisionProblem({ decision: 'grant', requestedDays: 30, daysText: '20', reason: '' })).toMatch(/different number of days/i);
    expect(extensionDecisionProblem({ decision: 'grant', requestedDays: 30, daysText: '20', reason: 'Only three weeks were excusable' })).toBeNull();
    expect(extensionDecisionProblem({ decision: 'grant', requestedDays: 30, daysText: 'x', reason: 'Only three weeks' })).toMatch(/whole number/i);
    expect(extensionDecisionProblem({ decision: 'decline', requestedDays: 30, daysText: '', reason: '' })).toMatch(/why the request is declined/i);
    expect(extensionDecisionProblem({ decision: 'decline', requestedDays: 30, daysText: '', reason: 'Late materials are not excused' })).toBeNull();
  });
});

describe('words and bars', () => {
  it('writes percentages and days plainly', () => {
    expect(formatPercent(35)).toBe('35%');
    expect(formatPercent(42.5)).toBe('42.5%');
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(null)).toBe('\u2013');
    expect(formatDays(1)).toBe('1 day');
    expect(formatDays(30)).toBe('30 days');
  });

  it('keeps a bar inside its track', () => {
    expect(barWidth(35)).toBe('35%');
    expect(barWidth(-4)).toBe('0%');
    expect(barWidth(140)).toBe('100%');
    expect(barWidth(null)).toBe('0%');
  });

  it('tells the author what a status means for them, and others what it means in general', () => {
    expect(statusNote(report({ status: 'draft' }), true)).toMatch(/only you can see/i);
    expect(statusNote(report({ status: 'returned', decisionReason: 'Recheck the slab' }), true)).toMatch(/sent this back: Recheck the slab/);
    expect(statusNote(report({ status: 'returned', decisionReason: 'Recheck the slab' }), false)).not.toMatch(/Recheck/);
    expect(statusNote(report({ status: 'submitted' }), true)).toMatch(/can no longer be edited/i);
    expect(statusNote(report({ status: 'signed_off' }), false)).toMatch(/locked/i);
  });
});
