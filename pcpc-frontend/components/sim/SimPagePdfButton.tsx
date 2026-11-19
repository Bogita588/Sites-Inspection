'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { downloadSimPagePdf } from '@/lib/download';
import { errorMessage } from '@/lib/errors';

/**
 * Prints this inspection's page of the manual as a PDF: the observations and instructions with their photos, each instruction with its
 * history, and the scanned pages of the paper manual. The server fills it with what this person may read, so anyone who can open the
 * page can print it.
 */
export function SimPagePdfButton({ projectId, visitId, reference }: { projectId: string; visitId: string; reference: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await downloadSimPagePdf(projectId, visitId, `${reference}-SIM`);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={() => void download()} disabled={busy} className="pcpc-btn pcpc-btn-secondary min-h-11 text-sm disabled:opacity-60" aria-label={`Download ${reference} as PDF`}>
        <Icon name="file" className="size-4" />
        {busy ? 'Preparing the PDF\u2026' : 'Download PDF'}
      </button>
      {error && <p role="alert" className="max-w-xs text-right text-sm font-semibold text-danger">{error}</p>}
    </div>
  );
}
