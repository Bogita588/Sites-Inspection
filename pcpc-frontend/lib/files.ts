import { MAX_UPLOAD_BYTES, describeSize } from '@/lib/image';

/** Videos are larger than photos, so they have their own limit (the server's MAX_VIDEO_MB, 100 by default). */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const ACCEPTED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;

/** What the backend accepts for documents. CAD files (.dwg) are not accepted: export them to PDF. */
export const ACCEPTED_FILE_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
] as const;

/** The value for an <input accept>: extensions and types phones understand. */
export const FILE_ACCEPT_ATTRIBUTE = '.pdf,.doc,.docx,.xls,.xlsx,.txt,image/jpeg,image/png,image/webp,image/heic';

/** A plain-language reason the file cannot be used, or null when it is fine. */
export function fileProblem(file: File): string | null {
  if (!(ACCEPTED_FILE_TYPES as readonly string[]).includes(file.type)) {
    return 'Use a PDF, Word, Excel, text or image file. For a CAD drawing, export it to PDF first.';
  }
  if (file.size > MAX_UPLOAD_BYTES) return `This file is ${describeSize(file.size)}. The limit is 25 MB.`;
  return null;
}

/** What can be attached as evidence on a SIM page: photos, short videos and PDFs. */
export const EVIDENCE_ACCEPT_ATTRIBUTE = 'image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime,video/webm,.pdf,application/pdf';

export const isVideo = (file: { type: string }): boolean => (ACCEPTED_VIDEO_TYPES as readonly string[]).includes(file.type);

/** A plain-language reason the file cannot be attached as evidence, or null when it is fine. */
export function evidenceProblem(file: File): string | null {
  const isImage = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'].includes(file.type);
  if (!isImage && !isVideo(file) && file.type !== 'application/pdf') {
    return 'Use a photo, a video (MP4, MOV or WebM) or a PDF.';
  }
  if (isVideo(file)) return file.size > MAX_VIDEO_BYTES ? `This video is ${describeSize(file.size)}. The limit is 100 MB.` : null;
  return file.size > MAX_UPLOAD_BYTES ? `This file is ${describeSize(file.size)}. The limit is 25 MB.` : null;
}
