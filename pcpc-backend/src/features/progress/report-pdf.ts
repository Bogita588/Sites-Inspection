/**
 * The printed weekly report of the clerk of works, drawn to follow PLENG's RPT01 template page for page: the navy cover, the contents page,
 * the logo header and page number on every page, the seven numbered chapters (chapters 1, 2, 4, 6 and 7 start a new page) and the navy back
 * page. The drawing is kept apart from the data so it can be tested without a database.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { Doc, PrintParty, PrintPhoto } from '../sim/index.js';
import { PAGE } from '../sim/index.js';
import { printable } from '../site-instructions/index.js';
import { INCIDENT_CATEGORIES, PPE_STATES, WEATHER_CHOICES, readContent, workingDays } from './report-template.js';
import type { incidentTotals, labourTotals, TargetLine } from './report-derive.js';

export interface WeeklyPrint {
  project: { name: string; reference: string; scope: string | null };
  client: PrintParty | null;
  consultant: PrintParty | null;
  contractorName: string;
  managerName: string;
  preparedBy: string;
  report: { weekNumber: number; documentNumber: string; periodStart: string; periodEnd: string; status: string; content: unknown };
  labour: ReturnType<typeof labourTotals>;
  incidents: ReturnType<typeof incidentTotals>;
  targets: TargetLine[];
  photos: PrintPhoto[];
  missingPhotos: number;
  /** What PCPC knows of the week: instructions issued and inspections closed. */
  instructionsIssued: { reference: string; title: string; issuedAt: Date }[];
  inspectionsClosed: { reference: string; purpose: string; closedAt: Date }[];
  printedOn: Date;
}

const ASSETS = fileURLToPath(new URL('../../../assets/report/', import.meta.url));
const files = new Map<string, Buffer>();
const asset = (name: string): Buffer => {
  let data = files.get(name);
  if (!data) {
    data = readFileSync(join(ASSETS, name));
    files.set(name, data);
  }
  return data;
};

const NAVY = '#151730';
const INK = '#111111';
const GREY = '#555555';
const LM = 54;
const CW = PAGE.width - LM * 2;
const TOP = 84;
const BOTTOM = 790;
const SIDE = 36;

const t = (value: unknown): string => printable(String(value ?? ''));
const slash = (iso: string): string => iso.split('-').reverse().join('/');
const longDate = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
const nairobiSlash = (value: Date): string => value.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: '2-digit', month: '2-digit', year: 'numeric' });
const label = (value: string): string => value.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? (value as Record<string, unknown>[]) : []);
const lines = (value: unknown): string[] => (Array.isArray(value) ? (value as string[]) : []);

/** PLENG's standard introduction, as it stands in the RPT01 template. */
export const STANDARD_INTRO =
  'This report provides an insight on the works carried out by the contractor on site in a duration of one week and the sum impact it has on the overall project. It entails of the preliminary checks on the quality of works carried out on site.';

interface Mark {
  level: 1 | 2 | 3;
  number: string;
  title: string;
  page: number;
}

interface PutOptions {
  font?: string;
  size?: number;
  color?: string;
  width?: number;
  align?: 'left' | 'center' | 'right';
  lineGap?: number;
}

function put(doc: Doc, value: unknown, x: number, y: number, o: PutOptions = {}): void {
  doc.font(o.font ?? 'Poppins').fontSize(o.size ?? 8.5).fillColor(o.color ?? INK);
  doc.text(t(value), x, y, { ...(o.width === undefined ? { lineBreak: false } : { width: o.width }), ...(o.align ? { align: o.align } : {}), ...(o.lineGap ? { lineGap: o.lineGap } : {}) });
}

const hline = (doc: Doc, x1: number, x2: number, y: number, width = 0.8, color = '#000000'): void => {
  doc.moveTo(x1, y).lineTo(x2, y).lineWidth(width).strokeColor(color).stroke();
};

const ensure = (doc: Doc, needed: number): void => {
  if (doc.y + needed > BOTTOM) doc.addPage();
};

function createDocument(info: { title: string; subject: string }): { doc: Doc; done: Promise<Buffer> } {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: TOP, bottom: 50, left: LM, right: LM },
    bufferPages: true,
    info: { Title: info.title, Author: 'PLENG Limited', Subject: info.subject, Creator: 'Pleng Project Control' },
  });
  doc.registerFont('Poppins', asset('Poppins-Regular.ttf'));
  doc.registerFont('Poppins-Light', asset('Poppins-Light.ttf'));
  doc.registerFont('Poppins-Medium', asset('Poppins-Medium.ttf'));
  doc.registerFont('Poppins-Bold', asset('Poppins-Bold.ttf'));
  doc.registerFont('Poppins-Italic', asset('Poppins-Italic.ttf'));
  doc.registerFont('Poppins-BoldItalic', asset('Poppins-BoldItalic.ttf'));
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  return { doc, done };
}

/** PDFKit reads a picture's size when it opens it; its type definitions leave that call out. */
const imageSize = (doc: Doc, data: Buffer): { width: number; height: number } => (doc as unknown as { openImage(source: Buffer): { width: number; height: number } }).openImage(data);

const currentPage = (doc: Doc): number => doc.bufferedPageRange().count;

/** Text and drawings placed by position must never push the page on, so the bottom margin is lifted while they are drawn. */
const free = (doc: Doc): void => {
  doc.page.margins.bottom = 0;
};

function cover(doc: Doc, data: WeeklyPrint): void {
  free(doc);
  const centre = (width: number): number => (PAGE.width - width) / 2;
  doc.rect(0, 0, PAGE.width, 402).fill(NAVY);
  doc.image(asset('emblem.png'), centre(144), 56, { width: 144 });
  doc.image(asset('wordmark-white.png'), centre(252), 214, { width: 252 });

  // The client's logo sits on a white pill, as in the template.
  doc.roundedRect(centre(275), 283, 275, 42, 9).fill('#ffffff');
  let drawn = false;
  if (data.client?.logo) {
    try {
      const image = imageSize(doc, data.client.logo.data);
      const scale = Math.min(245 / image.width, 28 / image.height);
      doc.image(data.client.logo.data, centre(image.width * scale), 290 + (28 - image.height * scale) / 2, { width: image.width * scale, height: image.height * scale });
      drawn = true;
    } catch {
      // A logo that cannot be read is replaced by the name, so the cover still prints.
    }
  }
  if (!drawn && data.client) put(doc, data.client.name, centre(275), 296, { font: 'Poppins-Bold', size: 13, color: NAVY, width: 275, align: 'center' });
  put(doc, 'WEEKLY PROGRESS REPORT', 0, 346, { font: 'Poppins-Light', size: 26, color: '#ffffff', width: PAGE.width, align: 'center' });

  put(doc, data.project.name, LM - 10, 420, { font: 'Poppins-Bold', size: 20, color: NAVY, width: PAGE.width - (LM - 10) * 2, align: 'center' });
  const nameHeight = doc.heightOfString(t(data.project.name), { width: PAGE.width - (LM - 10) * 2 });
  if (data.project.scope) put(doc, data.project.scope, LM, 424 + nameHeight + 6, { size: 9.5, color: INK, width: CW, align: 'center' });

  const prepared = `${data.preparedBy}, Clerk of Works`;
  const manager = data.managerName ? `${data.managerName}, ${data.consultant?.name ?? 'PLENG Limited'}` : (data.consultant?.name ?? 'PLENG Limited');
  const items: [string, string][] = [
    ['Week Number:', String(data.report.weekNumber)],
    ['Period:', `${longDate(data.report.periodStart)} - ${longDate(data.report.periodEnd)}`],
    ['Report Prepared By:', prepared],
    ['Document Number:', data.report.documentNumber],
    ['Main Contractor:', data.contractorName || '-'],
    ['Project Manager:', manager],
  ];
  items.forEach(([name, value], index) => {
    const y = 486 + index * 45;
    put(doc, name, SIDE, y, { font: 'Poppins-Bold', size: 11.5, color: NAVY });
    put(doc, value, SIDE, y + 19, { size: 9, color: INK });
  });
  if (data.report.status !== 'signed_off') {
    put(doc, data.report.status === 'submitted' ? 'AWAITING THE PROJECT MANAGER' : 'DRAFT, NOT YET SENT', SIDE, 486, { font: 'Poppins-Bold', size: 8, color: '#b45309', width: PAGE.width - SIDE * 2, align: 'right' });
  }

  // The navy band at the foot: QR code, telephone, email, address and the motto.
  doc.rect(0, 758, PAGE.width, PAGE.height - 758).fill(NAVY);
  doc.image(asset('qr.png'), 40, 778, { width: 47 });
  doc.image(asset('icon-phone.png'), 124, 783, { width: 18 });
  put(doc, '020 - 232 1649', 155, 779, { size: 6, color: '#ffffff' });
  put(doc, '0724 250 556', 155, 793, { size: 6, color: '#ffffff' });
  put(doc, 'pleng@pleng.net', 268, 787, { size: 6, color: '#ffffff' });
  doc.image(asset('icon-pin.png'), 392, 782, { width: 14 });
  put(doc, 'West End Park Court,', 420, 775, { size: 5.5, color: '#ffffff' });
  put(doc, 'Muthaiga North Road, Off Kiambu Rd.', 420, 784, { size: 5.5, color: '#ffffff' });
  put(doc, 'P.O. Box 24866, Nairobi - Kenya', 420, 793, { size: 5.5, color: '#ffffff' });
  put(doc, 'Quality   •   Integrity   •   Respect', 0, 815, { font: 'Poppins-Light', size: 8, color: '#ffffff', width: PAGE.width, align: 'center' });
}

function backPage(doc: Doc): void {
  doc.addPage();
  free(doc);
  doc.rect(0, 0, PAGE.width, PAGE.height).fill(NAVY);
  put(doc, 'Quality   •   Integrity   •   Respect', 0, 800, { font: 'Poppins-Light', size: 8, color: '#ffffff', width: PAGE.width, align: 'center' });
}

/** The logo header and the footer rule with the page number, on every page between the cover and the back page. */
function decorate(doc: Doc, data: WeeklyPrint): void {
  const count = doc.bufferedPageRange().count;
  for (let index = 1; index < count - 1; index += 1) {
    doc.switchToPage(index);
    free(doc);
    let left = SIDE;
    let drawn = false;
    if (data.client?.logo) {
      try {
        const image = imageSize(doc, data.client.logo.data);
        const scale = Math.min(150 / image.width, 22 / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        doc.image(data.client.logo.data, SIDE, 28 + (22 - height) / 2, { width, height });
        left = SIDE + width;
        drawn = true;
      } catch {
        // Replaced by the name below.
      }
    }
    if (!drawn && data.client) {
      put(doc, data.client.name, SIDE, 33, { font: 'Poppins-Bold', size: 10, color: NAVY });
      left = SIDE + doc.widthOfString(t(data.client.name));
    }
    doc.image(asset('emblem-small.png'), PAGE.width - SIDE - 20, 28, { width: 20 });
    doc.image(asset('wordmark.png'), PAGE.width - SIDE - 20 - 6 - 100, 31, { width: 100 });
    hline(doc, left + 8, PAGE.width - SIDE - 20 - 6 - 100 - 6, 39, 1.2, '#333333');
    hline(doc, SIDE, PAGE.width - SIDE, 810, 1.2, '#333333');
    put(doc, String(index + 1), PAGE.width - SIDE - 30, 815, { size: 7, width: 30, align: 'right' });
  }
}

function contents(doc: Doc, marks: Mark[]): void {
  doc.switchToPage(1);
  free(doc);
  put(doc, 'TABLE OF CONTENTS:', LM, 86, { font: 'Poppins-Light', size: 10.5 });
  hline(doc, LM, PAGE.width - LM, 106, 0.7, '#555555');
  put(doc, 'Chapter & Description', LM, 114, { font: 'Poppins-Bold', size: 7 });
  put(doc, 'Page', PAGE.width - LM - 40, 114, { font: 'Poppins-Bold', size: 7, width: 40, align: 'right' });
  hline(doc, LM, PAGE.width - LM, 126, 0.7, '#555555');
  const step = 14;
  const capacity = Math.floor((BOTTOM - 138) / step);
  const shown = marks.length > capacity ? marks.filter((m) => m.level < 3) : marks;
  let y = 138;
  for (const mark of shown) {
    const indent = (mark.level - 1) * 14;
    const heading = `${mark.number}${mark.level === 3 ? '' : '.'}   ${mark.level === 1 ? mark.title.toUpperCase() : mark.title}`;
    doc.font('Poppins').fontSize(7.5);
    const used = doc.widthOfString(t(heading));
    const dot = doc.widthOfString('.');
    const space = CW - indent - used - 22;
    put(doc, heading, LM + indent, y, { size: 7.5 });
    if (space > dot * 3) put(doc, '.'.repeat(Math.floor(space / dot) - 1), LM + indent + used + 4, y, { size: 7.5 });
    put(doc, String(mark.page), PAGE.width - LM - 24, y, { size: 7.5, width: 24, align: 'right' });
    y += step;
  }
}

export function drawWeeklyReport(doc: Doc, data: WeeklyPrint): void {
  const content = readContent(data.report.content);
  const s = content.sections;
  const days = workingDays(data.report.periodStart, data.report.periodEnd);
  const marks: Mark[] = [];

  const chapter = (number: number, title: string, newPage: boolean): void => {
    if (newPage) doc.addPage();
    else ensure(doc, 90);
    const y = doc.y;
    put(doc, `${number}.`, LM + 4, y, { font: 'Poppins-Bold', size: 9 });
    put(doc, title.toUpperCase(), LM + 24, y, { font: 'Poppins-Bold', size: 9 });
    hline(doc, LM, PAGE.width - LM, y + 15, 0.8);
    doc.y = y + 28;
    marks.push({ level: 1, number: String(number), title, page: currentPage(doc) });
  };
  const sub = (number: string, title: string): void => {
    ensure(doc, 70);
    const y = doc.y;
    put(doc, `${number}.`, LM + 16, y, { font: 'Poppins-Bold', size: 9 });
    put(doc, title, LM + 50, y, { font: 'Poppins-Bold', size: 9 });
    doc.y = y + 22;
    marks.push({ level: 2, number, title, page: currentPage(doc) });
  };
  const subsub = (number: string, title: string): void => {
    ensure(doc, 44);
    const y = doc.y;
    put(doc, number, LM + 4, y, { font: 'Poppins-Bold', size: 9 });
    put(doc, title, LM + 36, y, { font: 'Poppins-Bold', size: 9 });
    doc.y = y + 20;
    marks.push({ level: 3, number, title, page: currentPage(doc) });
  };
  const body = (value: string, indent = 0): void => {
    doc.font('Poppins').fontSize(10);
    const height = doc.heightOfString(t(value), { width: CW - indent, lineGap: 4 });
    ensure(doc, Math.min(height, 44));
    const y = doc.y;
    put(doc, value, LM + indent, y, { size: 10, width: CW - indent, lineGap: 4 });
    doc.y = y + height + 9;
  };
  const bullet = (value: string, indent = 20): void => {
    const width = CW - indent - 14;
    doc.font('Poppins').fontSize(10);
    const height = doc.heightOfString(t(value), { width, lineGap: 4 });
    ensure(doc, height + 3);
    const y = doc.y;
    put(doc, '•', LM + indent, y, { size: 10 });
    put(doc, value, LM + indent + 14, y, { size: 10, width, lineGap: 4 });
    doc.y = y + height + 5;
  };
  const gap = (size = 6): void => {
    doc.y += size;
  };

  cover(doc, data);
  doc.addPage(); // The contents page; it is filled in last, when the page numbers are known.

  // 1 Works progress
  doc.addPage();
  chapter(1, 'Works progress', false);
  sub('1.1', 'Introduction');
  body(STANDARD_INTRO);
  if (typeof s.intro?.['text'] === 'string' && s.intro['text']) body(s.intro['text']);
  sub('1.2', 'Physical Progress');
  const activities = list(s.activities?.['items']);
  activities.forEach((a, index) => {
    subsub(`1.2.${index + 1}`, String(a['name'] ?? ''));
    const status = typeof a['status'] === 'string' ? a['status'].trim() : '';
    if (status) bullet(status, 90);
    if (typeof a['percent'] === 'number') bullet(`Progress to date: ${a['percent']}%${typeof a['previousPercent'] === 'number' ? ` (${a['previousPercent']}% last week)` : ''}.`, 90);
  });
  if (activities.length === 0) body('No activities were recorded this week.', 16);
  subsub(`1.2.${activities.length + 1}`, 'Work Progress Summary');
  const summary = lines(s.summary?.['bullets']);
  summary.forEach((line) => bullet(line, 90));
  if (typeof s.summary?.['overallPercent'] === 'number') bullet(`Overall physical progress is at ${s.summary['overallPercent']}%.`, 90);

  if (content.saved.includes('targets')) {
    sub('1.3', 'Targets and Deviation');
    const lines = data.targets.filter((line) => line.nextTarget !== null || line.previousTarget !== null);
    if (lines.length === 0) body('No targets were set.', 16);
    for (const line of lines) {
      const parts = [
        line.previousTarget === null ? 'no target was set last week' : `target last week ${line.previousTarget}%`,
        `done ${line.percent === null ? '-' : `${line.percent}%`}`,
      ];
      if (line.deviation !== null) parts.push(`deviation ${line.deviation > 0 ? '+' : ''}${line.deviation}%`);
      bullet(`${t(line.name)}: ${parts.join(', ')}${line.nextTarget === null ? '' : `. Target for next week ${line.nextTarget}%`}.`);
    }
  }

  // 2 Material
  chapter(2, 'Material', true);
  sub('2.1', 'Material Brought to Site');
  const materials = list(s.materials?.['items']);
  if (s.materials?.['none'] === true || materials.length === 0) body('There was no delivery of material to site this week.', 16);
  else {
    body('Over the past week, there has been delivery of material into site, this comprised of:', 16);
    materials.forEach((m) => bullet(`${m['quantity']} ${t(m['unit'])} of ${t(m['material'])}${m['note'] ? ` (${t(m['note'])})` : ''}`));
  }
  for (const [number, title, key] of [['2.2', 'Quality Checks', 'qualityChecks'], ['2.3', 'Quality Assurance', 'qualityAssurance']] as const) {
    sub(number, title);
    if (s[key]?.['none'] === true || lines(s[key]?.['bullets']).length === 0) body('Nothing to report this week.', 16);
    else lines(s[key]?.['bullets']).forEach((line) => bullet(line));
  }

  // 3 Supervision activities
  chapter(3, 'Supervision Activities', false);
  sub('3.1', 'Site Instructions');
  const instructions = list(s.instructions?.['items']);
  if (data.instructionsIssued.length === 0 && instructions.length === 0) body('No site instructions were issued this week.', 16);
  if (data.instructionsIssued.length > 0) {
    body('The following site instructions were issued through Pleng Project Control this week:', 16);
    data.instructionsIssued.forEach((i) => bullet(`${t(i.reference)}: ${t(i.title)} (${nairobiSlash(i.issuedAt)})`));
  }
  if (instructions.length > 0) {
    body(data.instructionsIssued.length > 0 ? 'Other instructions given through the Clerk of Works:' : 'The following site instructions were issued through the Clerk of Works:', 16);
    instructions.forEach((i) => bullet(`${t(i['text'])} (${slash(String(i['date']))})`));
  }
  if (data.inspectionsClosed.length > 0) {
    body('The following site inspections were held and closed this week:', 16);
    data.inspectionsClosed.forEach((v) => bullet(`${t(v.reference)} (${nairobiSlash(v.closedAt)}): ${t(v.purpose)}`));
  }
  sub('3.2', 'Visitors on Site');
  const visitors = list(s.visitors?.['items']);
  if (s.visitors?.['none'] === true || visitors.length === 0) body('There were no visitors on site this week.', 16);
  else visitors.forEach((v) => bullet(`${t(v['name'])}${v['role'] || v['organisation'] ? ` (${[v['role'], v['organisation']].filter(Boolean).map(t).join(', ')})` : ''} visited the site on ${slash(String(v['date']))}.`));
  sub('3.3', 'Matters Arising');
  if (s.matters?.['none'] === true || lines(s.matters?.['bullets']).length === 0) body('There were no matters arising this week.', 16);
  else {
    body(`The following are the arising issues on site during the week ending ${slash(data.report.periodEnd)}:`, 16);
    lines(s.matters?.['bullets']).forEach((line) => bullet(line));
  }

  // The optional sections print only where the project manager switched them on and the clerk of works filled them in.
  const optional = (key: 'meetings' | 'rfis' | 'variations' | 'equipment', number: string, title: string, nothing: string, describe: (item: Record<string, unknown>) => string): void => {
    if (!content.saved.includes(key)) return;
    sub(number, title);
    const entries = list(s[key]?.['items']);
    if (s[key]?.['none'] === true || entries.length === 0) body(nothing, 16);
    else entries.forEach((entry) => bullet(describe(entry)));
  };
  optional('meetings', '3.4', 'Site Meetings', 'There were no site meetings this week.', (m) => `${slash(String(m['date']))}: ${t(m['subject'])}. ${t(m['notes'])}`);
  optional('rfis', '3.5', 'Requests for Information', 'There were no requests for information this week.', (r) => `${slash(String(r['date']))}: ${t(r['subject'])} (${r['responded'] ? `responded ${slash(String(r['responded']))}` : 'awaiting a response'})`);
  optional('variations', '3.6', 'Variations', 'There were no variations this week.', (v) => `${v['reference'] ? `${t(v['reference'])}: ` : ''}${t(v['description'])}${v['effect'] ? ` Effect: ${t(v['effect'])}` : ''}`);

  // 4 Labour and plant on site
  chapter(4, 'Labour and Plant on Site', true);
  sub('4.1', 'Labour Record');
  const trades = lines(s.labour?.['trades']);
  const recorded = (s.labour?.['days'] ?? {}) as Record<string, { counts: Record<string, number>; plant: number }>;
  if (trades.length === 0 || Object.keys(recorded).length === 0) body('No labour was recorded this week.', 16);
  else labourTable(doc, data, days, trades, recorded);
  optional('equipment', '4.2', 'Equipment on Site', 'No equipment was on site this week.', (e) => `${t(e['name'])} x${e['number']}${e['work'] ? `, ${t(e['work'])}` : ''}: ${e['hours']} ${e['hours'] === 1 ? 'hour' : 'hours'}`);
  gap(14);
  ensure(doc, 120);

  // 5 Weather report
  chapter(5, 'Weather Report', false);
  weatherTable(doc, s, days);
  hline(doc, LM, PAGE.width - LM, doc.y + 4, 0.8);
  doc.y += 14;

  // 6 Health and safety on site
  chapter(6, 'Health & Safety on Site', true);
  sub('6.1', 'EHS Training');
  const training = list(s.ehsTraining?.['items']);
  if (s.ehsTraining?.['none'] === true || training.length === 0) body('No EHS training was held this week.', 16);
  else training.forEach((x) => bullet(`${slash(String(x['date']))}: ${t(x['topic'])} (${x['trained']} ${x['trained'] === 1 ? 'person' : 'people'} trained).`));
  sub('6.2', 'Hazard Identification and Observation');
  const hazards = list(s.hazards?.['items']);
  if (s.hazards?.['none'] === true || hazards.length === 0) body('No hazards were identified this week.', 16);
  else hazards.forEach((h) => bullet(`${t(h['hazard'])}. Control measure: ${t(h['control'])}. Status: ${h['status'] === 'open' ? 'open' : 'controlled'}.`));
  sub('6.3', 'Personal Protective Equipment');
  const ppe = list(s.ppe?.['items']);
  if (ppe.length === 0) body('No protective equipment was checked this week.', 16);
  else {
    const states: Record<string, string> = { compliant: 'compliant', partly: 'partly compliant', not: 'not compliant' };
    ppe.forEach((p) => bullet(`${t(p['item'])}: ${PPE_STATES.includes(p['state'] as never) ? states[String(p['state'])] : 'not checked'}${p['note'] ? ` (${t(p['note'])})` : ''}.`));
  }
  sub('6.4', 'Emergency Preparedness and Response Plan');
  body(s.emergencyPlan?.['unchanged'] === true ? 'The emergency preparedness and response plan is unchanged.' : t(s.emergencyPlan?.['update'] ?? ''), 16);
  sub('6.5', 'Health and Safety Incidents on Site');
  const incidents = list(s.incidents?.['items']);
  if (s.incidents?.['none'] === true || incidents.length === 0) body('There were no incidents on site this week.', 16);
  else incidents.forEach((i) => bullet(`${slash(String(i['date']))}, ${label(String(i['category']))}: ${t(i['what'])}${i['action'] ? ` Action taken: ${t(i['action'])}` : ''}`));
  const toDate = INCIDENT_CATEGORIES.filter((c) => (data.incidents.toDate[c] ?? 0) > 0).map((c) => `${label(c)}: ${data.incidents.toDate[c]}`);
  body(`Incidents to date on this project: ${toDate.length ? toDate.join(', ') : 'none'}.`, 16);

  // 7 Progress photographs
  chapter(7, 'Progress Photographs', true);
  if (data.photos.length === 0 && data.missingPhotos === 0) body('No photographs were taken this week.');
  else photoTable(doc, data.photos, data.missingPhotos);

  backPage(doc);
  contents(doc, marks);
  decorate(doc, data);
}

const CELL = 16;

function labourTable(doc: Doc, data: WeeklyPrint, days: string[], trades: string[], recorded: Record<string, { counts: Record<string, number>; plant: number }>): void {
  const perDay = new Map(data.labour.perDay.map((d) => [d.date, d]));
  const nameW = 118;
  const dayW = 28;
  const sideW = 86;
  const rows = trades.length + 6; // trades, a blank row, men, women, PWDs, a blank row, TOTAL
  ensure(doc, (rows + 1) * CELL + 12);
  const x0 = LM + 2;
  const y0 = doc.y;
  const sideX = x0 + nameW + dayW * days.length;
  const box = (x: number, y: number, w: number, h: number): void => {
    doc.rect(x, y, w, h).lineWidth(0.6).strokeColor('#000000').stroke();
  };
  const cell = (x: number, y: number, w: number, value: string, o: PutOptions = {}): void => {
    put(doc, value, x + (o.align === 'center' ? 0 : 3), y + 4, { size: 8, ...o, width: o.align === 'center' ? w : w - 4, align: o.align ?? 'left' });
  };
  // Header: the day letters and two empty cells over the Plant and Visitors columns.
  box(x0, y0, nameW, CELL);
  days.forEach((d, i) => {
    box(x0 + nameW + i * dayW, y0, dayW, CELL);
    cell(x0 + nameW + i * dayW, y0, dayW, dayName(d).charAt(0), { align: 'center' });
  });
  box(sideX, y0, sideW, CELL);
  box(sideX + sideW, y0, sideW, CELL);

  const body: { name: string; style?: 'total' | 'italic'; field?: 'men' | 'women' | 'pwd' | 'total'; trade?: string }[] = [
    ...trades.map((name) => ({ name, trade: name })),
    { name: '' },
    { name: 'Total Men', style: 'italic', field: 'men' },
    { name: 'Total Women', style: 'italic', field: 'women' },
    { name: 'Total PWDs', style: 'italic', field: 'pwd' },
    { name: '' },
    { name: 'TOTAL', style: 'total', field: 'total' },
  ];
  body.forEach((line, index) => {
    const y = y0 + CELL * (index + 1);
    box(x0, y, nameW, CELL);
    cell(x0, y, nameW, line.name, { font: line.style === 'total' ? 'Poppins-Bold' : line.style === 'italic' ? 'Poppins-BoldItalic' : 'Poppins' });
    days.forEach((d, i) => {
      box(x0 + nameW + i * dayW, y, dayW, CELL);
      const record = perDay.get(d);
      let value = '';
      if (line.trade && recorded[d]) value = recorded[d]!.counts[line.trade] ? String(recorded[d]!.counts[line.trade]) : '';
      if (line.field && record) value = String(record[line.field]);
      if (value) cell(x0 + nameW + i * dayW, y, dayW, value, { align: 'center', font: line.style === 'total' ? 'Poppins-Bold' : 'Poppins' });
    });
  });
  // The Plant and Visitors columns run alongside the trades, with their totals on the TOTAL row.
  const plant = Math.max(0, ...data.labour.perDay.map((d) => d.plant));
  const visitorsCount = data.labour.visitorCount;
  const tall = CELL * (rows - 1);
  box(sideX, y0 + CELL, sideW, tall);
  box(sideX + sideW, y0 + CELL, sideW, tall);
  cell(sideX, y0 + CELL, sideW, 'Plant:');
  cell(sideX, y0 + CELL * 2, sideW, String(plant));
  cell(sideX + sideW, y0 + CELL, sideW, 'Visitors:');
  cell(sideX + sideW, y0 + CELL * 2, sideW, String(visitorsCount));
  const totalY = y0 + CELL * rows;
  box(sideX, totalY, sideW, CELL);
  box(sideX + sideW, totalY, sideW, CELL);
  cell(sideX, totalY, sideW, String(plant), { align: 'center', font: 'Poppins-Bold' });
  cell(sideX + sideW, totalY, sideW, String(visitorsCount), { align: 'center', font: 'Poppins-Bold' });
  doc.y = totalY + CELL + 8;
}

function weatherTable(doc: Doc, s: ReturnType<typeof readContent>['sections'], days: string[]): void {
  const weather = (s.weather?.['days'] ?? {}) as Record<string, { morning: string; afternoon: string; hoursLost: number; note: string }>;
  const pretty = (value: string): string => label(WEATHER_CHOICES.includes(value as never) ? value : 'other');
  const textFor = (day: string): string => {
    const w = weather[day];
    if (!w) return '-';
    const morning = pretty(w.morning);
    const afternoon = pretty(w.afternoon);
    let out = morning === afternoon ? morning : `${morning} in the morning, ${afternoon.toLowerCase()} in the afternoon`;
    if (w.hoursLost > 0) out += `; ${w.hoursLost} ${w.hoursLost === 1 ? 'hour' : 'hours'} lost`;
    if (w.note) out += `; ${w.note}`;
    return out;
  };
  const dayW = 100;
  const weatherW = CW - dayW - 40;
  ensure(doc, (days.length + 1) * CELL + 10);
  const x0 = LM + 2;
  const y0 = doc.y;
  const box = (x: number, y: number, w: number, h: number): void => {
    doc.rect(x, y, w, h).lineWidth(0.6).strokeColor('#000000').stroke();
  };
  box(x0, y0, dayW, CELL);
  box(x0 + dayW, y0, weatherW, CELL);
  put(doc, 'DAY', x0, y0 + 4, { font: 'Poppins-Bold', size: 8.5, width: dayW, align: 'center' });
  put(doc, 'WEATHER', x0 + dayW + 3, y0 + 4, { font: 'Poppins-Bold', size: 8.5 });
  let y = y0 + CELL;
  for (const day of days) {
    doc.font('Poppins').fontSize(8.5);
    const height = Math.max(CELL, doc.heightOfString(t(textFor(day)), { width: weatherW - 6 }) + 8);
    ensure(doc, height);
    if (doc.y !== y0 && y + height > BOTTOM) {
      doc.addPage();
      y = doc.y;
    }
    box(x0, y, dayW, height);
    box(x0 + dayW, y, weatherW, height);
    put(doc, dayName(day), x0, y + 4, { size: 8.5, width: dayW - 6, align: 'right' });
    put(doc, textFor(day), x0 + dayW + 3, y + 4, { size: 8.5, width: weatherW - 6 });
    y += height;
  }
  doc.y = y + 6;
}

/** One photograph to a row, with its caption in the narrow cell beside it, as in the template. */
function photoTable(doc: Doc, photos: PrintPhoto[], missing: number): void {
  const photoW = 385;
  const captionW = CW - photoW;
  const rowH = 200;
  const pad = 6;
  for (const photo of photos) {
    ensure(doc, rowH);
    const y = doc.y;
    doc.rect(LM, y, photoW, rowH).lineWidth(0.6).strokeColor('#000000').stroke();
    doc.rect(LM + photoW, y, captionW, rowH).lineWidth(0.6).strokeColor('#000000').stroke();
    const scale = Math.min((photoW - pad * 2) / photo.image.width, (rowH - pad * 2) / photo.image.height);
    const width = photo.image.width * scale;
    const height = photo.image.height * scale;
    doc.image(photo.image.data, LM + (photoW - width) / 2, y + (rowH - height) / 2, { width, height });
    if (photo.caption) {
      doc.font('Poppins').fontSize(9);
      const textHeight = doc.heightOfString(t(photo.caption), { width: captionW - 12 });
      put(doc, photo.caption, LM + photoW + 6, y + Math.max(6, (rowH - textHeight) / 2), { size: 9, width: captionW - 12 });
    }
    doc.y = y + rowH;
  }
  if (missing > 0) {
    doc.y += 6;
    ensure(doc, 24);
    put(doc, `${missing} ${missing === 1 ? 'photo' : 'photos'} in a format that cannot be printed ${missing === 1 ? 'is' : 'are'} not shown here. ${missing === 1 ? 'It is' : 'They are'} still kept with the record.`, LM, doc.y, { font: 'Poppins-Italic', size: 7.5, color: GREY, width: CW });
  }
}

export function renderWeeklyReportPdf(data: WeeklyPrint): Promise<Buffer> {
  const { doc, done } = createDocument({ title: `Weekly Progress Report ${data.report.documentNumber}`, subject: data.project.name });
  drawWeeklyReport(doc, data);
  doc.end();
  return done;
}
