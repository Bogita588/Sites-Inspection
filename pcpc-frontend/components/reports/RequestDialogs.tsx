'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { REPORT_KIND_LABEL, REQUEST_ROLE_LABEL } from '@/lib/format';
import { periodFor, requestProblem } from '@/lib/report-requests';
import type { ReportKind, ReportRequestRole } from '@/types/api';

export interface RequestValues {
  requestedFromRole: ReportRequestRole;
  kind: ReportKind;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  note?: string;
}

/** Runs the action, refusing first with a reason; stays open with everything typed when it fails (the reason was shown by the caller). */
function useAttempt(onClose: () => void) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function attempt(invalid: string | null, run: () => Promise<void>) {
    if (saving) return;
    if (invalid) return setProblem(invalid);
    setProblem(null);
    setSaving(true);
    try {
      await run();
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }
  return { saving, problem, attempt };
}

const Footer = ({ onClose, saving, label, busy }: { onClose: () => void; saving: boolean; label: string; busy: string }) => (
  <div className="flex justify-end gap-2 border-t border-border pt-4">
    <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
    <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? busy : label}</button>
  </div>
);

/** The project manager asks for a report: from whom, what kind, which period, by when. `initial` carries the suggestion for "the next one". */
export function RequestReportDialog({
  initial,
  hasClerkOfWorks,
  onConfirm,
  onClose,
}: {
  initial?: Partial<RequestValues> | undefined;
  hasClerkOfWorks: boolean;
  onConfirm: (values: RequestValues) => Promise<void>;
  onClose: () => void;
}) {
  const [form, setForm] = useState<RequestValues>(() => ({
    requestedFromRole: 'contractor_representative',
    kind: 'weekly',
    ...periodFor(initial?.kind ?? 'weekly'),
    ...initial,
  }));
  const [note, setNote] = useState('');
  const { saving, problem, attempt } = useAttempt(onClose);
  const set = <K extends keyof RequestValues>(key: K, value: RequestValues[K]) => setForm((current) => ({ ...current, [key]: value }));
  // Choosing another kind suggests the period that usually goes with it. It can still be changed.
  const chooseKind = (kind: ReportKind) => setForm((current) => ({ ...current, kind, ...(kind === 'special' ? {} : periodFor(kind)) }));

  return (
    <Modal title="Request a report" onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); void attempt(requestProblem(form), () => onConfirm({ ...form, ...(note.trim() ? { note: note.trim() } : {}) })); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From" required>
            <select className="pcpc-input" value={form.requestedFromRole} onChange={(event) => set('requestedFromRole', event.target.value as ReportRequestRole)}>
              <option value="contractor_representative">{REQUEST_ROLE_LABEL.contractor_representative}</option>
              {hasClerkOfWorks && <option value="clerk_of_works">{REQUEST_ROLE_LABEL.clerk_of_works}</option>}
            </select>
          </Field>
          <Field label="Kind of report" required>
            <select className="pcpc-input" value={form.kind} onChange={(event) => chooseKind(event.target.value as ReportKind)}>
              {(Object.keys(REPORT_KIND_LABEL) as ReportKind[]).map((kind) => <option key={kind} value={kind}>{REPORT_KIND_LABEL[kind]}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Period from" required>
            <input type="date" className="pcpc-input" value={form.periodStart} onChange={(event) => set('periodStart', event.target.value)} />
          </Field>
          <Field label="Period to" required>
            <input type="date" className="pcpc-input" value={form.periodEnd} onChange={(event) => set('periodEnd', event.target.value)} />
          </Field>
          <Field label="Due by" required>
            <input type="date" className="pcpc-input" value={form.dueDate} onChange={(event) => set('dueDate', event.target.value)} />
          </Field>
        </div>
        <Field label="Note (optional)" hint="Anything they should cover or include.">
          <textarea className="pcpc-input h-auto py-2" rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <Footer onClose={onClose} saving={saving} label="Send request" busy="Sending…" />
      </form>
    </Modal>
  );
}

/** The person it was asked from says there is nothing to report for the period. */
export function SkipRequestDialog({ title, onConfirm, onClose }: { title: string; onConfirm: (reason: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const { saving, problem, attempt } = useAttempt(onClose);
  return (
    <Modal title={title} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); void attempt(reason.trim().length < 3 ? 'Say why there is no report, in a few words.' : null, () => onConfirm(reason.trim())); }}>
        <p className="text-sm">The project manager will see that there is no report for this period, with your reason.</p>
        <Field label="Why is there no report?" required>
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <Footer onClose={onClose} saving={saving} label="Confirm" busy="Saving…" />
      </form>
    </Modal>
  );
}
