'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { api } from '@/lib/api';
import { downloadAttachment } from '@/lib/download';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { describeSize } from '@/lib/image';
import { placeholderStyle } from '@/lib/placeholder';
import { preloadImages } from '@/lib/preload';
import type { DownloadTicket, ImageLinks } from '@/types/api';

export interface ViewerItem {
  id: string;
  name: string;
  /** The tagline under the photo: what the person wrote for it, or (for a page of the paper manual) "Page 3 · signed by Peter Mwangi". */
  caption?: string;
  /** Where the photo belongs, for example "Observation OBS-0012 · Block A". Shown at the top, and under the photo when there is no tagline. */
  context?: string;
  /** When it was added and how big it is, for the details line. */
  takenAt?: string;
  sizeBytes?: number;
  /** Links to the smaller sizes, when the server has made them. Without them the photo is fetched at full size. */
  links?: ImageLinks;
}

/**
 * Shows a photo over the page. It steps through the other photos of the same record, zooms, and saves the file to the device.
 * A photo with smaller sizes appears at once (the blurred preview, then the thumbnail it already has, then the medium size) and the
 * full-size one is fetched only when zooming. A photo without them asks for a FRESH link every time it opens, so a page left open
 * for hours never shows a broken photo. The file is never opened from its storage address: Download sends it through the API.
 */
export function ImageViewer({ projectId, items, index, onIndexChange, onClose }: { projectId: string; items: ViewerItem[]; index: number; onIndexChange: (index: number) => void; onClose: () => void }) {
  const current = items[index];
  const [zoomed, setZoomed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triedAgain = useRef(false);
  const [fastFailed, setFastFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const touchStart = useRef<number | null>(null);
  const fast = Boolean(current?.links?.mediumUrl) && !fastFailed;

  const ticket = useQuery({
    queryKey: ['attachment-viewer', current?.id],
    queryFn: () => api<DownloadTicket>(`/projects/${projectId}/attachments/${current!.id}/download`),
    enabled: Boolean(current) && !fast,
    staleTime: 0,
    gcTime: 30_000,
    refetchOnMount: 'always',
  });

  const go = (step: number) => {
    if (items.length < 2) return;
    setZoomed(false);
    setFastFailed(false);
    setSaveError(null);
    triedAgain.current = false;
    onIndexChange((index + step + items.length) % items.length);
  };

  // While one photo is shown, the next and the previous are fetched quietly, so stepping to them is instant.
  useEffect(() => {
    if (items.length < 2) return;
    preloadImages([items[(index + 1) % items.length]?.links?.mediumUrl, items[(index - 1 + items.length) % items.length]?.links?.mediumUrl]);
  }, [index, items]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === 'ArrowRight') go(1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, items.length, onClose]);

  if (!current) return null;
  const failed = !fast && ticket.isError;
  const links = current.links;
  const details = [
    current.takenAt ? formatDateTime(current.takenAt) : null,
    links?.width && links?.height ? `${links.width} \u00d7 ${links.height}` : null,
    current.sizeBytes ? describeSize(current.sizeBytes) : null,
  ].filter(Boolean).join(' \u00b7 ');
  const tagline = current.caption ?? current.context ?? current.name;
  const strip = items.length > 1 && items.every((item) => item.links?.thumbUrl);

  async function save() {
    if (!current || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await downloadAttachment(projectId, current.id, current.name);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Photo viewer" className="fixed inset-0 z-[60] flex flex-col bg-black/90 text-white">
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{current.context ?? current.name}</p>
          {current.context && <p className="truncate text-xs opacity-70">{current.name}</p>}
        </div>
        {items.length > 1 && <p className="text-xs opacity-80" aria-live="polite">{`${index + 1} of ${items.length}`}</p>}
        <button type="button" aria-pressed={zoomed} onClick={() => setZoomed((value) => !value)} className="min-h-11 rounded-md px-3 text-sm font-bold hover:bg-white/10">
          {zoomed ? 'Fit to screen' : 'Zoom in'}
        </button>
        <button type="button" disabled={saving} onClick={() => void save()} className="flex min-h-11 items-center rounded-md px-3 text-sm font-bold hover:bg-white/10 disabled:opacity-60">
          {saving ? 'Saving...' : 'Download'}
        </button>
        <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-md hover:bg-white/10">
          <Icon name="close" />
        </button>
      </div>

      {/* Clicking beside the photo closes it, and swiping changes photo: shortcuts. Keyboard users have Escape, the Close button and the arrow buttons. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div className={`relative flex min-h-0 flex-1 items-center justify-center ${zoomed ? 'overflow-auto' : 'overflow-hidden'}`} onClick={(event) => event.target === event.currentTarget && onClose()} onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => {
          const start = touchStart.current;
          touchStart.current = null;
          const end = event.changedTouches[0]?.clientX;
          if (zoomed || start === null || end === undefined || Math.abs(end - start) < 60) return;
          go(end < start ? 1 : -1);
        }}>
        {failed ? (
          <div className="space-y-3 text-center">
            <p className="text-sm font-bold">This photo could not be loaded.</p>
            <button type="button" onClick={() => void ticket.refetch()} className="pcpc-btn pcpc-btn-secondary min-h-11">Try again</button>
          </div>
        ) : fast && links ? (
          // Clicking the photo zooms it, as a shortcut; keyboard users have the Zoom button in the toolbar.
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
          <img
            key={`${current.id}-${zoomed ? 'large' : 'medium'}`}
            src={zoomed ? (links.largeUrl ?? links.mediumUrl) : links.mediumUrl}
            alt={current.name}
            {...(links.width && links.height ? { width: links.width, height: links.height } : {})}
            // The thumbnail the page already has shows behind the sharper size while it arrives; the blurred preview behind that.
            style={links.thumbUrl ? { backgroundImage: `url(${links.thumbUrl})`, backgroundSize: '100% 100%' } : placeholderStyle(links.placeholder)}
            onClick={() => setZoomed((value) => !value)}
            onError={() => setFastFailed(true)}
            className={zoomed ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in object-contain'}
          />
        ) : !ticket.data ? (
          <p role="status" className="text-sm opacity-80">Loading the photo...</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
          <img
            src={ticket.data.url}
            alt={current.name}
            onClick={() => setZoomed((value) => !value)}
            onError={() => {
              if (triedAgain.current) return;
              triedAgain.current = true;
              void ticket.refetch();
            }}
            className={zoomed ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in object-contain'}
          />
        )}
        {items.length > 1 && (
          <>
            <button type="button" aria-label="Previous photo" onClick={() => go(-1)} className="absolute left-2 flex size-12 items-center justify-center rounded-full bg-black/50 hover:bg-black/70">
              <Icon name="back" />
            </button>
            <button type="button" aria-label="Next photo" onClick={() => go(1)} className="absolute right-2 flex size-12 rotate-180 items-center justify-center rounded-full bg-black/50 hover:bg-black/70">
              <Icon name="back" />
            </button>
          </>
        )}
      </div>

      {saveError && <p role="alert" className="px-4 py-2 text-center text-sm font-bold text-red-300">{saveError}</p>}
      <div className="space-y-1 px-4 py-3 text-center">
        <p className="text-sm font-semibold" data-testid="viewer-tagline">{tagline}</p>
        {details && <p className="text-xs opacity-70">{details}</p>}
      </div>
      {strip && (
        <ul className="flex justify-center gap-2 overflow-x-auto px-3 pb-3" aria-label="Photos on this record">
          {items.map((item, position) => (
            <li key={item.id}>
              <button
                type="button"
                aria-label={`Show photo ${position + 1}`}
                aria-current={position === index}
                onClick={() => position !== index && go(position - index)}
                className={`size-14 overflow-hidden rounded-md border-2 ${position === index ? 'border-white' : 'border-transparent opacity-60 hover:opacity-100'}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.links!.thumbUrl} alt="" className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
