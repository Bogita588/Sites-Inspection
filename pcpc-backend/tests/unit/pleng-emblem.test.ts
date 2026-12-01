import { existsSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';
import { PLENG_EMBLEM_PATH, drawPlengEmblem } from '../../src/shared/pdf/pleng-emblem.js';

/** Renders a blank A4 page, with or without the emblem, and returns the PDF bytes. */
function render(draw: (doc: InstanceType<typeof PDFDocument>) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    draw(doc);
    doc.end();
  });
}

describe("PLENG's emblem on printed documents", () => {
  it('ships with the application', () => {
    expect(existsSync(PLENG_EMBLEM_PATH)).toBe(true);
  });

  it('is drawn on the page, so a document that carries it is larger than one that does not', async () => {
    const plain = await render(() => undefined);
    const stamped = await render((doc) => drawPlengEmblem(doc, 595.28, 42));
    expect(stamped.length).toBeGreaterThan(plain.length + 10_000);
  });

  it('is stored once however many times it is drawn, so a whole book does not grow with every inspection', async () => {
    const once = await render((doc) => drawPlengEmblem(doc, 595.28, 42));
    const many = await render((doc) => {
      for (let page = 0; page < 5; page += 1) {
        if (page > 0) doc.addPage();
        drawPlengEmblem(doc, 595.28, 42);
      }
    });
    expect(many.length).toBeLessThan(once.length + 20_000);
  });
});
