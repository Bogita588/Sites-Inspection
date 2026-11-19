'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { errorMessage } from '@/lib/errors';
import { downloadInstructionPdf } from '@/lib/download';
import { useToast } from '@/lib/toast';

/** Prints the instruction as the PLENG Site Instruction form. Anyone who can see the instruction can download it. */
export function InstructionPdfButton({ projectId, instructionId, reference }: { projectId: string; instructionId: string; reference: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    try {
      await downloadInstructionPdf(projectId, instructionId, reference);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={() => void download()} disabled={busy} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs disabled:opacity-60" aria-label={`Download ${reference} as PDF`}>
      <Icon name="file" className="size-4" />
      {busy ? 'Preparing…' : 'Download PDF'}
    </button>
  );
}
