import PDFDocument from 'pdfkit';
import { PLENG_CONTACT_LINES, printable, type TimelineEvent } from '../site-instructions/index.js';
import { drawPlengEmblem } from '../../shared/pdf/pleng-emblem.js';
import type { PdfImage } from '../attachments/index.js';

/**
 * The printed page of the Site Instruction Manual: one inspection with everything recorded on it. Observations and instructions come in the
 * order they were written, each with its photos; an instruction carries its history underneath (issued, amended with before and after,
 * questions and answers, verification), and the scanned pages of the paper manual follow, one to a page. The drawing is kept apart from the
 * data so that the whole book can later be drawn from the same pieces.
 *
 * The look follows the app: navy for the letterhead and references, sky blue for titles and headings, green for what is done and amber for
 * what is waiting. Standard PDF fonts only, so a page prints the same everywhere.
 */

export interface PrintParty {
  name: string;
  logo: { contentType: string; data: Buffer } | null;
}
export interface PrintPhoto {
  image: PdfImage;
  caption: string | null;
}
export interface PrintScan {
  label: string;
  detail: string | null;
  photo: PdfImage | null;
}
/** Who did something, by real name: "Written by", "Issued by", "Suggested by" ... with the date. Printed one to a line. */
export interface PrintPerson {
  label: string;
  name: string;
  detail: string;
}
export interface PrintObservation {
  reference: string;
  description: string;
  meta: string;
  people: PrintPerson[];
  photos: PrintPhoto[];
  missingPhotos: number;
}
export interface PrintInstruction {
  reference: string;
  title: string;
  body: string;
  meta: string;
  people: PrintPerson[];
  status: string;
  photos: PrintPhoto[];
  missingPhotos: number;
  history: TimelineEvent[];
}
export interface PrintSuggestion {
  reference: string;
  description: string;
  meta: string;
  people: PrintPerson[];
  photos: PrintPhoto[];
  missingPhotos: number;
}
export interface PrintPage {
  project: { name: string; reference: string; beneficiary: string | null };
  client: PrintParty | null;
  consultant: PrintParty | null;
  visit: { reference: string; title: string; rows: [string, string][] };
  inspectionPhotos: PrintPhoto[];
  inspectionMissingPhotos: number;
  observations: PrintObservation[];
  instructions: PrintInstruction[];
  suggestions: PrintSuggestion[];
  scans: PrintScan[];
  printedOn: Date;
}

export const PAGE = { width: 595.28, height: 841.89 };
export const MARGIN = 42;
export const CONTENT = PAGE.width - MARGIN * 2;
export const FOOTER_TOP = PAGE.height - 58;
const INK = '#111827';
const MUTED = '#4b5563';
const RULE = '#9ca3af';
const SOFT = '#e5e7eb';
// The app's palette: the logo's navy, sky blue for titles, green for done, amber for waiting.
const NAVY = '#1b2a6b';
const SKY = '#0b7fc0';
const SKY_SOFT = '#e0f1fb';
const GREEN = '#15803d';
const GREEN_SOFT = '#dcfce7';
const AMBER = '#b45309';
const AMBER_SOFT = '#fef3c7';
const GREY_SOFT = '#f3f4f6';
const TEAL = '#0f766e';
const PANEL = '#f3f8fd';
const PANEL_EDGE = '#cfe3f3';
const text = (value: string): string => printable(value);

export const nairobiDate = (value: Date): string => value.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'long', year: 'numeric' });
const nairobiDateTime = (value: Date): string =>
  value.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export type Doc = InstanceType<typeof PDFDocument>;

export function newDocument(info: { title: string; subject: string }): { doc: Doc; done: Promise<Buffer> } {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: 70, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: { Title: info.title, Author: 'PLENG Limited', Subject: info.subject, Creator: 'Pleng Project Control' },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  return { doc, done };
}

export const room = (doc: Doc, needed: number): void => {
  if (doc.y + needed > FOOTER_TOP - 6) doc.addPage();
};

export function letterhead(doc: Doc, page: Pick<PrintPage, 'client' | 'consultant'>, title: string): void {
  const box = { width: 170, height: 54 };
  const party = (who: PrintParty | null, x: number, align: 'left' | 'right') => {
    if (!who) return;
    if (who.logo) {
      try {
        doc.image(who.logo.data, x, MARGIN, { fit: [box.width, box.height], ...(align === 'right' ? { align: 'right' as const } : {}), valign: 'center' });
        return;
      } catch {
        // A logo that cannot be read is replaced by the name, so the page still prints.
      }
    }
    doc.font('Helvetica-Bold').fontSize(12).fillColor(NAVY).text(text(who.name), x, MARGIN + 18, { width: box.width, align });
  };
  party(page.consultant, MARGIN, 'left');
  party(page.client, PAGE.width - MARGIN - box.width, 'right');
  // PLENG's own emblem, top and centre, between the two organisations: the page comes from PLENG's system.
  drawPlengEmblem(doc, PAGE.width, MARGIN);
  // A navy rule with a short sky-blue stroke across its middle, then the title.
  doc.moveTo(MARGIN, MARGIN + 64).lineTo(PAGE.width - MARGIN, MARGIN + 64).lineWidth(1.4).strokeColor(NAVY).stroke();
  doc.moveTo(PAGE.width / 2 - 36, MARGIN + 64).lineTo(PAGE.width / 2 + 36, MARGIN + 64).lineWidth(3).strokeColor(SKY).stroke();
  doc.font('Helvetica-Bold').fontSize(12).fillColor(NAVY).text(title, MARGIN, MARGIN + 76, { width: CONTENT, align: 'center', characterSpacing: 1.6 });
  doc.y = MARGIN + 100;
}

/** A plain labelled row. Kept for the pages that still list facts one under another. */
export function row(doc: Doc, label: string, value: string, labelWidth = 150): void {
  const height = doc.font('Helvetica').fontSize(10.5).heightOfString(text(value) || '-', { width: CONTENT - labelWidth });
  room(doc, height + 8);
  const y = doc.y;
  doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED).text(label.toUpperCase(), MARGIN, y + 1, { width: labelWidth - 8 });
  doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(text(value) || '-', MARGIN + labelWidth, y, { width: CONTENT - labelWidth });
  doc.y = y + Math.max(height, 13) + 5;
  doc.moveTo(MARGIN, doc.y - 2).lineTo(PAGE.width - MARGIN, doc.y - 2).lineWidth(0.4).strokeColor('#d1d5db').stroke();
}

/** The inspection's facts in a shaded panel, two to a row, so the top of the page is read at a glance. */
function factsPanel(doc: Doc, pairs: [string, string][]): void {
  if (pairs.length === 0) return;
  const pad = 12;
  const gap = 18;
  const cell = (CONTENT - pad * 2 - gap) / 2;
  const lines: { left: [string, string]; right: [string, string] | null; height: number }[] = [];
  for (let index = 0; index < pairs.length; index += 2) {
    const left = pairs[index] as [string, string];
    const right = (pairs[index + 1] as [string, string] | undefined) ?? null;
    const measure = (pair: [string, string] | null): number => (pair ? 11 + doc.font('Helvetica-Bold').fontSize(10.5).heightOfString(text(pair[1]) || '-', { width: cell }) : 0);
    lines.push({ left, right, height: Math.max(measure(left), measure(right)) + 9 });
  }
  const total = lines.reduce((sum, line) => sum + line.height, 0) + pad * 2 - 9;
  room(doc, total + 6);
  const top = doc.y;
  doc.lineWidth(0.8).roundedRect(MARGIN, top, CONTENT, total, 6).fillAndStroke(PANEL, PANEL_EDGE);
  let y = top + pad;
  for (const line of lines) {
    const place = (pair: [string, string] | null, x: number) => {
      if (!pair) return;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(SKY).text(text(pair[0]).toUpperCase(), x, y, { width: cell, characterSpacing: 0.6, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(INK).text(text(pair[1]) || '-', x, y + 11, { width: cell });
    };
    place(line.left, MARGIN + pad);
    place(line.right, MARGIN + pad + cell + gap);
    y += line.height;
  }
  doc.y = top + total + 8;
}

export function sectionTitle(doc: Doc, label: string, count?: number): void {
  room(doc, 60);
  doc.moveDown(0.9);
  const y = doc.y;
  doc.rect(MARGIN, y, 4, 20).fill(SKY);
  doc.font('Helvetica-Bold').fontSize(13).fillColor(SKY).text(text(label).toUpperCase(), MARGIN + 12, y + 3, { width: CONTENT - 70, characterSpacing: 0.8, lineBreak: false });
  if (count !== undefined) {
    const shown = String(count);
    const width = Math.max(22, doc.font('Helvetica-Bold').fontSize(9).widthOfString(shown) + 14);
    doc.roundedRect(PAGE.width - MARGIN - width, y + 2, width, 16, 8).fill(SKY_SOFT);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(SKY).text(shown, PAGE.width - MARGIN - width, y + 6, { width, align: 'center', lineBreak: false });
  }
  doc.moveTo(MARGIN, y + 24).lineTo(PAGE.width - MARGIN, y + 24).lineWidth(0.6).strokeColor(SKY_SOFT).stroke();
  doc.y = y + 32;
}

/** Photos two to a row, each whole inside its cell whatever its shape, with its caption underneath. */
export function photoGrid(doc: Doc, photos: PrintPhoto[], missing: number): void {
  const gap = 12;
  const cell = (CONTENT - gap) / 2;
  const maxHeight = 210;
  for (let index = 0; index < photos.length; index += 2) {
    const pair = photos.slice(index, index + 2);
    const drawn = pair.map((photo) => {
      const scale = Math.min(cell / photo.image.width, maxHeight / photo.image.height);
      const caption = photo.caption ? text(photo.caption) : '';
      const captionHeight = caption ? doc.font('Helvetica').fontSize(8.5).heightOfString(caption, { width: cell }) + 3 : 0;
      return { photo, width: photo.image.width * scale, height: photo.image.height * scale, caption, captionHeight };
    });
    const rowHeight = Math.max(...drawn.map((item) => item.height + item.captionHeight)) + 8;
    room(doc, rowHeight);
    const y = doc.y;
    drawn.forEach((item, column) => {
      const x = MARGIN + column * (cell + gap);
      doc.image(item.photo.image.data, x, y, { width: item.width, height: item.height });
      doc.rect(x, y, item.width, item.height).lineWidth(0.4).strokeColor(RULE).stroke();
      if (item.caption) doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(item.caption, x, y + item.height + 3, { width: cell });
    });
    doc.y = y + rowHeight;
  }
  if (missing > 0) {
    room(doc, 14);
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(MUTED).text(`${missing} ${missing === 1 ? 'photo' : 'photos'} in a format that cannot be printed ${missing === 1 ? 'is' : 'are'} not shown here. ${missing === 1 ? 'It is' : 'They are'} still kept with the record.`, MARGIN, doc.y, { width: CONTENT });
    doc.moveDown(0.4);
  }
}

export function paragraph(doc: Doc, body: string, options: { size?: number; color?: string; indent?: number } = {}): void {
  const indent = options.indent ?? 0;
  doc.font('Helvetica').fontSize(options.size ?? 10.5).fillColor(options.color ?? INK);
  const height = doc.heightOfString(text(body), { width: CONTENT - indent, lineGap: 2 });
  room(doc, Math.min(height, 60));
  doc.text(text(body), MARGIN + indent, doc.y, { width: CONTENT - indent, lineGap: 2 });
}

type Tone = { ink: string; soft: string };
const TONES: Record<'done' | 'waiting' | 'active' | 'quiet', Tone> = {
  done: { ink: GREEN, soft: GREEN_SOFT },
  waiting: { ink: AMBER, soft: AMBER_SOFT },
  active: { ink: SKY, soft: SKY_SOFT },
  quiet: { ink: MUTED, soft: GREY_SOFT },
};

/** Green for finished, sky blue for handed over and being checked, amber for work still to do, grey for the rest. */
function statusTone(status: string): Tone {
  const label = status.toLowerCase();
  if (/verified|completed|approved/.test(label)) return TONES.done;
  if (/submitted|awaiting|waiting/.test(label)) return TONES.active;
  if (/issued|progress|acknowledged|reopened/.test(label)) return TONES.waiting;
  return TONES.quiet;
}

function pill(doc: Doc, x: number, y: number, label: string, tone: Tone): number {
  const shown = text(label).toUpperCase();
  doc.font('Helvetica-Bold').fontSize(7.5);
  const width = doc.widthOfString(shown, { characterSpacing: 0.5 }) + 14;
  doc.roundedRect(x, y, width, 14, 7).fill(tone.soft);
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(tone.ink).text(shown, x, y + 3.6, { width, align: 'center', characterSpacing: 0.5, lineBreak: false });
  return width;
}

/**
 * The head of one entry: its reference with a coloured status label, its title, the facts (for whom, due when) and, one to a line, who did
 * what by real name. A coloured bar down the left edge tells the kinds of entry apart at a glance.
 */
function entryHeader(doc: Doc, entry: { reference: string; status?: string; title?: string; meta?: string; people: PrintPerson[]; accent: string }): void {
  room(doc, 96);
  const top = doc.y;
  const x = MARGIN + 12;
  const width = CONTENT - 12;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(NAVY).text(text(entry.reference), x, top, { lineBreak: false });
  if (entry.status) pill(doc, x + doc.widthOfString(text(entry.reference)) + 10, top - 1.5, entry.status, statusTone(entry.status));
  doc.y = top + 17;
  if (entry.title) doc.font('Helvetica-Bold').fontSize(13).fillColor(INK).text(text(entry.title), x, doc.y, { width });
  if (entry.meta) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(text(entry.meta), x, doc.y + 1, { width });
  if (entry.people.length > 0) doc.y += 2;
  for (const person of entry.people) {
    doc.font('Helvetica').fontSize(9.5).fillColor(MUTED).text(`${text(person.label)} `, x, doc.y, { continued: true });
    doc.font('Helvetica-Bold').fillColor(INK).text(text(person.name), { continued: true });
    doc.font('Helvetica').fillColor(MUTED).text(`   ${text(person.detail)}`, { width });
  }
  const bottom = doc.y;
  doc.rect(MARGIN, top - 1, 3.5, bottom - top + 2).fill(entry.accent);
  doc.y = bottom + 6;
}

function history(doc: Doc, events: TimelineEvent[]): void {
  if (events.length === 0) return;
  room(doc, 40);
  doc.moveDown(0.5);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(SKY).text('HISTORY', MARGIN + 12, doc.y, { width: CONTENT - 12, characterSpacing: 0.8 });
  doc.moveDown(0.3);
  for (const event of events) {
    room(doc, 30);
    const y = doc.y;
    doc.circle(MARGIN + 16, y + 5, 2.4).fill(SKY);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(INK).text(`${text(event.label)}`, MARGIN + 26, y, { width: CONTENT - 26, continued: true });
    doc.font('Helvetica').fillColor(MUTED).text(`   ${nairobiDateTime(event.at)}  |  ${text(event.who)}`);
    if (event.note) paragraph(doc, event.note, { size: 9.5, indent: 26 });
    for (const change of event.changes) {
      paragraph(doc, `${change.field}: was "${change.before}", now "${change.after}"`, { size: 9, color: MUTED, indent: 26 });
    }
    doc.y += 3;
  }
}

/** Draws one inspection's page(s) on the document, starting on a fresh page. */
export function drawInspection(doc: Doc, page: PrintPage, options: { title?: string } = {}): void {
  letterhead(doc, page, options.title ?? 'SITE INSTRUCTION MANUAL');

  // The inspection by name, big, then its facts in a panel.
  doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED).text(text(page.visit.reference), MARGIN, doc.y + 4, { width: CONTENT, characterSpacing: 0.8 });
  doc.font('Helvetica-Bold').fontSize(19).fillColor(SKY).text(text(page.visit.title), MARGIN, doc.y + 1, { width: CONTENT });
  doc.moveDown(0.6);
  const facts: [string, string][] = [['Project', `${page.project.name} (${page.project.reference})`]];
  if (page.project.beneficiary) facts.push(['Beneficiary', page.project.beneficiary]);
  facts.push(...page.visit.rows);
  factsPanel(doc, facts);

  if (page.inspectionPhotos.length > 0 || page.inspectionMissingPhotos > 0) {
    sectionTitle(doc, 'Photos of the inspection');
    photoGrid(doc, page.inspectionPhotos, page.inspectionMissingPhotos);
  }

  sectionTitle(doc, 'Observations', page.observations.length);
  if (page.observations.length === 0) paragraph(doc, 'No observations were recorded on this inspection.', { color: MUTED });
  for (const observation of page.observations) {
    entryHeader(doc, { reference: observation.reference, meta: observation.meta, people: observation.people, accent: RULE });
    paragraph(doc, observation.description, { indent: 12 });
    doc.moveDown(0.3);
    photoGrid(doc, observation.photos, observation.missingPhotos);
    doc.moveDown(0.5);
  }

  sectionTitle(doc, 'Instructions', page.instructions.length);
  if (page.instructions.length === 0) paragraph(doc, 'No instructions were written on this inspection.', { color: MUTED });
  for (const instruction of page.instructions) {
    entryHeader(doc, { reference: instruction.reference, status: instruction.status, title: instruction.title, meta: instruction.meta, people: instruction.people, accent: NAVY });
    paragraph(doc, instruction.body, { indent: 12 });
    doc.moveDown(0.3);
    photoGrid(doc, instruction.photos, instruction.missingPhotos);
    history(doc, instruction.history);
    doc.moveDown(0.6);
    doc.moveTo(MARGIN, doc.y).lineTo(PAGE.width - MARGIN, doc.y).lineWidth(0.4).strokeColor(SOFT).stroke();
    doc.moveDown(0.5);
  }

  if (page.suggestions.length > 0) {
    sectionTitle(doc, 'Suggestions', page.suggestions.length);
    for (const suggestion of page.suggestions) {
      entryHeader(doc, { reference: suggestion.reference, meta: suggestion.meta, people: suggestion.people, accent: TEAL });
      paragraph(doc, suggestion.description, { indent: 12 });
      doc.moveDown(0.3);
      photoGrid(doc, suggestion.photos, suggestion.missingPhotos);
      doc.moveDown(0.5);
    }
  }

  // The paper manual: each scanned page on a page of its own, as large as it will go.
  for (const scan of page.scans) {
    doc.addPage();
    doc.font('Helvetica-Bold').fontSize(12).fillColor(SKY).text(text(`Paper manual: ${scan.label}`), MARGIN, MARGIN, { width: CONTENT });
    if (scan.detail) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(text(scan.detail), MARGIN, doc.y, { width: CONTENT });
    doc.moveDown(0.5);
    if (scan.photo) {
      const top = doc.y;
      const box = { width: CONTENT, height: FOOTER_TOP - 14 - top };
      const scale = Math.min(box.width / scan.photo.width, box.height / scan.photo.height);
      const width = scan.photo.width * scale;
      doc.image(scan.photo.data, MARGIN + (box.width - width) / 2, top, { width, height: scan.photo.height * scale });
    } else {
      doc.font('Helvetica-Oblique').fontSize(10).fillColor(MUTED).text('This page is a file that cannot be printed here (a PDF or a photo in another format). It is still kept in the manual.', MARGIN, doc.y, { width: CONTENT });
    }
  }
}

/** Puts the contact line, the label and "Page n of N" at the foot of every page already drawn. */
export function addFooters(doc: Doc, label: (pageIndex: number) => string, printedOn: Date): void {
  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.moveTo(MARGIN, FOOTER_TOP).lineTo(PAGE.width - MARGIN, FOOTER_TOP).lineWidth(0.6).strokeColor(RULE).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED);
    PLENG_CONTACT_LINES.forEach((line, position) => doc.text(line, MARGIN, FOOTER_TOP + 6 + position * 10, { width: CONTENT, align: 'center', lineBreak: false }));
    doc.text(`${label(index)}  |  Printed ${nairobiDate(printedOn)} from Pleng Project Control  |  Page ${index + 1} of ${range.count}`, MARGIN, FOOTER_TOP + 6 + PLENG_CONTACT_LINES.length * 10, { width: CONTENT, align: 'center', lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
}

export function renderInspectionPdf(page: PrintPage): Promise<Buffer> {
  const { doc, done } = newDocument({ title: `Site Instruction Manual ${page.visit.reference}`, subject: page.project.name });
  drawInspection(doc, page);
  addFooters(doc, () => `Site Instruction Manual ${page.visit.reference}`, page.printedOn);
  doc.end();
  return done;
}

// ---- the whole book ---------------------------------------------------------------------------------------------------------------------

export interface BookCover {
  project: { name: string; reference: string; beneficiary: string | null };
  client: PrintParty | null;
  consultant: PrintParty | null;
  period: string;
  inspections: number;
  printedBy: string;
  printedOn: Date;
}
export interface ContentsEntry {
  reference: string;
  title: string;
  date: string;
  page: number;
}

/** How many entries fit on one contents page. */
export const CONTENTS_PER_PAGE = 34;

/** The first page of the book: who and what it is, and what it covers. */
export function drawBookCover(doc: Doc, cover: BookCover): void {
  letterhead(doc, { ...emptyPage(), client: cover.client, consultant: cover.consultant }, 'SITE INSTRUCTION BOOK');
  doc.y = 250;
  doc.font('Helvetica-Bold').fontSize(22).fillColor(INK).text(text(cover.project.name), MARGIN, doc.y, { width: CONTENT, align: 'center' });
  doc.moveDown(0.4);
  doc.font('Helvetica').fontSize(13).fillColor(MUTED).text(text(cover.project.reference), MARGIN, doc.y, { width: CONTENT, align: 'center' });
  if (cover.project.beneficiary) doc.moveDown(0.3).text(text(cover.project.beneficiary), MARGIN, doc.y, { width: CONTENT, align: 'center' });
  doc.moveDown(2);
  doc.moveTo(MARGIN + 120, doc.y).lineTo(PAGE.width - MARGIN - 120, doc.y).lineWidth(0.8).strokeColor(RULE).stroke();
  doc.moveDown(1.2);
  for (const [label, value] of [['Covers', cover.period], ['Inspections', String(cover.inspections)], ['Printed', nairobiDate(cover.printedOn)], ['Printed by', cover.printedBy]] as const) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED).text(label.toUpperCase(), MARGIN, doc.y, { width: CONTENT, align: 'center' });
    doc.font('Helvetica').fontSize(12).fillColor(INK).text(text(value), MARGIN, doc.y + 1, { width: CONTENT, align: 'center' });
    doc.moveDown(0.8);
  }
}

const emptyPage = (): PrintPage => ({
  project: { name: '', reference: '', beneficiary: null },
  client: null,
  consultant: null,
  visit: { reference: '', title: '', rows: [] },
  inspectionPhotos: [],
  inspectionMissingPhotos: 0,
  observations: [],
  instructions: [],
  suggestions: [],
  scans: [],
  printedOn: new Date(),
});

/** Writes the contents list on the pages reserved for it, once every inspection has been drawn and its page is known. */
export function drawContents(doc: Doc, firstPageIndex: number, entries: ContentsEntry[]): void {
  const pages = Math.max(1, Math.ceil(entries.length / CONTENTS_PER_PAGE));
  for (let pageNumber = 0; pageNumber < pages; pageNumber += 1) {
    doc.switchToPage(firstPageIndex + pageNumber);
    doc.font('Helvetica-Bold').fontSize(14).fillColor(INK).text(pageNumber === 0 ? 'CONTENTS' : 'CONTENTS (continued)', MARGIN, MARGIN, { width: CONTENT, lineBreak: false });
    doc.moveTo(MARGIN, MARGIN + 24).lineTo(PAGE.width - MARGIN, MARGIN + 24).lineWidth(1).strokeColor(INK).stroke();
    entries.slice(pageNumber * CONTENTS_PER_PAGE, (pageNumber + 1) * CONTENTS_PER_PAGE).forEach((entry, position) => {
      const y = MARGIN + 38 + position * 19;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(INK).text(text(entry.reference), MARGIN, y, { width: 70, lineBreak: false });
      doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(text(entry.title), MARGIN + 74, y, { width: CONTENT - 74 - 150, lineBreak: false, ellipsis: true });
      doc.fillColor(MUTED).text(text(entry.date), PAGE.width - MARGIN - 145, y, { width: 100, lineBreak: false });
      doc.fillColor(INK).text(`p. ${entry.page}`, PAGE.width - MARGIN - 40, y, { width: 40, align: 'right', lineBreak: false });
    });
  }
}
