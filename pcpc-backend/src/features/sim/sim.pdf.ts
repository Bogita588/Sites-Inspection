import PDFDocument from 'pdfkit';
import { PLENG_CONTACT_LINES, printable, type TimelineEvent } from '../site-instructions/index.js';
import type { PdfImage } from '../attachments/index.js';

/**
 * The printed page of the Site Instruction Manual: one inspection with everything recorded on it. Observations and instructions come in the
 * order they were written, each with its photos; an instruction carries its history underneath (issued, amended with before and after,
 * questions and answers, verification), and the scanned pages of the paper manual follow, one to a page. The drawing is kept apart from the
 * data so that the whole book can later be drawn from the same pieces.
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
export interface PrintObservation {
  reference: string;
  description: string;
  meta: string;
  photos: PrintPhoto[];
  missingPhotos: number;
}
export interface PrintInstruction {
  reference: string;
  title: string;
  body: string;
  meta: string;
  status: string;
  photos: PrintPhoto[];
  missingPhotos: number;
  history: TimelineEvent[];
}
export interface PrintSuggestion {
  reference: string;
  description: string;
  meta: string;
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
    doc.font('Helvetica-Bold').fontSize(12).fillColor(INK).text(text(who.name), x, MARGIN + 18, { width: box.width, align });
  };
  party(page.consultant, MARGIN, 'left');
  party(page.client, PAGE.width - MARGIN - box.width, 'right');
  doc.moveTo(MARGIN, MARGIN + 64).lineTo(PAGE.width - MARGIN, MARGIN + 64).lineWidth(1.2).strokeColor(INK).stroke();
  doc.font('Helvetica-Bold').fontSize(16).fillColor(INK).text(title, MARGIN, MARGIN + 76, { width: CONTENT, align: 'center' });
  doc.y = MARGIN + 104;
}

export function row(doc: Doc, label: string, value: string, labelWidth = 150): void {
  const height = doc.font('Helvetica').fontSize(10.5).heightOfString(text(value) || '-', { width: CONTENT - labelWidth });
  room(doc, height + 8);
  const y = doc.y;
  doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED).text(label.toUpperCase(), MARGIN, y + 1, { width: labelWidth - 8 });
  doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(text(value) || '-', MARGIN + labelWidth, y, { width: CONTENT - labelWidth });
  doc.y = y + Math.max(height, 13) + 5;
  doc.moveTo(MARGIN, doc.y - 2).lineTo(PAGE.width - MARGIN, doc.y - 2).lineWidth(0.4).strokeColor('#d1d5db').stroke();
}

export function sectionTitle(doc: Doc, label: string): void {
  room(doc, 60);
  doc.moveDown(0.8);
  const y = doc.y;
  doc.rect(MARGIN, y, CONTENT, 20).fill('#eef1f8');
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(INK).text(text(label).toUpperCase(), MARGIN + 8, y + 5.5, { width: CONTENT - 16 });
  doc.y = y + 28;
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

function history(doc: Doc, events: TimelineEvent[]): void {
  if (events.length === 0) return;
  room(doc, 40);
  doc.moveDown(0.4);
  doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED).text('HISTORY', MARGIN, doc.y, { width: CONTENT });
  doc.moveDown(0.2);
  for (const event of events) {
    room(doc, 30);
    const y = doc.y;
    doc.circle(MARGIN + 4, y + 5, 2.2).fill(INK);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(INK).text(`${text(event.label)}`, MARGIN + 14, y, { width: CONTENT - 14, continued: true });
    doc.font('Helvetica').fillColor(MUTED).text(`   ${nairobiDateTime(event.at)}  |  ${text(event.who)}`);
    if (event.note) paragraph(doc, event.note, { size: 9.5, indent: 14 });
    for (const change of event.changes) {
      paragraph(doc, `${change.field}: was "${change.before}", now "${change.after}"`, { size: 9, color: MUTED, indent: 14 });
    }
    doc.y += 3;
  }
}

/** Draws one inspection's page(s) on the document, starting on a fresh page. */
export function drawInspection(doc: Doc, page: PrintPage, options: { title?: string } = {}): void {
  letterhead(doc, page, options.title ?? 'SITE INSTRUCTION MANUAL');
  row(doc, 'Project', `${page.project.name} (${page.project.reference})`);
  if (page.project.beneficiary) row(doc, 'Beneficiary', page.project.beneficiary);
  row(doc, 'Inspection', `${page.visit.reference}: ${page.visit.title}`);
  for (const [label, value] of page.visit.rows) row(doc, label, value);

  if (page.inspectionPhotos.length > 0 || page.inspectionMissingPhotos > 0) {
    sectionTitle(doc, 'Photos of the inspection');
    photoGrid(doc, page.inspectionPhotos, page.inspectionMissingPhotos);
  }

  sectionTitle(doc, `Observations (${page.observations.length})`);
  if (page.observations.length === 0) paragraph(doc, 'No observations were recorded on this inspection.', { color: MUTED });
  for (const observation of page.observations) {
    room(doc, 60);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(text(observation.reference), MARGIN, doc.y, { width: CONTENT });
    if (observation.meta) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(text(observation.meta), MARGIN, doc.y, { width: CONTENT });
    doc.moveDown(0.2);
    paragraph(doc, observation.description);
    doc.moveDown(0.3);
    photoGrid(doc, observation.photos, observation.missingPhotos);
    doc.moveDown(0.5);
  }

  sectionTitle(doc, `Instructions (${page.instructions.length})`);
  if (page.instructions.length === 0) paragraph(doc, 'No instructions were written on this inspection.', { color: MUTED });
  for (const instruction of page.instructions) {
    room(doc, 90);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(`${text(instruction.reference)}  |  ${text(instruction.status)}`, MARGIN, doc.y, { width: CONTENT });
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor(INK).text(text(instruction.title), MARGIN, doc.y, { width: CONTENT });
    if (instruction.meta) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(text(instruction.meta), MARGIN, doc.y, { width: CONTENT });
    doc.moveDown(0.2);
    paragraph(doc, instruction.body);
    doc.moveDown(0.3);
    photoGrid(doc, instruction.photos, instruction.missingPhotos);
    history(doc, instruction.history);
    doc.moveDown(0.6);
    doc.moveTo(MARGIN, doc.y).lineTo(PAGE.width - MARGIN, doc.y).lineWidth(0.4).strokeColor(SOFT).stroke();
    doc.moveDown(0.5);
  }

  if (page.suggestions.length > 0) {
    sectionTitle(doc, `Client suggestions (${page.suggestions.length})`);
    for (const suggestion of page.suggestions) {
      room(doc, 50);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(text(suggestion.reference), MARGIN, doc.y, { width: CONTENT });
      if (suggestion.meta) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(text(suggestion.meta), MARGIN, doc.y, { width: CONTENT });
      doc.moveDown(0.2);
      paragraph(doc, suggestion.description);
      doc.moveDown(0.3);
      photoGrid(doc, suggestion.photos, suggestion.missingPhotos);
      doc.moveDown(0.5);
    }
  }

  // The paper manual: each scanned page on a page of its own, as large as it will go.
  for (const scan of page.scans) {
    doc.addPage();
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(text(`Paper manual: ${scan.label}`), MARGIN, MARGIN, { width: CONTENT });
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
