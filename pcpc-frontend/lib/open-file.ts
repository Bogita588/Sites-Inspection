import { api } from '@/lib/api';
import type { DownloadTicket } from '@/types/api';

/** Opens a stored file (a PDF, a video, any photo's original) in a new tab, using a fresh short-lived link. */
export async function openFile(projectId: string, attachmentId: string): Promise<void> {
  const ticket = await api<DownloadTicket>(`/projects/${projectId}/attachments/${attachmentId}/download`);
  window.open(ticket.url, '_blank', 'noopener,noreferrer');
}
