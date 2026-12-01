import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type PDFDocument from 'pdfkit';

/**
 * PLENG's emblem, printed top and centre on every document that comes out of Pleng Project Control, so a page is known to be PLENG's
 * wherever it travels. It is drawn from a file path, so a document that prints it many times (the whole book) stores it only once.
 */
export const PLENG_EMBLEM_PATH = join(fileURLToPath(new URL('../../../assets/report/', import.meta.url)), 'emblem.png');

/** Width and height of the emblem on a letterhead, in points. The two party logos sit either side of it. */
export const PLENG_EMBLEM_SIZE = 54;

/** Draws the emblem centred on the page at `top`. A missing or unreadable file never stops a document from printing. */
export function drawPlengEmblem(doc: InstanceType<typeof PDFDocument>, pageWidth: number, top: number, size: number = PLENG_EMBLEM_SIZE): void {
  try {
    doc.image(PLENG_EMBLEM_PATH, (pageWidth - size) / 2, top, { fit: [size, size] });
  } catch {
    // The letterhead still carries the two organisations' own logos or names.
  }
}
