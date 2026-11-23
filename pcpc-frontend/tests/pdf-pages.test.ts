import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isPdf, MAX_PDF_BYTES, openPdf, pageScale, PdfProblem } from '@/lib/pdf-pages';

const reader = vi.hoisted(() => ({
  getDocument: vi.fn(),
  GlobalWorkerOptions: { workerSrc: '' },
}));
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => reader);

// jsdom's File cannot hand back its bytes the way a browser's does, so the test says what they are.
const file = (size = 10) => {
  const made = new File([new Uint8Array(size)], 'plan.pdf', { type: 'application/pdf' });
  Object.defineProperty(made, 'arrayBuffer', { value: async () => new ArrayBuffer(size) });
  return made;
};
const document = (pages: number) => {
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
    render: vi.fn(() => ({ promise: Promise.resolve() })),
    cleanup: vi.fn(),
  };
  return { page, task: { promise: Promise.resolve({ numPages: pages, getPage: vi.fn(async () => page) }), destroy: vi.fn() } };
};

beforeEach(() => {
  reader.getDocument.mockReset();
  vi.stubGlobal('createImageBitmap', vi.fn(async (canvas: { width: number; height: number }) => ({ width: canvas.width, height: canvas.height, close: () => undefined })));
});

describe('reading a PDF', () => {
  it('recognises a PDF by its type or its name', () => {
    expect(isPdf({ type: 'application/pdf', name: 'x' })).toBe(true);
    expect(isPdf({ type: '', name: 'PLAN.PDF' })).toBe(true);
    expect(isPdf({ type: 'image/png', name: 'plan.png' })).toBe(false);
  });

  it('scales a page so its longest side is the size asked for', () => {
    expect(pageScale(595, 842, 842)).toBe(1);
    expect(pageScale(595, 842, 1684)).toBe(2);
    expect(pageScale(1, 1, 100000)).toBe(8);
  });

  it('opens a PDF with its own copy of the reader files, and draws one page on white', async () => {
    const { page, task } = document(3);
    reader.getDocument.mockReturnValue(task);
    const pdf = await openPdf(file());
    expect(reader.GlobalWorkerOptions.workerSrc).toBe('/pdfjs/pdf.worker.min.mjs');
    expect(reader.getDocument).toHaveBeenCalledWith(expect.objectContaining({ wasmUrl: '/pdfjs/wasm/', standardFontDataUrl: '/pdfjs/standard_fonts/' }));
    expect(pdf.pages).toBe(3);
    const picture = await pdf.render(2, 1684);
    expect(picture.height).toBe(1684);
    expect(page.render).toHaveBeenCalledWith(expect.objectContaining({ background: '#ffffff' }));
    pdf.close();
    expect(task.destroy).toHaveBeenCalled();
  });

  it('says why a PDF cannot be used: too large, a password, damaged, or empty', async () => {
    await expect(openPdf(file(MAX_PDF_BYTES + 1))).rejects.toMatchObject({ reason: 'large' });

    const locked = Object.assign(new Error('x'), { name: 'PasswordException' });
    reader.getDocument.mockReturnValueOnce({ promise: Promise.reject(locked), destroy: vi.fn() });
    await expect(openPdf(file())).rejects.toMatchObject({ reason: 'password' });

    reader.getDocument.mockReturnValueOnce({ promise: Promise.reject(new Error('bad')), destroy: vi.fn() });
    await expect(openPdf(file())).rejects.toBeInstanceOf(PdfProblem);

    const empty = document(0);
    reader.getDocument.mockReturnValueOnce(empty.task);
    await expect(openPdf(file())).rejects.toMatchObject({ reason: 'empty' });
    expect(empty.task.destroy).toHaveBeenCalled();
  });
});
