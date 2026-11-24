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
      if (event.key === 'Escape') {
        // The viewer opens over dialogs; Escape closes the viewer only, not the dialog beneath it.
        event.stopImmediatePropagation();
        onClose();
      } else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'Home' && index !== 0) go(-index);
      else if (event.key === 'End' && index !== items.length - 1) go(items.length - 1 - index);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, items.length, onClose]);

  // The small picture of the photo being shown stays in view when the strip is longer than the screen.
  const stripRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    stripRef.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [index]);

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

  const imageClass = zoomed ? 'm-auto max-w-none cursor-zoom-out' : 'm-auto h-auto max-h-full w-auto max-w-full cursor-zoom-in rounded-sm object-contain shadow-2xl';
  const bar = 'flex min-h-11 items-center rounded-lg border border-white/15 bg-white/5 px-3 text-sm font-bold hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-60';
  const arrow = 'absolute top-1/2 flex size-11 -translate-y-1/2 sm:size-12 items-center justify-center rounded-full bg-black/60 ring-1 ring-white/25 backdrop-blur hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white';

  return (
    // The dark area around the panel closes the viewer when pressed: a shortcut. Keyboard users have Escape and the Close button.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <div role="dialog" aria-modal="true" aria-label="Photo viewer" className="fixed inset-0 z-[60] bg-black/80 text-white backdrop-blur-sm sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="mx-auto flex h-full max-w-6xl flex-col overflow-hidden bg-[#0c1230] shadow-2xl sm:rounded-2xl sm:border sm:border-white/10">
        <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 sm:px-4">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{current.context ?? current.name}</p>
            {current.context && <p className="truncate text-xs opacity-70">{current.name}</p>}
          </div>
          <button type="button" aria-pressed={zoomed} onClick={() => setZoomed((value) => !value)} className={bar}>
            {zoomed ? 'Fit to screen' : 'Zoom in'}
          </button>
          <button type="button" disabled={saving} onClick={() => void save()} className={bar}>
            {saving ? 'Saving...' : 'Download'}
          </button>
          <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className="flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
            <Icon name="close" />
          </button>
        </div>

        {/* The stage: every photo is fitted inside it whole, tall or wide, small or large. Zooming shows it at its own size and the stage scrolls. */}
        <div className="relative min-h-0 flex-1 bg-black/50">
          {/* Swiping changes photo: a shortcut. Keyboard users have the arrow keys and the Previous and Next buttons. */}
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
          <div
            className="absolute inset-0 flex overflow-auto"
            onClick={(event) => event.target === event.currentTarget && !zoomed && onClose()}
            onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientX ?? null; }}
            onTouchEnd={(event) => {
              const start = touchStart.current;
              touchStart.current = null;
              const end = event.changedTouches[0]?.clientX;
              if (zoomed || start === null || end === undefined || Math.abs(end - start) < 60) return;
              go(end < start ? 1 : -1);
            }}
          >
            {failed ? (
              <div className="m-auto space-y-3 text-center">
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
                className={imageClass}
              />
            ) : !ticket.data ? (
              <p role="status" className="m-auto text-sm opacity-80">Loading the photo...</p>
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
                className={imageClass}
              />
            )}
          </div>
          {items.length > 1 && (
            <>
              <button type="button" aria-label="Previous photo" onClick={() => go(-1)} className={`${arrow} left-2 sm:left-4`}>
                <Icon name="back" />
              </button>
              <button type="button" aria-label="Next photo" onClick={() => go(1)} className={`${arrow} right-2 rotate-180 sm:right-4`}>
                <Icon name="back" />
              </button>
            </>
          )}
        </div>

        {saveError && <p role="alert" className="px-4 py-2 text-center text-sm font-bold text-red-300">{saveError}</p>}
        <div className="border-t border-white/10 px-4 py-3 text-center">
          {items.length > 1 && <p className="mb-1 inline-block rounded-full bg-white/15 px-3 py-0.5 text-xs font-bold" aria-live="polite">{`${index + 1} of ${items.length}`}</p>}
          <p className="text-sm font-semibold" data-testid="viewer-tagline">{tagline}</p>
          {details && <p className="mt-0.5 text-xs opacity-70">{details}</p>}
        </div>
        {items.length > 1 && (
          <ul ref={stripRef} className="mx-auto flex w-max max-w-full gap-2 overflow-x-auto px-3 pb-3" aria-label="Photos on this record">
            {items.map((item, position) => (
              <li key={item.id} className="shrink-0">
                <button
                  type="button"
                  aria-label={`Show photo ${position + 1}`}
                  aria-current={position === index}
                  onClick={() => position !== index && go(position - index)}
                  className={`flex size-14 items-center justify-center overflow-hidden rounded-lg border-2 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${position === index ? 'border-white bg-white/20' : 'border-transparent bg-white/5 opacity-70 hover:opacity-100'}`}
                >
                  {strip ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.links!.thumbUrl} alt="" className="size-full object-cover" />
                  ) : (
                    position + 1
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
