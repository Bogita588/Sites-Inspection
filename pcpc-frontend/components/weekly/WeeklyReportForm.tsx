'use client';

import { useMemo, useState } from 'react';

import { WeekRecords } from '@/components/weekly/WeekRecords';
import { ActivitiesEditor, BulletsEditor, EmergencyEditor, IntroEditor, LabourEditor, PpeEditor, TargetsEditor, RowsEditor, SummaryEditor, WeatherEditor, ROWS, type EditorProps } from '@/components/weekly/SectionEditors';
import { EntryFiles } from '@/components/sim/SimEntries';
import { AddPhotos } from '@/components/ui/AddPhotos';
import { Badge } from '@/components/ui/Badge';
import { ReportPdfButton } from '@/components/weekly/ReportPdfButton';
import { formatDate } from '@/lib/format';
import { useAttachments } from '@/lib/queries';
import { STATUS_LABEL, STATUS_TONE, dayForToday, dayLong, progressCount, sectionNote, workingDays } from '@/lib/weekly-report';
import type { ApiProgressReportDetail, ApiReportTemplate, SectionData, SectionKey } from '@/types/api';

interface Props {
  projectId: string;
  report: ApiProgressReportDetail;
  template: ApiReportTemplate;
  /** Saves one section. Throws when it fails (the reason was shown), so the editor keeps what was typed. */
  onSaveSection: (key: SectionKey, data: SectionData) => Promise<void>;
  onSend: () => void;
  /** Leave the form and see the report as the project manager will. */
  onLeave: () => void;
  /** Today, as YYYY-MM-DD. Passed in so tests are not tied to the clock. */
  today: string;
}

const BULLET_SECTIONS: Partial<Record<SectionKey, { what: string }>> = { qualityChecks: { what: 'quality checks' }, qualityAssurance: { what: 'quality assurance entries' }, matters: { what: 'matters arising' } };

/**
 * The clerk of works' weekly report on a phone: every section with where it stands, the "Today" shortcuts for the daily entries, and
 * one section open at a time. Each section saves on its own, so a lost signal costs at most the section being typed.
 */
export function WeeklyReportForm({ projectId, report, template, onSaveSection, onSend, onLeave, today }: Props) {
  const [open, setOpen] = useState<SectionKey | null>(null);
  const days = useMemo(() => workingDays(report.periodStart, report.periodEnd), [report.periodStart, report.periodEnd]);
  const [day, setDay] = useState(() => dayForToday(days, today));
  const required = useMemo(() => new Set(template.sections.filter((s) => s.required).map((s) => s.key)), [template]);
  const { done, total } = progressCount(report, required);
  const sections = report.content?.sections ?? {};
  const choices = template.choices;
  const openAt = (key: SectionKey, forDay?: string) => { if (forDay) setDay(forDay); setOpen(key); };
  const todayDay = dayForToday(days, today);

  if (open) {
    const definition = template.sections.find((s) => s.key === open)!;
    const props: EditorProps = { data: sections[open], days, day, onDay: setDay, choices, onSave: (data) => onSaveSection(open, data), onBack: () => setOpen(null) };
    // Keyed by the section and the report's version so a fresh copy from the server (another device) replaces what is on screen.
    const key = `${open}-${report.version}`;
    return (
      <div className="space-y-4">
        {open === 'intro' && <IntroEditor key={key} {...props} />}
        {open === 'activities' && <ActivitiesEditor key={key} {...props} />}
        {open === 'targets' && <TargetsEditor key={key} {...props} lines={report.derived?.targets ?? []} />}
        {open === 'summary' && <SummaryEditor key={key} {...props} />}
        {open === 'labour' && <LabourEditor key={key} {...props} />}
        {open === 'weather' && <WeatherEditor key={key} {...props} />}
        {open === 'ppe' && <PpeEditor key={key} {...props} />}
        {open === 'emergencyPlan' && <EmergencyEditor key={key} {...props} />}
        {BULLET_SECTIONS[open] && <BulletsEditor key={key} {...props} number={definition.number} title={definition.title} what={BULLET_SECTIONS[open]!.what} />}
        {open === 'instructions' && <WeekRecords derived={report.derived} />}
        {open in ROWS && <RowsEditor key={key} {...props} kind={open} />}
        {open === 'photos' && <PhotosSection projectId={projectId} report={report} onBack={() => setOpen(null)} />}
      </div>
    );
  }

  const remaining = total - done;
  return (
    <div className="space-y-4">
      <header className="pcpc-card bg-card p-4">
        <p className="pcpc-eyebrow">{report.documentNumber}</p>
        <h1 className="text-lg font-bold">{`Week ${String(report.weekNumber ?? '').padStart(2, '0')}`}</h1>
        <p className="text-sm text-muted-foreground">{`${formatDate(report.periodStart)} to ${formatDate(report.periodEnd)}`}</p>
        <div className="mt-2 flex flex-wrap gap-2"><Badge tone={report.status === 'returned' ? 'danger' : 'warning'}>{report.status === 'returned' ? 'Returned' : 'Draft'}</Badge></div>
        {report.status === 'returned' && report.decisionReason && <p role="status" className="mt-3 rounded-md border border-danger/30 bg-danger-soft p-3 text-sm">{`The project manager returned this: ${report.decisionReason}`}</p>}
        <p className="mt-3 text-sm font-semibold">{`${done} of ${total} sections complete`}</p>
        <div role="progressbar" aria-label="Sections complete" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="mt-1 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      </header>

      <section aria-label="Today" className="pcpc-card bg-card p-4">
        <h2 className="mb-2 text-sm font-bold">{`Today, ${dayLong(todayDay)}`}</h2>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => openAt('labour', todayDay)}>Labour today</button>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => openAt('weather', todayDay)}>Weather today</button>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => openAt('materials', todayDay)}>Add a delivery</button>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => openAt('photos')}>Add a photo</button>
        </div>
      </section>

      <ul aria-label="Sections" className="pcpc-card divide-y divide-border overflow-hidden bg-card">
        {template.sections.map((section) => {
          const status = report.completeness?.[section.key] ?? 'not_started';
          const note = sectionNote(section.key, sections[section.key], report.derived);
          return (
            <li key={section.key}>
              <button type="button" onClick={() => setOpen(section.key)} className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-accent">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{`${section.number} ${section.title}`}</span>
                  <span className="block truncate text-xs text-muted-foreground">{note || (section.required ? 'Required' : 'Optional')}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2"><Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge><span aria-hidden="true" className="text-lg text-muted-foreground">{'\u203a'}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">The cover, the project details and this week&apos;s site instructions are filled in for you.</p>

      <div className="sticky bottom-0 -mx-1 space-y-2 border-t border-border bg-card px-1 pt-3">
        <ReportPdfButton projectId={projectId} reportId={report.id} name={report.documentNumber ?? report.reference} label="Preview PDF" className="pcpc-btn pcpc-btn-secondary min-h-11 w-full text-sm" />
        <div className="flex gap-2">
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1" onClick={onLeave}>Done for now</button>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 flex-1 disabled:opacity-60" disabled={remaining > 0} onClick={onSend}>{report.status === 'returned' ? 'Send again' : 'Send to the PM'}</button>
        </div>
        {remaining > 0 && <p className="text-xs text-muted-foreground">{`${remaining} section${remaining === 1 ? '' : 's'} to finish before you can send.`}</p>}
      </div>
    </div>
  );
}

function PhotosSection({ projectId, report, onBack }: { projectId: string; report: ApiProgressReportDetail; onBack: () => void }) {
  const files = useAttachments(projectId, 'progress_report', report.id);
  return (
    <div className="space-y-4">
      <div><p className="pcpc-eyebrow">Section 7</p><h2 className="text-lg font-bold">Progress photographs</h2></div>
      <p className="text-sm text-muted-foreground">At least one photograph is needed. Photos are shrunk before they go up, so they work on a weak signal. A short caption for each is optional.</p>
      <AddPhotos projectId={projectId} entityType="progress_report" entityId={report.id} reference={report.reference} />
      {files.data && files.data.length > 0 ? <EntryFiles projectId={projectId} files={files.data} /> : <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">No photographs yet.</p>}
      <div className="sticky bottom-0 -mx-1 border-t border-border bg-card px-1 pt-3"><button type="button" onClick={onBack} className="pcpc-btn pcpc-btn-primary min-h-11 w-full">Back to the sections</button></div>
    </div>
  );
}
