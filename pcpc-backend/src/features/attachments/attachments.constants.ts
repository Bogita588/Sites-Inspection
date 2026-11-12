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
