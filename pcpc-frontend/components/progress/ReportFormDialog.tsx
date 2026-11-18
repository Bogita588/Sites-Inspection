'use client';

import { useState } from 'react';

import { EvidencePicker } from '@/components/sim/EvidencePicker';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { emptyReportForm, formFromReport, parsePercent, reportFormProblem, sendProblem, type ReportForm } from '@/lib/progress';
import { REPORT_KIND_LABEL, formatDate } from '@/lib/format';
import type { ApiProgressReport, ApiReportRequest } from '@/types/api';

interface Props {
  /** Present when an existing draft, or a returned report, is being corrected. */
  report?: ApiProgressReport;
  /** Present when the report answers a request: its period is filled in and the report is linked to it. */
  request?: ApiReportRequest;
  /** Saves the report (and, when asked, sends it). Throws when it fails; the dialog then stays open with everything typed. */
  onSave: (form: ReportForm, options: { send: boolean }) => Promise<void>;
  onClose: () => void;
}

/**
 * Writing a field report: the period, how far along the work is, what was done, and any delays. The percentage is the author's own
 * figure (REPORTED); the project manager's is set separately at sign-off.
 */
export function ReportFormDialog({ report, request, onSave, onClose }: Props) {
  const [form, setForm] = useState<ReportForm>(() => {
    if (report) return formFromReport(report);
    const blank = emptyReportForm();
    return request ? { ...blank, periodStart: request.periodStart, periodEnd: request.periodEnd, requestId: request.id } : blank;
  });
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = <K extends keyof ReportForm>(key: K, value: ReportForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  const percent = parsePercent(form.percent);
  const cannotSend = sendProblem({ narrative: form.narrative, reportedPercent: typeof percent === 'number' ? percent : null });
  const resend = report?.status === 'returned';

  async function save(send: boolean) {
    if (saving) return;
    const invalid = reportFormProblem(form) ?? (send ? cannotSend : null);
    if (invalid) return setProblem(invalid);
    setProblem(null);
    setSaving(true);
    try {
      await onSave(form, { send });
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  const setItem = (index: number, changes: Partial<ReportForm['workItems'][number]>) =>
    set('workItems', form.workItems.map((item, position) => (position === index ? { ...item, ...changes } : item)));

  return (
    <Modal title={report ? `Edit ${report.reference}` : 'New field report'} onClose={onClose} wide>
      <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save(true); }}>
        {request && <p className="rounded-md border border-border bg-sunken p-3 text-xs">{`This answers the ${REPORT_KIND_LABEL[request.kind].toLowerCase()} requested for ${formatDate(request.periodStart)} to ${formatDate(request.periodEnd)}, due ${formatDate(request.dueDate)}.`}</p>}
        {resend && report?.decisionReason && <p className="rounded-md border border-danger/30 bg-danger-soft p-3 text-xs">{`Returned by the project manager: ${report.decisionReason}`}</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Period from" required>
            <input type="date" className="pcpc-input" value={form.periodStart} onChange={(event) => set('periodStart', event.target.value)} />
          </Field>
          <Field label="Period to" required>
            <input type="date" className="pcpc-input" value={form.periodEnd} onChange={(event) => set('periodEnd', event.target.value)} />
          </Field>
          <Field label="Overall percentage complete" hint="Your own figure for the whole project.">
            <input className="pcpc-input" inputMode="decimal" value={form.percent} onChange={(event) => set('percent', event.target.value)} />
          </Field>
        </div>
        <Field label="What was done in this period?" required>
          <textarea className="pcpc-input h-auto py-2" rows={4} maxLength={10000} value={form.narrative} onChange={(event) => set('narrative', event.target.value)} />
        </Field>

        <fieldset className="space-y-2">
          <legend className="pcpc-eyebrow mb-1">Work items (optional)</legend>
          {form.workItems.map((item, index) => (
            <div key={index} className="flex items-center gap-2">
              <input className="pcpc-input min-w-0 flex-1" aria-label={`Work item ${index + 1} name`} placeholder="For example: Superstructure" value={item.name} onChange={(event) => setItem(index, { name: event.target.value })} />
              <input className="pcpc-input w-24" aria-label={`Work item ${index + 1} percentage`} inputMode="decimal" placeholder="%" value={item.percent} onChange={(event) => setItem(index, { percent: event.target.value })} />
              <button type="button" aria-label={`Remove work item ${index + 1}`} className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface" onClick={() => set('workItems', form.workItems.filter((_, position) => position !== index))}>
                <Icon name="close" className="size-4" />
              </button>
            </div>
          ))}
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => set('workItems', [...form.workItems, { name: '', percent: '' }])}>
            <Icon name="plus" className="size-4" />
            Add a work item
          </button>
        </fieldset>

        <Field label="Delays and constraints (optional)">
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={5000} value={form.delays} onChange={(event) => set('delays', event.target.value)} />
        </Field>
        <EvidencePicker label={report ? 'Add more photos, videos or PDFs' : 'Photos, videos or PDFs'} files={form.files} onChange={(files) => set('files', files)} />

        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="sticky bottom-0 -mx-1 flex flex-col-reverse gap-2 border-t border-border bg-card px-1 pt-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="button" disabled={saving} onClick={() => void save(false)} className="pcpc-btn pcpc-btn-secondary min-h-11 disabled:opacity-60">Save draft</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Saving\u2026' : resend ? 'Save and send again' : 'Save and send to the PM'}</button>
        </div>
      </form>
    </Modal>
  );
}
