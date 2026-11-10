'use client';

import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import type { DownloadTicket } from '@/types/api';

/**
 * Stored photos are private. Each time one is shown we ask the backend for a short-lived link
 * (valid a few minutes), so a copied link stops working and nothing is ever public.
 */
export function AttachmentImage({ projectId, attachmentId, alt, className }: { projectId: string; attachmentId: string; alt: string; className?: string }) {
  const { data, isError } = useQuery({
    queryKey: ['attachment-link', attachmentId],
    queryFn: () => api<DownloadTicket>(`/projects/${projectId}/attachments/${attachmentId}/download`),
    staleTime: 4 * 60_000,
  });

  if (isError) return <div className={`flex items-center justify-center bg-surface text-2xs text-muted-foreground ${className ?? ''}`}>Photo unavailable</div>;
  if (!data) return <div aria-hidden="true" className={`animate-pulse bg-surface ${className ?? ''}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={data.url} alt={alt} loading="lazy" className={className} />;
}
