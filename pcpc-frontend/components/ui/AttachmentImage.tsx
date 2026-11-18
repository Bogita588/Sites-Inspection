'use client';

import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { api } from '@/lib/api';
import { placeholderStyle } from '@/lib/placeholder';
import type { DownloadTicket, ImageLinks } from '@/types/api';

/**
 * A stored photo. Photos are private. When the server has made the smaller sizes, their links arrive with the record, so the photo shows
 * straight away: a blurred preview first, then the thumbnail (or the medium size, for a photo shown large). Nothing more is asked of
 * the API. Without them (a photo uploaded before they existed, or one that could not be processed) it asks for a short-lived link to the
 * full photo, as it always did. If a link has expired by the time the browser loads it (a page left open), it quietly falls back to
 * that, once; if that fails too, the photo says so and can be tried again with a tap.
 */
export function AttachmentImage({ projectId, attachmentId, alt, className, links, size = 'thumb' }: { projectId: string; attachmentId: string; alt: string; className?: string; links?: ImageLinks | null; size?: 'thumb' | 'medium' }) {
  const fast = size === 'medium' ? (links?.mediumUrl ?? links?.thumbUrl) : links?.thumbUrl;
  const [fastFailed, setFastFailed] = useState(false);
  const useFast = Boolean(fast) && !fastFailed;

  const { data, isError, refetch } = useQuery({
    queryKey: ['attachment-link', attachmentId],
    queryFn: () => api<DownloadTicket>(`/projects/${projectId}/attachments/${attachmentId}/download`),
    enabled: !useFast,
    // A little under the link's life, so a cached link is never one that has already run out.
    staleTime: 3 * 60_000,
  });
  const triedAgain = useRef(false);
  const [failed, setFailed] = useState(false);

  const retry = () => {
    triedAgain.current = false;
    setFailed(false);
    void refetch();
  };

  if (useFast) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fast}
        alt={alt}
        loading="lazy"
        decoding="async"
        {...(links?.width && links.height ? { width: links.width, height: links.height } : {})}
        style={placeholderStyle(links?.placeholder)}
        className={className}
        onError={() => setFastFailed(true)}
      />
    );
  }

  if (isError || failed) {
    return (
      <button type="button" onClick={retry} className={`flex flex-col items-center justify-center gap-0.5 bg-surface px-1 text-center text-2xs font-bold text-muted-foreground ${className ?? ''}`}>
        <span>Photo unavailable</span>
        <span className="font-semibold underline">Tap to retry</span>
      </button>
    );
  }
  if (!data) return <div aria-hidden="true" style={placeholderStyle(links?.placeholder)} className={`animate-pulse bg-surface ${className ?? ''}`} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={data.url}
      alt={alt}
      loading="lazy"
      className={className}
      onError={() => {
        if (triedAgain.current) return setFailed(true);
        triedAgain.current = true;
        void refetch();
      }}
    />
  );
}
