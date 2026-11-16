import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import type { CalendarItem, ItemKind } from '@/lib/calendar';

export const KIND_LABEL: Record<ItemKind, string> = {
  inspection: 'Inspection',
  instruction_due: 'Deadline',
  project_start: 'Project start',
  project_end: 'Project end',
  inspection_done: 'Inspection held',
  instruction_done: 'Instruction done',
};

/** Soft tones that match the flags on the Schedule panel: blue for inspections, amber for deadlines, green for a start. Red once it is late. */
const CHIP: Record<ItemKind, string> = {
  inspection: 'bg-info-soft text-info',
  instruction_due: 'bg-warning-soft text-warning',
  project_start: 'bg-success/15 text-success',
  project_end: 'bg-secondary text-secondary-foreground',
  inspection_done: 'bg-secondary text-secondary-foreground',
  instruction_done: 'bg-secondary text-secondary-foreground',
};
const DOT: Record<ItemKind, string> = { inspection: 'bg-info', instruction_due: 'bg-warning', project_start: 'bg-success', project_end: 'bg-muted-foreground', inspection_done: 'bg-muted-foreground', instruction_done: 'bg-muted-foreground' };
const EDGE: Record<ItemKind, string> = { inspection: 'border-info', instruction_due: 'border-warning', project_start: 'border-success', project_end: 'border-muted-foreground', inspection_done: 'border-muted-foreground', instruction_done: 'border-muted-foreground' };

export const chipTone = (item: Pick<CalendarItem, 'kind' | 'overdue'>) => (item.overdue ? 'bg-danger/15 text-danger' : CHIP[item.kind]);
export const dotTone = (item: Pick<CalendarItem, 'kind' | 'overdue'>) => (item.overdue ? 'bg-danger' : DOT[item.kind]);

/** One thing on a day, as a row that opens it. */
export function CalendarItemRow({ item, href, showProject = true }: { item: CalendarItem; href: string; showProject?: boolean }) {
  const edge = item.overdue ? 'border-danger' : EDGE[item.kind];
  const icon = item.kind === 'inspection' || item.kind === 'inspection_done' ? 'clipboard' : item.kind === 'instruction_due' || item.kind === 'instruction_done' ? 'alert' : 'calendar';
  return (
    <Link href={href} className={`flex gap-3 rounded-lg border-l-4 bg-card px-3 py-2.5 shadow-xs ring-1 ring-border transition hover:bg-accent ${edge}`}>
      <span className={`mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full ${chipTone(item)}`} aria-hidden>
        <Icon name={icon} className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 text-2xs font-bold tracking-wide text-muted-foreground uppercase">
          <span>{item.overdue ? `${KIND_LABEL[item.kind]} · late` : KIND_LABEL[item.kind]}</span>
          {item.time && <span>{item.time}</span>}
        </span>
        <span className="block truncate text-sm font-bold">{item.title}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {[item.kind === 'project_start' || item.kind === 'project_end' ? null : item.reference, showProject ? item.projectName : null, item.detail].filter(Boolean).join(' · ')}
        </span>
      </span>
    </Link>
  );
}
