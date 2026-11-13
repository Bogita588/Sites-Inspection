import { afterEach, describe, expect, it, vi } from 'vitest';

import { canShowInBrowser, isHeic, prepareImage } from '@/lib/image';

const file = (name: string, type: string, bytes = 1000) => new File([new Uint8Array(bytes)], name, { type });

afterEach(() => vi.unstubAllGlobals());

/** A browser that can read photos and write JPEGs, as Safari does for HEIC. */
function browserThatCanRead(result: { width: number; height: number; jpegBytes: number }) {
  const close = vi.fn();
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: result.width, height: result.height, close }));
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (callback: (blob: Blob | null) => void) => callback(new Blob([new Uint8Array(result.jpegBytes)], { type: 'image/jpeg' })) };
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (tag === 'canvas' ? canvas : document.createElementNS('http://www.w3.org/1999/xhtml', tag))) as typeof document.createElement);
  return { canvas, close };
}

describe('which photos any browser can show', () => {
  it('knows HEIC and HEIF as the iPhone formats most browsers cannot show', () => {
    expect(isHeic('image/heic')).toBe(true);
    expect(isHeic('image/heif')).toBe(true);
    expect(isHeic('image/jpeg')).toBe(false);
  });

  it('shows JPEG, PNG and WebP, and not HEIC, PDFs or videos', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) expect(canShowInBrowser(type), type).toBe(true);
    for (const type of ['image/heic', 'image/heif', 'application/pdf', 'video/mp4']) expect(canShowInBrowser(type), type).toBe(false);
  });
});

describe('preparing a photo before it is sent', () => {
  it('sends a small JPEG as it is', async () => {
    const original = file('wall.jpg', 'image/jpeg', 200_000);
    expect(await prepareImage(original)).toBe(original);
  });

  it('sends something that is not an image as it is', async () => {
    const pdf = file('plan.pdf', 'application/pdf', 5_000_000);
    expect(await prepareImage(pdf)).toBe(pdf);
  });

  it('scales a large photo down, and sends it as a JPEG', async () => {
    const { canvas } = browserThatCanRead({ width: 4000, height: 3000, jpegBytes: 400_000 });
    const prepared = await prepareImage(file('big.png', 'image/png', 6_000_000));
    expect(prepared.type).toBe('image/jpeg');
    expect(prepared.name).toBe('big.jpg');
    expect(Math.max(canvas.width, canvas.height)).toBe(2000);
  });

  it('keeps the original when scaling would not make it smaller', async () => {
    browserThatCanRead({ width: 1000, height: 800, jpegBytes: 9_000_000 });
    const original = file('odd.jpg', 'image/jpeg', 2_000_000);
    expect(await prepareImage(original)).toBe(original);
  });

  it('converts a HEIC photo to a JPEG where the browser can read it, even a small one, so that every browser can show it', async () => {
    browserThatCanRead({ width: 3000, height: 2000, jpegBytes: 300_000 });
    const prepared = await prepareImage(file('IMG_0042.HEIC', 'image/heic', 900_000));
    expect(prepared.type).toBe('image/jpeg');
    expect(prepared.name).toBe('IMG_0042.jpg');
  });

  it('keeps a converted HEIC photo even when the JPEG is the larger, because being able to show it matters more', async () => {
    browserThatCanRead({ width: 1000, height: 1000, jpegBytes: 800_000 });
    const prepared = await prepareImage(file('IMG_1.heic', 'image/heic', 300_000));
    expect(prepared.type).toBe('image/jpeg');
  });

  it('sends a HEIC photo as it is when the browser cannot read it: it is stored, and offered as a file to open', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('unsupported')));
    const original = file('IMG_2.heic', 'image/heic', 900_000);
    expect(await prepareImage(original)).toBe(original);
  });

  it('sends a photo as it is when the browser cannot scale photos at all', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    const original = file('big.jpg', 'image/jpeg', 6_000_000);
    expect(await prepareImage(original)).toBe(original);
  });
});
