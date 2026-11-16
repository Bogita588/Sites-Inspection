import Link from 'next/link';

import { formatDate } from '@/lib/format';
import type { Timeline } from '@/lib/calendar';

/**
 * Every project as a bar from its start to its planned end, on one shared axis so they can be compared by eye. Days granted as an
 * extension continue the bar in amber. A line marks today.
 */
export function ProjectTimelines({ timeline }: { timeline: Timeline }) {
  if (timeline.rows.length === 0 && timeline.undated.length === 0) return null;
  return (
    <section aria-label="Project timelines" className="pcpc-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Project timelines</h2>
        {timeline.rows.length > 0 && <p className="text-xs text-muted-foreground">{`${formatDate(timeline.axisStart)} to ${formatDate(timeline.axisEnd)}`}</p>}
      </div>

      {timeline.rows.length > 0 && (
        <div className="relative mt-3">
          {timeline.today !== null && (
            <div className="pointer-events-none absolute inset-y-0 z-10" style={{ left: `${timeline.today}%` }} aria-hidden>
              <div className="h-full w-px bg-danger" />
              <span className="absolute -top-1 left-1 rounded bg-danger px-1 text-2xs font-bold text-white">Today</span>
            </div>
          )}
          <ul className="space-y-3 pt-4">
            {timeline.rows.map((row) => (
              <li key={row.id}>
                <Link href={`/projects/${row.id}`} className="group block rounded-md hover:bg-accent">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3 px-1 text-xs">
                    <span className="min-w-0 truncate font-bold">{`${row.name} (${row.reference})`}</span>
                    <span className="text-muted-foreground">
                      {`${formatDate(row.start)} to ${formatDate(row.revisedEnd)}`}
                      {row.extensionDays > 0 ? ` · +${row.extensionDays} ${row.extensionDays === 1 ? 'day' : 'days'}` : ''}
                    </span>
                  </span>
                  <span className="relative mt-1 block h-3 rounded-full bg-sunken">
                    <span className="absolute inset-y-0 rounded-full bg-primary" style={{ left: `${row.left}%`, width: `${row.width}%` }} />
                    {row.extensionWidth > 0 && (
                      <span className="absolute inset-y-0 rounded-r-full bg-warning" style={{ left: `${row.left + row.width}%`, width: `${row.extensionWidth}%` }} />
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {timeline.undated.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">{`Without planned dates yet: ${timeline.undated.map((project) => project.name).join(', ')}.`}</p>
      )}
    </section>
  );
}
