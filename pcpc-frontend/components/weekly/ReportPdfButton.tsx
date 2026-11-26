'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { downloadReportPdf } from '@/lib/download';
import { errorMessage } from '@/lib/errors';

/** The weekly report as a PDF. The server prints what this person may read, with the PLENG letterhead. */
export function ReportPdfButton({ projectId, reportId, name, label = 'Download PDF', className = 'pcpc-btn pcpc-btn-secondary min-h-11 text-sm' }: { projectId: string; reportId: string; name: string; label?: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await downloadReportPdf(projectId, reportId, name);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={() => void download()} disabled={busy} className={`${className} disabled:opacity-60`}>
        <Icon name="file" className="size-4" />
        {busy ? 'Preparing the PDF…' : label}
      </button>
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
    </div>
  );
}
