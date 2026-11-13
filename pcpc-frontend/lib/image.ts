/**
 * Phone cameras produce 4-10 MB photos. Sending them as they are wastes data and time on site
 * connections, so photos are scaled down on the device first (the longest side to 2000px).
 * HEIC photos (from iPhones) are converted to JPEG where the browser can read them, because most browsers cannot display HEIC.
 * Anything that cannot be converted is sent unchanged.
 */

const MAX_SIDE = 2000;
const SKIP_BELOW_BYTES = 1_500_000;

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];

export function describeSize(bytes: number): string {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

/** A plain-language reason the file cannot be used, or null when it is fine. */
export function photoProblem(file: File): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return 'Use a JPEG, PNG, WebP or HEIC photo.';
  if (file.size > MAX_UPLOAD_BYTES) return `This photo is ${describeSize(file.size)}. The limit is 25 MB.`;
  return null;
}

/** HEIC and HEIF are what iPhones store. Most browsers cannot display them, so they are converted when this device can, and never trusted to show. */
export const isHeic = (type: string): boolean => type === 'image/heic' || type === 'image/heif';

/** Whether any browser can show this kind of image in a page. A HEIC photo that could not be converted is stored, but cannot be shown. */
export const canShowInBrowser = (mimeType: string): boolean => mimeType.startsWith('image/') && !isHeic(mimeType);

export async function prepareImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  const heic = isHeic(file.type);
  // A photo that is already small and in a format every browser shows is sent as it is. A HEIC photo is always converted if it can be.
  if (!heic && file.size < SKIP_BELOW_BYTES) return file;
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    // A converted HEIC photo is kept even when it is larger: being able to show it matters more than its size.
    if (!blob || (!heic && blob.size >= file.size)) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    // This browser cannot read the photo (HEIC in most browsers): it is sent as it is, and shown as a file to open.
    return file;
  }
}
