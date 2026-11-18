/**
 * The tagline a person typed for a photo they are about to upload. Kept against the File itself, so the dialogs that collect photos keep
 * working with a plain list of files and the upload picks the tagline up on its own.
 */
const captions = new WeakMap<File, string>();

export const MAX_CAPTION_LENGTH = 120;

export function setCaption(file: File, text: string): void {
  const clean = text.trim().slice(0, MAX_CAPTION_LENGTH);
  if (clean) captions.set(file, clean);
  else captions.delete(file);
}

export const getCaption = (file: File): string | undefined => captions.get(file);
