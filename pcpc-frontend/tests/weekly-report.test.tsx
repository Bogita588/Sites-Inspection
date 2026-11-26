import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { WeeklyReportForm } from '@/components/weekly/WeeklyReportForm';
import { WeeklyReportView } from '@/components/weekly/WeeklyReportView';
import { dayForToday, labourProblem, sectionNote, thisWeek, workingDays } from '@/lib/weekly-report';
import type { ApiProgressReportDetail, ApiReportTemplate, SectionKey, SectionStatus } from '@/types/api';

const downloadReportPdf = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/lib/download', () => ({ downloadReportPdf }));
vi.mock('@/lib/queries', () => ({ useAttachments: () => ({ data: [] }), useUploadEvidence: () => ({ mutateAsync: vi.fn() }) }));

const KEYS: [SectionKey, string, string, boolean][] = [
  ['intro', '1.1', 'Introduction', false], ['activities', '1.2', 'Physical progress', true], ['summary', '1.3', 'Work progress summary', true], ['materials', '2.1', 'Materials brought to site', true],
  ['labour', '4.1', 'Labour record', true], ['weather', '5', 'Weather', true], ['photos', '7', 'Progress photographs', true],
];
const template: ApiReportTemplate = {
  version: 1,
  sections: KEYS.map(([key, number, title, required]) => ({ key, number, title, kind: 'x', source: 'typed', required })),
  choices: { incidentCategories: ['near_miss', 'other'], weather: ['sunny', 'cloudy'], ppeStates: ['compliant', 'partly', 'not'] },
};
const status = (over: Partial<Record<SectionKey, SectionStatus>> = {}) => Object.fromEntries(KEYS.map(([k]) => [k, over[k] ?? 'not_started'])) as Record<SectionKey, SectionStatus>;
const report = (over: Partial<ApiProgressReportDetail> = {}): ApiProgressReportDetail => ({
  id: 'r1', projectId: 'p1', reference: 'PRG-0001', authorOrganisationRole: 'client', periodStart: '2026-11-16', periodEnd: '2026-11-21', narrative: '', reportedPercent: null, workItems: [], delaysConstraints: null,
  status: 'draft', visibility: 'internal', verifiedPercent: null, verificationReason: null, decisionReason: null, decidedBy: null, decidedAt: null, submittedAt: null, createdBy: 'u1', createdAt: '', updatedAt: '', version: 3,
  templateVersion: 1, weekNumber: 3, documentNumber: 'RPT03.21.11.2026', content: { sections: {}, saved: [] }, completeness: status(), derived: { photoCount: 0, labour: { perDay: [], week: { total: 0, men: 0, women: 0, pwd: 0 }, visitorCount: 0 }, incidents: { thisWeek: {}, toDate: {} }, instructionsIssued: [], inspectionsClosed: [] },
  recommendations: [], actions: ['edit', 'submit'], ...over,
});

describe('weekly report rules', () => {
  it('lists Monday to Saturday and finds the day for the Today shortcuts', () => {
    const days = workingDays('2026-11-16', '2026-11-22');
    expect(days).toHaveLength(6);
    expect(dayForToday(days, '2026-11-19')).toBe('2026-11-19');
    expect(dayForToday(days, '2026-11-22')).toBe('2026-11-21');
    expect(dayForToday(days, '2026-11-10')).toBe('2026-11-16');
  });
  it('gives this week as Monday to Saturday', () => {
    expect(thisWeek(new Date(2026, 10, 19))).toEqual({ periodStart: '2026-11-16', periodEnd: '2026-11-21' });
    expect(thisWeek(new Date(2026, 10, 22))).toEqual({ periodStart: '2026-11-16', periodEnd: '2026-11-21' });
  });
  it('checks a day of labour the way the server does', () => {
    expect(labourProblem({ counts: { Masons: 8, Labourers: 4 }, men: 10, women: 2, pwd: 1, plant: 0 })).toBeNull();
    expect(labourProblem({ counts: { Masons: 8 }, men: 10, women: 2, pwd: 0, plant: 0 })).toMatch(/must be the same/);
    expect(labourProblem({ counts: { Masons: 2 }, men: 1, women: 1, pwd: 3, plant: 0 })).toMatch(/disabilities/);
  });
  it('describes a section in a few words', () => {
    expect(sectionNote('activities', { items: [{ percent: 10 }, { percent: null }] }, undefined)).toBe('1 of 2 activities updated');
    expect(sectionNote('matters', { none: true, bullets: [] }, undefined)).toBe('None this week');
  });
});

describe('the weekly report form', () => {
  const setup = (r = report(), save = vi.fn().mockResolvedValue(undefined), send = vi.fn()) => {
    render(<WeeklyReportForm projectId="p1" report={r} template={template} onSaveSection={save} onSend={send} onLeave={vi.fn()} today="2026-11-19" />);
    return { save, send };
  };

  it('shows the week, the document number, each section with its state, and how many are done', () => {
    setup(report({ completeness: status({ activities: 'complete', summary: 'in_progress' }) }));
    expect(screen.getByText('RPT03.21.11.2026')).toBeInTheDocument();
    expect(screen.getByText('1 of 6 sections complete')).toBeInTheDocument();
    const list = within(screen.getByRole('list', { name: 'Sections' }));
    expect(list.getByRole('button', { name: /1.2 Physical progress/ })).toHaveTextContent('Complete');
    expect(list.getByRole('button', { name: /1.3 Work progress summary/ })).toHaveTextContent('In progress');
    expect(list.getByRole('button', { name: /1.1 Introduction/ })).toHaveTextContent('Optional');
  });

  it('keeps Send disabled until every required section is complete, and says how many are left', async () => {
    const { send } = setup();
    expect(screen.getByRole('button', { name: 'Send to the PM' })).toBeDisabled();
    expect(screen.getByText('6 sections to finish before you can send.')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('lets the author send once everything required is complete', async () => {
    const all = status(Object.fromEntries(KEYS.map(([k]) => [k, 'complete'])) as Record<SectionKey, SectionStatus>);
    const { send } = setup(report({ completeness: all }));
    await userEvent.click(screen.getByRole('button', { name: 'Send to the PM' }));
    expect(send).toHaveBeenCalledOnce();
  });

  it('shows the project manager\'s reason on a returned report', () => {
    setup(report({ status: 'returned', decisionReason: 'Roof trusses were delivered on Wednesday.' }));
    expect(screen.getByRole('status')).toHaveTextContent('Roof trusses were delivered on Wednesday.');
    expect(screen.getByRole('button', { name: 'Send again' })).toBeInTheDocument();
  });

  it('opens labour on today from the Today shortcut and saves a day that adds up', async () => {
    const { save } = setup(report({ content: { sections: { labour: { trades: ['Masons', 'Labourers'], days: {} } }, saved: [] } }));
    await userEvent.click(screen.getByRole('button', { name: 'Labour today' }));
    expect(screen.getByRole('heading', { name: 'Labour record' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Thu' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.type(screen.getByLabelText('Masons'), '8');
    await userEvent.type(screen.getByLabelText('Labourers'), '4');
    await userEvent.type(screen.getByLabelText('Men'), '10');
    await userEvent.type(screen.getByLabelText('Women'), '3');
    expect(screen.getByRole('alert')).toHaveTextContent('Men plus women is 13, but the trades add up to 12');
    await userEvent.click(screen.getByRole('button', { name: 'Save section' }));
    expect(save).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText('Women'));
    await userEvent.type(screen.getByLabelText('Women'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Save section' }));
    expect(save).toHaveBeenCalledWith('labour', { trades: ['Masons', 'Labourers'], days: { '2026-11-19': { counts: { Masons: 8, Labourers: 4 }, men: 10, women: 2, pwd: 0, plant: 0 } } });
  });

  it('refuses a summary without the overall percentage, then saves it', async () => {
    const { save } = setup();
    await userEvent.click(within(screen.getByRole('list', { name: 'Sections' })).getByRole('button', { name: /1.3 Work progress summary/ }));
    await userEvent.type(screen.getByLabelText('Line 1'), 'Slab bay 3 cast');
    await userEvent.click(screen.getByRole('button', { name: 'Save section' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the overall progress');
    expect(save).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Overall physical progress/), '42');
    await userEvent.click(screen.getByRole('button', { name: 'Save section' }));
    expect(save).toHaveBeenCalledWith('summary', { bullets: ['Slab bay 3 cast'], overallPercent: 42 });
  });

  it('asks for a delivery with a unit and a quantity', async () => {
    const { save } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Add a delivery' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add a delivery' }));
    await userEvent.type(screen.getByLabelText(/^Material/), 'Cement');
    await userEvent.type(screen.getByLabelText(/^Unit/), 'bags');
    await userEvent.type(screen.getByLabelText(/^Quantity/), '120');
    await userEvent.click(screen.getByRole('button', { name: 'Save section' }));
    expect(save).toHaveBeenCalledWith('materials', { none: false, items: [{ material: 'Cement', unit: 'bags', quantity: 120, note: '' }] });
  });

  it('previews the PDF while writing', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }));
    expect(downloadReportPdf).toHaveBeenCalledWith('p1', 'r1', 'RPT03.21.11.2026');
  });

  it('keeps what was typed when a save fails', async () => {
    const { save } = setup(report(), vi.fn().mockRejectedValue(new Error('offline')));
    await userEvent.click(screen.getByRole('button', { name: 'Add a delivery' }));
    await userEvent.click(screen.getByRole('switch', { name: 'No deliveries this week' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save section' }));
    expect(save).toHaveBeenCalled();
    expect(screen.getByRole('switch', { name: 'No deliveries this week' })).toBeChecked();
  });
});

describe('the weekly report as the project manager sees it', () => {
  it('shows each section, the labour table and "none" sections', () => {
    render(<WeeklyReportView template={template} showStatus={false} report={report({
      content: { saved: [], sections: { summary: { bullets: ['Slab bay 3 cast'], overallPercent: 42 }, materials: { none: true, items: [] }, labour: { trades: ['Masons'], days: { '2026-11-19': { counts: { Masons: 8 }, men: 8, women: 0, pwd: 0, plant: 1 } } } } },
      derived: { photoCount: 2, labour: { perDay: [{ date: '2026-11-19', total: 8, men: 8, women: 0, pwd: 0, plant: 1 }], week: { total: 8, men: 8, women: 0, pwd: 0 }, visitorCount: 0 }, incidents: { thisWeek: {}, toDate: {} }, instructionsIssued: [], inspectionsClosed: [] },
    })} />);
    expect(screen.getByText('Overall physical progress: 42%')).toBeInTheDocument();
    expect(screen.getByText('No deliveries this week.')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Thu' })).toBeInTheDocument();
    expect(screen.getByText('Week: 8 men, 0 women, 0 PWD.')).toBeInTheDocument();
    expect(screen.getByText('2 photograph(s), shown under Files.')).toBeInTheDocument();
  });
});
