import { apiBlob } from '@/lib/api';

/** Hands a file to the browser as a download. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The printed Site Instruction, for the people who may see the instruction. */
export async function downloadInstructionPdf(projectId: string, instructionId: string, fallbackName: string): Promise<void> {
  const { blob, filename } = await apiBlob(`/projects/${projectId}/instructions/${instructionId}/pdf`);
  saveBlob(blob, filename ?? `${fallbackName}.pdf`);
}

/**
 * Saves a stored file to the device. The file is sent through the API, so the person never sees where it is kept, and a photo is named
 * after its project and record (PRJ-0012_instruction_photo-2.jpg) rather than after what the phone called it.
 */
export async function downloadAttachment(projectId: string, attachmentId: string, fallbackName: string): Promise<void> {
  const { blob, filename } = await apiBlob(`/projects/${projectId}/attachments/${attachmentId}/file`);
  saveBlob(blob, filename ?? fallbackName);
}
