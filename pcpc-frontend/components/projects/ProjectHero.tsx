import { PHASE_LABEL, formatDate, formatKes } from '@/lib/format';
import { PHASE_DOT } from '@/lib/phase-colours';
import { timelineState } from '@/lib/project-hero';
import type { ProjectPhase } from '@/types/api';

export interface ProjectHeroProps {
  reference: string;
  name: string;
  location: string;
  description: string | null;
  phase: ProjectPhase;
  /** From PLENG's phase history; contractors and clients do not get it. */
  since: { date: string; days: number } | null;
  clientName: string | null;
  clientPhase: string | null;
  /** Shown only to PLENG, and only when it is sent. */
  budget: string | null;
  projectManager: string | null;
  start: string | null;
  end: string | null;
  today: string;
  roleLabel: string | null;
  onChangePhase?: () => void;
  /** Shown to those whose role may open an inspection on this project. */
  onNewInspection?: () => void;
}

/** "1 Nov → 30 Nov 2026" when both are in one year, so the dates fit on a phone. */
function dateRange(start: string | null, end: string | null): string {
  if (start && end && start.slice(0, 4) === end.slice(0, 4)) return `${formatDate(start).replace(/ \d{4}$/, '')} → ${formatDate(end)}`;
  return [start && formatDate(start), end && formatDate(end)].filter(Boolean).join(' → ');
}

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.07] p-2 md:p-3">
      <p className="text-2xs font-bold tracking-[0.08em] text-white/60 uppercase">{label}</p>
      <div className="text-sm leading-snug font-bold text-white md:mt-1">{children}</div>
    </div>
  );
}

const Sub = ({ children }: { children: React.ReactNode }) => <p className="mt-0.5 text-xs font-medium text-white/65">{children}</p>;

/** The head of a project's overview: what it is, where it stands and the facts people look for first. */
export function ProjectHero(props: ProjectHeroProps) {
  const timeline = timelineState(props.start, props.end, props.today);
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  return (
    <section aria-label="Project summary" className="relative overflow-hidden rounded-2xl bg-[var(--panel-dark)] text-white shadow-lg">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgb(98_188_201/0.22),transparent_55%)]" />
      <div className="relative p-3 md:p-7">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs font-medium">{props.reference}</span>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 py-1 pr-3 pl-2.5 text-xs font-bold">
            <span aria-hidden="true" className={`size-2 rounded-full ${PHASE_DOT[props.phase]}`} />
            {PHASE_LABEL[props.phase]}
          </span>
          {props.since && <span className="text-xs text-white/70">since {formatDate(props.since.date)} &middot; {days(props.since.days)}</span>}
          {(props.onNewInspection || props.onChangePhase) && (
            <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
              {props.onNewInspection && (
                <button type="button" onClick={props.onNewInspection} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-white px-3 text-xs sm:text-sm font-bold text-[#0e1438] hover:bg-sky-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:flex-none">
                  New inspection
                </button>
              )}
              {props.onChangePhase && (
                <button type="button" onClick={props.onChangePhase} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-white/60 px-3 text-xs sm:text-sm font-bold text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:flex-none">
                  Change phase
                </button>
              )}
            </div>
          )}
        </div>

        <h1 className="mt-2.5 text-lg font-extrabold tracking-tight text-white md:mt-4 md:text-4xl">{props.name}</h1>
        {props.location && <p className="mt-0.5 text-sm text-white/75 md:mt-1 md:text-base">{props.location}</p>}
        {props.description && <p className="mt-1.5 line-clamp-1 max-w-2xl text-sm text-white/80 md:mt-2 md:line-clamp-none">{props.description}</p>}

        <div className="mt-3 grid grid-cols-2 gap-1.5 md:mt-6 md:grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] md:gap-3 [&>*:last-child:nth-child(odd)]:col-span-2 md:[&>*:last-child:nth-child(odd)]:col-span-1">
          {props.clientName && (
            <Tile label="Client">
              <p className="truncate">{props.clientName}</p>
              {props.clientPhase && <Sub>Phase {props.clientPhase}</Sub>}
            </Tile>
          )}
          <Tile label="Timeline">
            {timeline.kind === 'none' && !props.start && !props.end ? (
              <p className="font-medium text-white/70">Dates not set</p>
            ) : (
              <>
                <p>{dateRange(props.start, props.end)}</p>
                {timeline.kind === 'running' && (
                  <>
                    <div role="progressbar" aria-label="Planned period elapsed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={timeline.percent} className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
                      <div className="h-full rounded-full bg-white/80" style={{ width: `${timeline.percent}%` }} />
                    </div>
                    <Sub>Day {timeline.day} of {timeline.of}</Sub>
                  </>
                )}
                {timeline.kind === 'upcoming' && <Sub>Starts in {days(timeline.startsInDays)}</Sub>}
                {timeline.kind === 'passed' && <Sub>Planned finish passed {days(timeline.daysOver)} ago</Sub>}
              </>
            )}
          </Tile>
          {props.budget && <Tile label="Budget"><p>{formatKes(props.budget)}</p></Tile>}
          {props.projectManager && <Tile label="Project manager"><p className="truncate">{props.projectManager}</p></Tile>}
          {props.roleLabel && <Tile label="Your role"><p>{props.roleLabel}</p></Tile>}
        </div>
      </div>
    </section>
  );
}
