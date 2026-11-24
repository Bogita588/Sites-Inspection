// Files accepted as evidence. Anything else is rejected at registration.
export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'video/mp4',
  'video/quicktime',
  'video/webm',
] as const;

export const isVideo = (mimeType: string): boolean => mimeType.startsWith('video/');

// A photo of a page of the physical Site Instruction Manual must be something a person can read: a photo or a PDF.
export const isSimPageFormat = (mimeType: string): boolean => mimeType.startsWith('image/') || mimeType === 'application/pdf';

export const BYTES_PER_MB = 1024 * 1024;

// Photos the server can make smaller sizes of. (HEIC is converted by the browser when it can; a HEIC that arrives as is stays as it is.)
export const PROCESSABLE_IMAGE_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
export const THUMB_WIDTH = 320;
export const MEDIUM_WIDTH = 1000;
/** Links to a photo are the same for this long, so the browser can cache the photo. */
export const VIEW_LINK_WINDOW_SECONDS = 3600;

/** A removed file can be brought back for this long. After it, the stored copy is erased. */
export const RESTORE_WINDOW_DAYS = 30;
export const RESTORE_WINDOW_MS = RESTORE_WINDOW_DAYS * 86_400_000;
