'use client';

import Link from 'next/link';
import { useState } from 'react';

import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { VISIT_TYPE_LABEL } from '@/lib/format';
import { matchesFilter, orderSchedule, scheduleKind, summarise, type ScheduleFilter, type ScheduleKind } from '@/lib/schedule';
import type { ApiOverviewInspection } from '@/types/api';

// One format everywhere (16 Nov, 14:00), whatever the computer's language is set to.
const time = (value: string) => new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const day = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** The flag on a row. Today's has the strongest colour, so it cannot be missed. */
function Flag({ inspection, kind }: { inspection: ApiOverviewInspection; kind: ScheduleKind }) {
  const base = 'inline-flex min-w-24 items-center justify-center rounded-md px-2 py-1 text-2xs font-bold tracking-wide uppercase';
  if (kind === 'today') return <span className={`${base} bg-attention text-attention-foreground`}>{`Today ${time(inspection.scheduledAt!)}`}</span>;
  if (kind === 'overdue') return <span className={`${base} bg-danger/15 text-danger`}>{`Was ${day(inspection.scheduledAt!)}`}</span>;
  if (kind === 'upcoming') return <span className={`${base} bg-info-soft text-info`}>{`Scheduled ${day(inspection.scheduledAt!)}`}</span>;
  return <span className={`${base} bg-success/15 text-success`}>Open</span>;
}

/**
 * The person's open inspections across their projects. Each has a flag: TODAY (strongest) when it is scheduled for today, a date when it
 * is scheduled, "was <date>" when it is still open after its day, and OPEN when it has no date. The chips filter the list.
 */
export function SchedulePanel({ inspections, now }: { inspections: ApiOverviewInspection[]; now?: Date }) {
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const moment = now ?? new Date();
  const summary = summarise(inspections, moment);
  const rows = orderSchedule(inspections, moment).filter((inspection) => matchesFilter(inspection, filter, moment));
  const chips: { key: ScheduleFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All open', count: summary.open },
    { key: 'today', label: 'Today', count: summary.today },
    { key: 'scheduled', label: 'Scheduled', count: summary.today + summary.upcoming + summary.overdue },
    { key: 'open', label: 'No date', count: summary.undated },
  ];

  return (
    <section aria-label="Schedule" className="pcpc-card overflow-hidden border-t-4 border-t-info">
      <div className="border-b border-border bg-info-soft p-3 md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">Schedule</h2>
          <Link href="/calendar" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
            <Icon name="calendar" className="size-4" />
            Open calendar
          </Link>
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Your open site inspections.{summary.overdue > 0 ? ` ${summary.overdue} still open after the day they were scheduled.` : ''}
        </p>
        <div role="group" aria-label="Filter the schedule" className="mt-3 flex flex-wrap gap-2">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-pressed={filter === chip.key}
              onClick={() => setFilter(chip.key)}
              className={`pcpc-btn min-h-11 text-xs ${filter === chip.key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}
            >
              {`${chip.label} (${chip.count})`}
            </button>
          ))}
        </div>
      </div>

      {inspections.length === 0 ? (
        <div className="p-4">
          <EmptyState title="Nothing is open">When an inspection is opened on one of your projects, it appears here.</EmptyState>
        </div>
      ) : rows.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">No inspections match this filter.</p>
      ) : (
        <ul className="max-h-[44dvh] divide-y divide-border overflow-y-auto">
          {rows.map((inspection) => {
            const kind = scheduleKind(inspection, moment);
            return (
              <li key={inspection.id}>
                <Link href={`/projects/${inspection.projectId}/sim/${inspection.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3 hover:bg-accent md:px-4">
                  <Flag inspection={inspection} kind={kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{inspection.purpose}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[`${inspection.reference}`, `${inspection.projectName} (${inspection.projectReference})`, inspection.locationText, VISIT_TYPE_LABEL[inspection.visitType]].filter(Boolean).join(' \u00b7 ')}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
