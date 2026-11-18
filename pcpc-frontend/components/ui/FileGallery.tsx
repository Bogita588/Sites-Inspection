'use client';

import { useState } from 'react';

import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { Icon } from '@/components/ui/Icon';
import { ImageViewer, type ViewerItem } from '@/components/ui/ImageViewer';
import { canShowInBrowser } from '@/lib/image';
import { downloadAttachment } from '@/lib/download';
import { openFile } from '@/lib/open-file';
import { preloadImages } from '@/lib/preload';
import type { ApiAttachment, ImageLinks } from '@/types/api';

/** A photo this browser can show. A HEIC photo (from an iPhone) usually cannot be, so it is offered as a file to open instead. */
const isImage = (file: ApiAttachment) => canShowInBrowser(file.mimeType);

/** What to say under a photo in the viewer: for a page of the paper manual, its number and who signed it. */
export function captionFor(file: ApiAttachment): string | undefined {
  const parts: string[] = [];
  if (file.caption) parts.push(file.caption);
  if (file.kind === 'sim_page') parts.push(file.simPageNumber ? `Page ${file.simPageNumber}` : 'Page of the paper manual');
  if (file.signatoryName) parts.push(`signed by ${[file.signatoryName, file.signatoryRole, file.signatoryOrganisation].filter(Boolean).join(', ')}`);
  return parts.length > 0 ? parts.join(' \u00b7 ') : undefined;
}

/**
 * The files of one record, as thumbnails. A photo opens full size in the viewer (and the others on the record can be stepped through);
 * a PDF or a video opens in a new tab. Used wherever a record shows its files, so a photo can always be opened.
 */
export function FileGallery({ projectId, files, size = 'md', context, onRemove }: { projectId: string; files?: ApiAttachment[]; size?: 'md' | 'lg'; context?: string; onRemove?: (file: ApiAttachment) => void }) {
  const [viewing, setViewing] = useState<number | null>(null);
  if (!files || files.length === 0) return null;
  const photos = files.filter(isImage);
  const items: ViewerItem[] = photos.map((file) => ({ id: file.id, name: file.originalFilename, links: file, takenAt: file.createdAt, sizeBytes: file.sizeBytes, ...(context ? { context } : {}), ...(captionFor(file) ? { caption: captionFor(file)! } : {}) }));
  const box = size === 'lg' ? 'size-28' : 'size-20';

  return (
    <>
      <ul className="mt-2 flex flex-wrap gap-2" aria-label="Files">
        {files.map((file) => {
          const remove = onRemove ? (
            <button
              type="button"
              aria-label={`Remove ${file.originalFilename}`}
              onClick={() => onRemove(file)}
              className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm hover:bg-danger-soft"
            >
              <Icon name="close" className="size-3.5" />
            </button>
          ) : null;
          return isImage(file) ? (
            <li key={file.id} className="relative">
              <button
                type="button"
                aria-label={`Open photo ${file.originalFilename}`}
                // On the first sign of interest (finger down, pointer over, keyboard focus) the larger size starts to come.
                onPointerEnter={() => preloadImages([file.mediumUrl])}
                onFocus={() => preloadImages([file.mediumUrl])}
                onTouchStart={() => preloadImages([file.mediumUrl])}
                onClick={() => setViewing(photos.findIndex((photo) => photo.id === file.id))}
                className={`${box} overflow-hidden rounded-md border border-border focus-visible:outline-2 focus-visible:outline-offset-2`}
              >
                <AttachmentImage projectId={projectId} attachmentId={file.id} links={file} alt="" className="pointer-events-none size-full object-cover" />
              </button>
              {remove}
            </li>
          ) : (
            <li key={file.id} className="relative">
              <button
                type="button"
                aria-label={`Open ${file.mimeType.startsWith('video/') ? 'video' : file.mimeType.startsWith('image/') ? 'photo' : 'file'} ${file.originalFilename}`}
                className={`${box} flex flex-col items-center justify-center gap-1 rounded-md border border-border bg-surface px-1 text-2xs font-bold`}
                onClick={() => void (file.mimeType.startsWith('image/') ? downloadAttachment(projectId, file.id, file.originalFilename) : openFile(projectId, file.id))}
              >
                <Icon name={file.mimeType.startsWith('video/') ? 'clock' : 'file'} className="size-5 text-muted-foreground" />
                <span className="w-full truncate text-center">{file.mimeType.startsWith('video/') ? 'Video' : file.mimeType.startsWith('image/') ? 'Photo: download' : 'Open'}</span>
              </button>
              {remove}
            </li>
          );
        })}
      </ul>
      {viewing !== null && <ImageViewer projectId={projectId} items={items} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />}
    </>
  );
}

/** One photo that opens full size when pressed (for a single photo shown large, such as on the observations screen). */
export function PhotoButton({ projectId, attachmentId, name, caption, context, takenAt, sizeBytes, className, links }: { projectId: string; attachmentId: string; name: string; caption?: string; context?: string; takenAt?: string; sizeBytes?: number; className?: string; links?: ImageLinks }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={`Open photo ${name}`} onClick={() => setOpen(true)} className="block w-full cursor-zoom-in text-left">
        <AttachmentImage projectId={projectId} attachmentId={attachmentId} alt={name} size="medium" {...(links ? { links } : {})} {...(className ? { className } : {})} />
      </button>
      {open && <ImageViewer projectId={projectId} items={[{ id: attachmentId, name, ...(links ? { links } : {}), ...(caption ? { caption } : {}), ...(context ? { context } : {}), ...(takenAt ? { takenAt } : {}), ...(sizeBytes ? { sizeBytes } : {}) }]} index={0} onIndexChange={() => {}} onClose={() => setOpen(false)} />}
    </>
  );
}
