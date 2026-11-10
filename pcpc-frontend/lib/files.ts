import { MAX_UPLOAD_BYTES, describeSize } from '@/lib/image';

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
