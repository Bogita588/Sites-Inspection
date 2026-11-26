import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { incidentTotals, labourTotals, targetLines } from '../../src/features/progress/report-derive.js';
import { renderWeeklyReportPdf, type WeeklyPrint } from '../../src/features/progress/report-pdf.js';
import { readContent } from '../../src/features/progress/report-template.js';

const raw = {
  sections: {
    intro: { text: 'Extra paragraph for this week.' },
    targets: { items: [{ id: 'a', nextTarget: 95 }] },
    activities: { items: [{ id: 'a', name: 'Foundation and slab', percent: 85, previousPercent: 70, status: 'Casting of slab bay 3' }] },
    summary: { bullets: ['Slab bay 3 cast'], overallPercent: 42 },
    materials: { none: false, items: [{ material: 'Cement', unit: 'bags', quantity: 120, note: '' }] },
    qualityChecks: { none: true, bullets: [] },
    qualityAssurance: { none: true, bullets: [] },
    visitors: { none: false, items: [{ date: '2026-11-18', name: 'Jane Wanjiku', role: 'Architect', organisation: 'Studio Q' }] },
    matters: { none: true, bullets: [] },
    labour: { trades: ['Masons', 'Labourers'], days: { '2026-11-19': { counts: { Masons: 8, Labourers: 6 }, men: 11, women: 3, pwd: 1, plant: 2 } } },
    weather: { days: { '2026-11-19': { morning: 'sunny', afternoon: 'light_rain', hoursLost: 2, note: '' } } },
    ehsTraining: { none: true, items: [] },
    hazards: { none: false, items: [{ hazard: 'Open trench', control: 'Barrier and signage', status: 'open' }] },
    ppe: { items: [{ item: 'Safety helmets', state: 'compliant', note: '' }] },
    emergencyPlan: { unchanged: true, update: '' },
    incidents: { none: false, items: [{ date: '2026-11-18', category: 'near_miss', what: 'Brick fell from scaffold', action: 'Area cordoned' }] },
    meetings: { none: false, items: [{ date: '2026-11-17', subject: 'Progress meeting 6', notes: 'Roof trusses agreed' }] },
    rfis: { none: false, items: [{ date: '2026-11-18', subject: 'Door schedule clash', responded: '' }] },
    variations: { none: true, items: [] },
    equipment: { none: false, items: [{ name: 'Excavator', number: 1, work: 'Trenching', hours: 12 }] },
  },
  saved: ['targets', 'meetings', 'rfis', 'variations', 'equipment'],
};
const content = readContent(raw);
const data = (over: Partial<WeeklyPrint> = {}): WeeklyPrint => ({
  project: { name: 'Demo School', reference: 'PRJ-0001', scope: 'Construction of a two-classroom block' },
  client: { name: 'Demo Client', logo: null },
  consultant: { name: 'PLENG Limited', logo: null },
  contractorName: 'BuildCo Ltd',
  managerName: 'Pat Manager',
  preparedBy: 'Chris Clerk',
  report: { weekNumber: 3, documentNumber: 'RPT03.21.11.2026', periodStart: '2026-11-16', periodEnd: '2026-11-21', status: 'signed_off', content: raw },
  labour: labourTotals(content),
  incidents: incidentTotals(content, []),
  targets: targetLines(content, [{ sections: { targets: { items: [{ id: 'a', nextTarget: 80 }] } }, saved: ['targets'] }]),
  photos: [],
  missingPhotos: 0,
  instructionsIssued: [{ reference: 'INS-0012', title: 'Remove the loose scaffold boards', issuedAt: new Date('2026-11-17T08:00:00Z') }],
  inspectionsClosed: [{ reference: 'SV-0004', purpose: 'Routine inspection', closedAt: new Date('2026-11-18T10:00:00Z') }],
  printedOn: new Date('2026-11-22T10:00:00Z'),
  ...over,
});

function textOf(pdf: Buffer): string | null {
  try {
    const dir = mkdtempSync(join(tmpdir(), 'rpt-'));
    const file = join(dir, 'r.pdf');
    writeFileSync(file, pdf);
    return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
  } catch {
    return null;
  }
}

describe('the weekly report PDF', () => {
  it('prints a cover and the numbered chapters with the figures in them', async () => {
    const pdf = await renderWeeklyReportPdf(data());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const pages = (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBeGreaterThanOrEqual(2);
    const text = textOf(pdf);
    if (process.env['KEEP_PDF']) writeFileSync(process.env['KEEP_PDF'], pdf);
    if (text === null) return; // pdftotext is not installed here: the structure check above is all that can be said
    for (const expected of ['WEEKLY PROGRESS REPORT', 'Demo School', 'RPT03.21.11.2026', 'BuildCo Ltd', 'Pat Manager', 'Chris Clerk', 'TABLE OF CONTENTS', 'Foundation and slab', 'Overall physical progress is at 42%', 'Labour Record', 'Total Women', 'WEATHER REPORT', 'light rain', 'Health and Safety Incidents', 'Near miss', 'Near miss: 1', 'PROGRESS PHOTOGRAPHS', 'Quality', 'INS-0012', 'Remove the loose scaffold boards', 'SV-0004', 'Progress meeting 6', 'awaiting a response', 'There were no variations this week.', 'Excavator x1', 'target last week 80%', 'deviation +5%', 'Target for next']) {
      expect(text, expected).toContain(expected);
    }
  });

  it('prints the logos and the photographs one to a row with their captions', async () => {
    const logo = readFileSync(new URL('../../assets/report/wordmark.png', import.meta.url));
    const emblem = readFileSync(new URL('../../assets/report/emblem.png', import.meta.url));
    const photo = (caption: string) => ({ image: { data: emblem, width: 420, height: 420 } as never, caption });
    const pdf = await renderWeeklyReportPdf(data({ client: { name: 'Demo Client', logo: { contentType: 'image/png', data: logo } }, photos: [photo('Slab bay 3'), photo('Boundary wall'), photo('Store'), photo('Gate')], missingPhotos: 1 }));
    const pages = (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBeGreaterThanOrEqual(8); // cover, contents, five chapter pages, photographs on two pages, back page
    const text = textOf(pdf);
    if (process.env['KEEP_PDF2']) writeFileSync(process.env['KEEP_PDF2'], pdf);
    if (text === null) return;
    for (const expected of ['Slab bay 3', 'Gate', 'cannot be printed']) expect(text, expected).toContain(expected);
  });

  it('says so on a draft, and prints an empty report without failing', async () => {
    const pdf = await renderWeeklyReportPdf(data({ report: { weekNumber: 1, documentNumber: 'RPT01.21.11.2026', periodStart: '2026-11-16', periodEnd: '2026-11-21', status: 'draft', content: { sections: {}, saved: [] } }, labour: labourTotals(readContent({})), incidents: incidentTotals(readContent({}), []) }));
    const text = textOf(pdf);
    if (text) {
      expect(text).toContain('DRAFT, NOT YET SENT');
      expect(text).toContain('No activities were recorded this week.');
    } else expect(pdf.length).toBeGreaterThan(1000);
  });
});
