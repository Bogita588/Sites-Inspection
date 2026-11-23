/**
 * Reading a PDF so one of its pages can be put on the sketch board, for example an architect's drawing. The reader is large, so it is loaded
 * only when someone adds a PDF. Everything runs on the person's own device: the file is not sent anywhere to be read.
 */

export const MAX_PDF_BYTES = 25 * 1024 * 1024;

export class PdfProblem extends Error {
  constructor(readonly reason: 'password' | 'damaged' | 'large' | 'empty') {
    super(
      reason === 'password'
        ? 'This PDF is protected with a password, so it cannot be opened here. Save an unprotected copy and try again.'
        : reason === 'large'
          ? 'This PDF is too large to open here. The most is 25 MB.'
          : reason === 'empty'
            ? 'This PDF has no pages.'
            : 'This PDF could not be opened. It may be damaged. Try another copy.',
    );
  }
}

export interface PdfDocument {
  pages: number;
  /** One page drawn on a white background and returned as a picture, scaled so its longest side is `maxSide` pixels. */
  render: (page: number, maxSide: number) => Promise<ImageBitmap>;
  close: () => void;
}

export const isPdf = (file: Pick<File, 'type' | 'name'>): boolean => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/** The scale that makes a page's longest side come out at `maxSide`, never magnified past eight times. */
export function pageScale(width: number, height: number, maxSide: number): number {
  return Math.min(8, maxSide / Math.max(1, width, height));
}

export async function openPdf(file: File): Promise<PdfDocument> {
  if (file.size > MAX_PDF_BYTES) throw new PdfProblem('large');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  let task: ReturnType<typeof pdfjs.getDocument> | null = null;
  let document: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    task = pdfjs.getDocument({ data, wasmUrl: '/pdfjs/wasm/', standardFontDataUrl: '/pdfjs/standard_fonts/' });
    document = await task.promise;
  } catch (error) {
    void task?.destroy();
    throw new PdfProblem(error instanceof Error && error.name === 'PasswordException' ? 'password' : 'damaged');
  }
  if (document.numPages < 1) {
    void task.destroy();
    throw new PdfProblem('empty');
  }
  return {
    pages: document.numPages,
    async render(pageNumber, maxSide) {
      const page = await document.getPage(pageNumber);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: pageScale(natural.width, natural.height, maxSide) });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      await page.render({ canvas, viewport, background: '#ffffff' }).promise;
      const picture = await createImageBitmap(canvas);
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
      return picture;
    },
    close: () => void task.destroy(),
  };
}
