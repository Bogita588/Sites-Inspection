'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { downloadSimBookPdf } from '@/lib/download';
import { errorMessage } from '@/lib/errors';

/**
 * Prints the whole Site Instruction Book as one PDF: a cover, a contents list and every inspection's page. The days are optional (without
 * them every inspection is printed). The server fills it with what this person may read, so anyone who can open the book can print it.
 */
export function DownloadBookDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [scans, setScans] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (from && to && from > to) return setProblem('The first day cannot be after the last day.');
    setProblem(null);
    setBusy(true);
    try {
      await downloadSimBookPdf(projectId, { ...(from ? { from } : {}), ...(to ? { to } : {}), scans }, 'Site-Instruction-Book');
      onClose();
    } catch (failure) {
      setProblem(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Download the Site Instruction Book" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm">One PDF with a cover, a contents list and the page of every inspection, oldest first. Leave the days empty to print them all.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From (optional)">
            <input type="date" className="pcpc-input" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label="To (optional)">
            <input type="date" className="pcpc-input" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
          </Field>
        </div>
        <div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" className="size-5" checked={scans} aria-describedby="book-scans-hint" onChange={(event) => setScans(event.target.checked)} />
            Include the paper manual pages
          </label>
          <p id="book-scans-hint" className="pl-8 text-sm text-muted-foreground">The scanned pages, one to a page. Leave this off for a shorter file.</p>
        </div>
        {busy && <p role="status" className="text-sm text-muted-foreground">Preparing the PDF. A long book can take a minute.</p>}
        {problem && <p role="alert" className="text-sm font-semibold text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={busy} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{busy ? 'Preparing\u2026' : 'Download PDF'}</button>
        </div>
      </form>
    </Modal>
  );
}
