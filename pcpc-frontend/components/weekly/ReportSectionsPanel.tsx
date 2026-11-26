'use client';

import { Switch } from '@/components/ui/Switch';
import { useReportTemplate, useSetReportSections } from '@/lib/queries';
import { useSave } from '@/lib/use-save';

/** The project manager chooses which optional sections the clerk of works' weekly report has on this project. */
export function ReportSectionsPanel({ projectId }: { projectId: string }) {
  const template = useReportTemplate(projectId);
  const set = useSetReportSections(projectId);
  const save = useSave();
  const optional = template.data?.optional ?? [];
  const enabled = template.data?.enabled ?? [];
  if (optional.length === 0) return null;
  return (
    <section className="pcpc-card mb-5 max-w-xl p-4" aria-labelledby="report-sections">
      <h2 id="report-sections" className="pcpc-eyebrow mb-1">Extra sections in the weekly report</h2>
      <p className="mb-3 text-xs text-muted-foreground">The standard report is always there. Switch on what this project also needs; the clerk of works sees it in the next report they open. These sections never hold up sending.</p>
      <ul className="divide-y divide-border">
        {optional.map((section) => (
          <li key={section.key} className="flex items-center justify-between gap-4 py-3">
            <span className="text-sm font-semibold">{`${section.number} ${section.title}`}</span>
            <Switch
              on={enabled.includes(section.key)}
              label={section.title}
              disabled={set.isPending}
              onChange={(next) => void save(async () => void (await set.mutateAsync(next ? [...enabled, section.key] : enabled.filter((key) => key !== section.key))), next ? 'Switched on.' : 'Switched off.').catch(() => undefined)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
