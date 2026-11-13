'use client';

import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { api } from '@/lib/api';
import type { DownloadTicket } from '@/types/api';

/**
 * Stored photos are private. Each time one is shown we ask the backend for a short-lived link, so a copied link stops working and
 * nothing is ever public. A link that has expired by the time the browser loads the photo (a page left open, a photo scrolled into
 * view late) is replaced by a fresh one automatically, once; if that fails too, the photo says so and can be tried again with a tap.
 */
export function AttachmentImage({ projectId, attachmentId, alt, className }: { projectId: string; attachmentId: string; alt: string; className?: string }) {
  const { data, isError, refetch } = useQuery({
    queryKey: ['attachment-link', attachmentId],
    queryFn: () => api<DownloadTicket>(`/projects/${projectId}/attachments/${attachmentId}/download`),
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

  if (isError || failed) {
    return (
      <button type="button" onClick={retry} className={`flex flex-col items-center justify-center gap-0.5 bg-surface px-1 text-center text-2xs font-bold text-muted-foreground ${className ?? ''}`}>
        <span>Photo unavailable</span>
        <span className="font-semibold underline">Tap to retry</span>
      </button>
    );
  }
  if (!data) return <div aria-hidden="true" className={`animate-pulse bg-surface ${className ?? ''}`} />;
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
