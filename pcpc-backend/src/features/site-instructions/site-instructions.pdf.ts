import PDFDocument from 'pdfkit';
import { drawPlengEmblem } from '../../shared/pdf/pleng-emblem.js';
import type { SheetParty } from './site-instructions.repository.js';

/**
 * The printed Site Instruction: the form PLENG issues to the contractor, laid out like the paper one (logos at the top, project block,
 * the instruction, the contract wording, impact boxes, three signature lines). It is built from what PCPC already holds, and nothing
 * on it is typed twice. The same code later prints the progress report.
 */

/** The letterhead lines at the foot of every printed page: the address, then the telephone numbers and email addresses. One place to change them. */
export const PLENG_CONTACT_LINES: readonly string[] = [
  'West End Park Court, Muthaiga North Road, Off Kiambu Rd., P.O. Box 24866, Nairobi, Kenya',
  'Tel: 0724 250 556  |  0111 254 1975  |  0713 256 669  |  Email: info@pleng.net  |  pleng@pleng.net',
];
const CLAUSE_TEXT =
  'This Site Instruction is issued under Clause ........ of the Contract. The Contractor shall comply immediately. If the Contractor considers that the instruction will result in an adjustment to the Contract Sum or the Time for Completion, the Contractor shall notify the Consultant in writing before executing the work.';
const IMPACT_OPTIONS = ['No cost/time impact expected', 'Potential cost impact: contractor to submit quotation', 'Potential time impact: contractor to submit programme adjustment', 'Other (specify)'];

export interface SheetData {
  reference: string;
  title: string;
  body: string;
  typeLabel: string;
  statusLabel: string;
  amendmentCount: number;
  isDraft: boolean;
  issuedOn: Date | null;
  createdOn: Date;
  dueDate: string | null;
  project: { name: string; reference: string; beneficiary: string | null };
  client: SheetParty | null;
  consultant: SheetParty | null;
  contractor: SheetParty | null;
  managerName: string | null;
  issuerName: string | null;
  references: string[];
  printedOn: Date;
}

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 42;
const CONTENT = PAGE.width - MARGIN * 2;
const FOOTER_TOP = PAGE.height - 58;
const INK = '#111827';
const MUTED = '#4b5563';
const RULE = '#9ca3af';

/** The standard fonts print Latin text only. Anything else would come out as noise, so it is shown as a question mark. */
export function printable(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[^\n -~¡-ÿ‘’“”–—…•€]/g, '?');
}

const nairobiDate = (value: Date): string => value.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'long', year: 'numeric' });
const plainDate = (value: string): string => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!)).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
};

export function renderInstructionSheet(data: SheetData, options: { compress?: boolean } = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: MARGIN, bottom: 70, left: MARGIN, right: MARGIN },
      bufferPages: true,
      compress: options.compress ?? true,
      info: { Title: `Site Instruction ${data.reference}`, Author: 'PLENG Limited', Subject: data.project.name, Creator: 'Pleng Project Control' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const text = (value: string) => printable(value);
    const room = (needed: number) => {
      if (doc.y + needed > FOOTER_TOP - 6) doc.addPage();
    };

    // ---- logos and title -------------------------------------------------------------------------------------------------------
    const logoBox = { width: 170, height: 54 };
    const drawParty = (party: SheetParty | null, x: number, align: 'left' | 'right') => {
      if (!party) return;
      if (party.logo) {
        try {
          doc.image(party.logo.data, x, MARGIN, { fit: [logoBox.width, logoBox.height], ...(align === 'right' ? { align: 'right' as const } : {}), valign: 'center' });
          return;
        } catch {
          // A logo that cannot be read is replaced by the name, so the form still prints.
        }
      }
      doc.font('Helvetica-Bold').fontSize(12).fillColor(INK).text(text(party.name), x, MARGIN + 18, { width: logoBox.width, align });
    };
    drawParty(data.consultant, MARGIN, 'left');
    drawParty(data.client, PAGE.width - MARGIN - logoBox.width, 'right');
    // PLENG's own emblem, top and centre, between the two organisations: the form comes from PLENG's system.
    drawPlengEmblem(doc, PAGE.width, MARGIN);
    doc.moveTo(MARGIN, MARGIN + 64).lineTo(PAGE.width - MARGIN, MARGIN + 64).lineWidth(1.2).strokeColor(INK).stroke();
    doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text('SITE INSTRUCTION', MARGIN, MARGIN + 76, { width: CONTENT, align: 'center' });
    doc.y = MARGIN + 108;

    // ---- label / value rows ----------------------------------------------------------------------------------------------------
    const row = (label: string, value: string, labelWidth = 165) => {
      const startY = doc.y;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(MUTED);
      const valueHeight = doc.font('Helvetica').fontSize(10.5).heightOfString(text(value) || '-', { width: CONTENT - labelWidth });
      room(valueHeight + 8);
      const y = doc.y === startY ? startY : doc.y;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(MUTED).text(label.toUpperCase(), MARGIN, y + 1, { width: labelWidth - 8 });
      doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(text(value) || '-', MARGIN + labelWidth, y, { width: CONTENT - labelWidth });
      doc.y = y + Math.max(valueHeight, 13) + 5;
      doc.moveTo(MARGIN, doc.y - 2).lineTo(PAGE.width - MARGIN, doc.y - 2).lineWidth(0.4).strokeColor('#d1d5db').stroke();
    };
    const heading = (label: string) => {
      room(40);
      doc.moveDown(0.6);
      doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(label.toUpperCase(), MARGIN, doc.y, { width: CONTENT });
      doc.moveDown(0.25);
    };

    row('Project', `${data.project.name} (${data.project.reference})`);
    row('Financier', data.client?.name ?? '');
    if (data.project.beneficiary) row('Beneficiary', data.project.beneficiary);
    row('Consultant / Engineer', data.consultant?.name ?? '');
    row('Main contractor', data.contractor?.name ?? '');

    doc.moveDown(0.5);
    row('Instruction no.', data.isDraft ? `${data.reference} (draft, not yet issued)` : data.reference);
    row('Date', nairobiDate(data.issuedOn ?? data.createdOn));
    row('Type', data.typeLabel);
    row('Status', data.amendmentCount > 0 ? `${data.statusLabel} (amended ${data.amendmentCount} ${data.amendmentCount === 1 ? 'time' : 'times'})` : data.statusLabel);
    row('Subject / title', data.title);
    row('Required completion date', data.dueDate ? plainDate(data.dueDate) : 'Not set');

    // ---- the instruction ---------------------------------------------------------------------------------------------------------
    heading('Description of instruction (detailed work directive)');
    doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(text(data.body), MARGIN, doc.y, { width: CONTENT, align: 'left', lineGap: 2 });

    if (data.references.length > 0) {
      heading('Reference documents (drawings, specifications, clauses, correspondence)');
      for (const reference of data.references) doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(`•  ${text(reference)}`, MARGIN + 6, doc.y, { width: CONTENT - 6 });
    }

    // ---- wording, impact, signatures: kept together on one page ------------------------------------------------------------------
    room(285);
    doc.moveDown(0.8);
    doc.font('Helvetica-Oblique').fontSize(9).fillColor(MUTED).text(CLAUSE_TEXT, MARGIN, doc.y, { width: CONTENT, align: 'justify' });

    heading('Impact assessment');
    for (const option of IMPACT_OPTIONS) {
      const y = doc.y;
      doc.rect(MARGIN + 6, y + 1, 9, 9).lineWidth(0.8).strokeColor(INK).stroke();
      doc.font('Helvetica').fontSize(10).fillColor(INK).text(option, MARGIN + 24, y, { width: CONTENT - 24 });
      doc.y = y + 15;
    }

    heading('Signatures');
    const signature = (role: string, name: string | null, withDate: string | null) => {
      const y = doc.y + 4;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(MUTED).text(role, MARGIN, y, { width: 190 });
      doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(name ? text(name) : '', MARGIN, y + 13, { width: 190 });
      doc.moveTo(MARGIN + 205, y + 24).lineTo(MARGIN + 205 + 190, y + 24).lineWidth(0.7).strokeColor(INK).stroke();
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Signature', MARGIN + 205, y + 26, { width: 190 });
      doc.moveTo(MARGIN + 410, y + 24).lineTo(PAGE.width - MARGIN, y + 24).stroke();
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Date', MARGIN + 410, y + 26, { width: 80 });
      if (withDate) doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(withDate, MARGIN + 410, y + 13, { width: PAGE.width - MARGIN - (MARGIN + 410) });
      doc.y = y + 44;
    };
    signature('Consultant representative', data.issuerName, data.issuedOn ? nairobiDate(data.issuedOn) : null);
    signature('Project manager / financier representative', data.managerName, null);
    signature('Beneficiary representative', null, null);

    // ---- every page: footer, page number, and the draft mark -----------------------------------------------------------------------
    const range = doc.bufferedPageRange();
    for (let index = 0; index < range.count; index += 1) {
      doc.switchToPage(range.start + index);
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      if (data.isDraft) {
        doc.save();
        doc.rotate(-35, { origin: [PAGE.width / 2, PAGE.height / 2] });
        doc.font('Helvetica-Bold').fontSize(110).fillColor('#e5e7eb').opacity(0.55).text('DRAFT', 0, PAGE.height / 2 - 55, { width: PAGE.width, align: 'center', lineBreak: false });
        doc.restore();
      }
      doc.opacity(1);
      doc.moveTo(MARGIN, FOOTER_TOP).lineTo(PAGE.width - MARGIN, FOOTER_TOP).lineWidth(0.6).strokeColor(RULE).stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED);
      PLENG_CONTACT_LINES.forEach((line, position) => doc.text(line, MARGIN, FOOTER_TOP + 6 + position * 10, { width: CONTENT, align: 'center', lineBreak: false }));
      doc.text(`Site Instruction ${data.reference}  |  Printed ${nairobiDate(data.printedOn)} from Pleng Project Control  |  Page ${index + 1} of ${range.count}`, MARGIN, FOOTER_TOP + 6 + PLENG_CONTACT_LINES.length * 10, { width: CONTENT, align: 'center', lineBreak: false });
      doc.page.margins.bottom = bottom;
    }
    doc.end();
  });
}
