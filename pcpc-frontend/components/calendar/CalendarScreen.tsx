'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { CalendarItemRow, KIND_LABEL, dotTone } from '@/components/calendar/CalendarItemRow';
import { MonthGrid } from '@/components/calendar/MonthGrid';
import { ProjectTimelines } from '@/components/calendar/ProjectTimelines';
import { LoadFailed } from '@/components/inspection/PageStates';
import { OpenInspectionDialog } from '@/components/sim/OpenInspectionDialog';
import { Icon } from '@/components/ui/Icon';
import { byDay, gridRange, itemHref, monthGrid, monthLabel, monthOf, sameMonth, shiftMonth, timeline, toItems, type CalendarItem, type ItemKind, type MonthRef } from '@/lib/calendar';
import { canDo, membershipsFor } from '@/lib/portal';
import { useCalendar, useOpenInspection, useProjects } from '@/lib/queries';
import { dayKey } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';

type View = 'month' | 'agenda';

const longDay = (key: string) => new Date(`${key}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (key: string) => new Date(`${key}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const LEGEND: ItemKind[] = ['inspection', 'instruction_due', 'project_start', 'project_end'];
// The people who work through instructions (and verify them) do so under Progress; the consultants write them under Site inspection.
const WORKS_UNDER_PROGRESS = new Set(['contractor_representative', 'clerk_of_works', 'project_manager']);

/**
 * Everyone's calendar: when each project starts and is due to end, the inspections scheduled, and the deadlines of instructions,
 * across the projects the person is on. It opens on the current month, any month can be browsed, and choosing a day offers to open a
 * new inspection for it with the date already filled in.
 */
export function CalendarScreen({ now }: { now?: Date }) {
  const router = useRouter();
  const { session } = useSession();
  const moment = now ?? new Date();
  const today = dayKey(moment);

  const [month, setMonth] = useState<MonthRef>(() => monthOf(moment));
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState<View>('month');
  const [projectId, setProjectId] = useState('');
  const [opening, setOpening] = useState(false);

  const projects = useProjects();
  const openInspection = useOpenInspection();
  const save = useSave();

  const grid = useMemo(() => monthGrid(month), [month]);
  const range = gridRange(grid);
  const calendar = useCalendar(range.from, range.to, projectId || undefined);

  const items = useMemo(() => (calendar.data ? toItems(calendar.data) : []), [calendar.data]);
  const days = useMemo(() => byDay(items), [items]);
  const bars = useMemo(() => timeline(calendar.data?.projects ?? [], today), [calendar.data, today]);

  const inspectable = (projects.data ?? []).filter((project) => canDo(session, 'sim_page:open', project.id));
  const worksUnderProgress = (id: string) => WORKS_UNDER_PROGRESS.has(membershipsFor(session, id)[0]?.role ?? '');
  const hrefOf = (item: CalendarItem) => itemHref(item, worksUnderProgress(item.projectId));

  const goTo = (next: MonthRef) => {
    setMonth(next);
    // Land on today when it is in that month, otherwise on the first, so the list below always has a day to show.
    setSelected(sameMonth(next, monthOf(moment)) ? today : dayKey(new Date(next.year, next.month, 1)));
  };
  const pick = (key: string) => {
    setSelected(key);
    // A leading or trailing day belongs to the next or the previous month: choosing it moves there.
    const date = new Date(`${key}T00:00:00`);
    if (date.getMonth() !== month.month) setMonth(monthOf(date));
  };

  const dayItems = days.get(selected) ?? [];
  const agenda = [...days.entries()]
    .filter(([key]) => key.slice(0, 7) === `${month.year}-${String(month.month + 1).padStart(2, '0')}`)
    .sort(([a], [b]) => a.localeCompare(b));
  const filterable = (projects.data ?? []).length > 1;

  if (calendar.isError && !calendar.data) return <LoadFailed what="the calendar" onRetry={() => void calendar.refetch()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl">Calendar</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Project start and end dates, scheduled inspections and instruction deadlines.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filterable && (
            <select aria-label="Show project" className="pcpc-input min-h-11 w-auto max-w-56" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">All projects</option>
              {(projects.data ?? []).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          )}
          <div role="group" aria-label="View" className="flex gap-1">
            {(['month', 'agenda'] as const).map((key) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={`pcpc-btn min-h-11 text-xs ${view === key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
                {key === 'month' ? 'Month' : 'Agenda'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section aria-label="Calendar" className="pcpc-card p-3 md:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold md:text-xl" aria-live="polite">{monthLabel(month)}</h2>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Previous month" className="pcpc-btn pcpc-btn-secondary min-h-11 min-w-11" onClick={() => goTo(shiftMonth(month, -1))}>
              <Icon name="back" className="size-4" />
            </button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => goTo(monthOf(moment))}>Today</button>
            <button type="button" aria-label="Next month" className="pcpc-btn pcpc-btn-secondary min-h-11 min-w-11" onClick={() => goTo(shiftMonth(month, 1))}>
              <Icon name="back" className="size-4 rotate-180" />
            </button>
          </div>
        </div>

        <ul aria-label="Key" className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-muted-foreground">
          {LEGEND.map((kind) => (
            <li key={kind} className="flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${dotTone({ kind, overdue: false })}`} aria-hidden />
              {KIND_LABEL[kind]}
            </li>
          ))}
          <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-danger" aria-hidden />Late</li>
          {calendar.isFetching && <li role="status" className="ml-auto font-semibold">Updating{'…'}</li>}
        </ul>

        {view === 'month' ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
            <MonthGrid grid={grid} days={days} today={today} selected={selected} onSelect={pick} />
            <DayPanel
              day={selected}
              today={today}
              items={dayItems}
              hrefOf={hrefOf}
              showProject={!projectId}
              {...(inspectable.length > 0 ? { onNewInspection: () => setOpening(true) } : {})}
            />
          </div>
        ) : agenda.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-8 text-center text-sm text-muted-foreground">Nothing is scheduled in {monthLabel(month)}.</p>
        ) : (
          <ol className="space-y-4">
            {agenda.map(([key, list]) => (
              <li key={key}>
                <h3 className="mb-1.5 flex items-center gap-2 text-sm font-bold">
                  {longDay(key)}
                  {key === today && <span className="rounded-full bg-primary px-2 py-0.5 text-2xs font-bold text-primary-foreground">Today</span>}
                </h3>
                <ul className="space-y-1.5">
                  {list.map((item) => <li key={item.id}><CalendarItemRow item={item} href={hrefOf(item)} showProject={!projectId} /></li>)}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>

      <ProjectTimelines timeline={bars} />

      {opening && (
        <OpenInspectionDialog
          projects={inspectable.map((project) => ({ id: project.id, label: `${project.name} (${project.reference})` }))}
          defaultDate={selected}
          {...(projectId ? { defaultProjectId: projectId } : {})}
          onClose={() => setOpening(false)}
          onConfirm={async ({ projectId: chosen, ...values }) => {
            let target = '';
            await save(async () => {
              const visit = await openInspection.mutateAsync({ projectId: chosen!, ...values });
              target = `/projects/${chosen}/sim/${visit.id}`;
            }, 'Inspection opened.');
            // Straight to its page, which is open and ready to write on.
            if (target) router.push(target);
          }}
        />
      )}
    </div>
  );
}

/** What is on the chosen day, with the way to open a new inspection for it. */
function DayPanel({ day, today, items, hrefOf, showProject, onNewInspection }: { day: string; today: string; items: CalendarItem[]; hrefOf: (item: CalendarItem) => string; showProject: boolean; onNewInspection?: () => void }) {
  return (
    <aside aria-label="Chosen day" className="self-start rounded-xl border border-border bg-sunken/50 p-3 lg:sticky lg:top-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold">{longDay(day)}</h3>
        {day === today && <span className="rounded-full bg-primary px-2 py-0.5 text-2xs font-bold text-primary-foreground">Today</span>}
      </div>
      <p className="text-xs text-muted-foreground">{items.length === 0 ? 'Nothing on this day.' : `${items.length} ${items.length === 1 ? 'item' : 'items'}`}</p>

      {items.length > 0 && (
        <ul className="mt-3 max-h-[46dvh] space-y-1.5 overflow-y-auto">
          {items.map((item) => <li key={item.id}><CalendarItemRow item={item} href={hrefOf(item)} showProject={showProject} /></li>)}
        </ul>
      )}

      {onNewInspection && (
        <button type="button" className="pcpc-btn pcpc-btn-primary mt-3 min-h-11 w-full text-sm" onClick={onNewInspection}>
          <Icon name="plus" className="size-4" />
          {`New inspection on ${shortDay(day)}`}
        </button>
      )}
    </aside>
  );
}
