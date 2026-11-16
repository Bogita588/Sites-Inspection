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
