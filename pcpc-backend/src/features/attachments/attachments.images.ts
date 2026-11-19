import sharp, { type Sharp } from 'sharp';
import { rgbaToThumbHash } from 'thumbhash';
import { logger } from '../../config/logger.js';
import { getStorage } from '../../infrastructure/storage/index.js';
import { MEDIUM_WIDTH, PROCESSABLE_IMAGE_TYPES, THUMB_WIDTH } from './attachments.constants.js';
import * as repo from './attachments.repository.js';

export type ImageSize = 'thumb' | 'medium';

/** Where a smaller size of a photo is kept: next to the original, never under a name a user chose. */
export const variantKey = (storageKey: string, size: ImageSize): string => `${storageKey}.${size}.webp`;

export const canProcess = (mimeType: string): boolean => PROCESSABLE_IMAGE_TYPES.includes(mimeType);

export interface ImageVariants {
  width: number;
  height: number;
  placeholder: string;
  thumb: Buffer;
  medium: Buffer;
}

/**
 * The two smaller sizes of a photo, its true dimensions (as a person sees it, after the camera's rotation) and a blurred placeholder.
 * Every size is re-encoded from the pixels, so what the camera wrote into the file (where the photo was taken) is not carried into them.
 */
export async function makeVariants(original: Buffer): Promise<ImageVariants> {
  const base = (): Sharp => sharp(original, { failOn: 'error' }).rotate();
  const upright = await base().toBuffer({ resolveWithObject: true });
  const { width, height } = upright.info;
  const fit = { fit: 'inside', withoutEnlargement: true } as const;
  const [thumb, medium, tiny] = await Promise.all([
    base().resize({ width: THUMB_WIDTH, height: THUMB_WIDTH * 3, ...fit }).webp({ quality: 72 }).toBuffer(),
    base().resize({ width: MEDIUM_WIDTH, height: MEDIUM_WIDTH * 3, ...fit }).webp({ quality: 78 }).toBuffer(),
    // ThumbHash reads at most 100 x 100 pixels.
    base().resize({ width: 100, height: 100, fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  const hash = rgbaToThumbHash(tiny.info.width, tiny.info.height, tiny.data);
  return { width, height, placeholder: Buffer.from(hash).toString('base64'), thumb, medium };
}

// At most two photos are made smaller at a time: a batch of uploads (or the backfill) must not starve everything else of CPU and memory.
const MAX_AT_ONCE = 2;
let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

/**
 * Makes the smaller sizes of one uploaded photo and records them. Never throws: a photo that cannot be processed (damaged, or a format
 * the processor cannot read) simply keeps working at full size, and the backfill can try it again. Returns the updated record, or the
 * given one when nothing changed.
 */
export async function processAttachmentImage(row: repo.AttachmentRow): Promise<repo.AttachmentRow> {
  if (row.status !== 'uploaded' || row.processedAt || !canProcess(row.mimeType)) return row;
  try {
    return await slot(async () => {
      const storage = getStorage();
      const variants = await makeVariants(await storage.getObject(row.storageKey));
      await Promise.all([
        storage.putObject({ key: variantKey(row.storageKey, 'thumb'), body: variants.thumb, contentType: 'image/webp' }),
        storage.putObject({ key: variantKey(row.storageKey, 'medium'), body: variants.medium, contentType: 'image/webp' }),
      ]);
      return (await repo.markProcessed(row.id, { width: variants.width, height: variants.height, placeholder: variants.placeholder })) ?? row;
    });
  } catch (error) {
    logger.warn({ err: error, attachmentId: row.id }, 'Could not make the smaller sizes of a photo; it stays at full size');
    return row;
  }
}

export interface PdfImage {
  data: Buffer;
  width: number;
  height: number;
}

/** The widest a photo is made for a printed page. A printed A4 page needs no more, and the file stays a sensible size. */
const PDF_IMAGE_EDGE = 1400;

/**
 * A photo ready to be placed in a PDF: upright, at most 1400 pixels on a side, as a JPEG on a white ground (the PDF library cannot place
 * WebP, and a photo with transparency would print black). It reads the medium size when there is one. Returns null for a file that is not a
 * photo the processor can read, so one bad photo never stops a whole PDF.
 */
export async function imageForPdf(row: repo.AttachmentRow): Promise<PdfImage | null> {
  if (row.status !== 'uploaded' || !canProcess(row.mimeType)) return null;
  try {
    const key = row.processedAt ? variantKey(row.storageKey, 'medium') : row.storageKey;
    const original = await getStorage().getObject(key);
    const { data, info } = await sharp(original, { failOn: 'error' })
      .rotate()
      .resize({ width: PDF_IMAGE_EDGE, height: PDF_IMAGE_EDGE, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch (error) {
    logger.warn({ err: error, attachmentId: row.id }, 'A photo could not be prepared for a PDF; it is left out');
    return null;
  }
}
