import { Badge } from '@/components/ui/Badge';
import { ORG_ROLE_LABEL, formatDate, formatDays, formatPercent } from '@/lib/format';
import { barWidth } from '@/lib/progress';
import type { ApiProgressSummary } from '@/types/api';

/** Whole points between the verified figure and the programme, or null when either is not known yet. */
export function gapAgainstProgramme(summary: ApiProgressSummary): { points: number; text: string } | null {
  const planned = summary.plannedPercent;
  const verified = summary.verified?.percent ?? null;
  if (planned === null || verified === null) return null;
  const points = Math.round((verified - planned) * 10) / 10;
  if (points >= 0) return { points, text: points === 0 ? 'Verified progress is on the programme.' : `Verified progress is ${points} points ahead of the programme.` };
  return { points, text: `Verified progress is ${Math.abs(points)} points behind the programme.` };
}

const clamp = (percent: number | null): number => (percent === null ? 0 : Math.min(100, Math.max(0, percent)));

/**
 * Where the project stands, as a band of its own under the heading of the page: the verified figure large, then ONE track from 0 to 100.
 * The green bar is what the project manager has verified, the hatched amber stretch beyond it is what the latest report claims, and the
 * white flag is where the programme says the project should be today, so the gap between them is seen at once. The track is only a picture:
 * every figure is also in the words below it. The original finish date is never replaced: time that was granted shows beside it.
 */
export function ProgressGauge({ summary }: { summary: ApiProgressSummary }) {
  const { reported, verified, extension } = summary;
  const gap = gapAgainstProgramme(summary);
  const planned = summary.plannedPercent;
  // The flag's label would run off the edge near 0 or 100, so it leans the other way there.
  const flagLean = planned !== null && planned > 85 ? '-translate-x-full' : planned !== null && planned < 15 ? '' : '-translate-x-1/2';
  const verifiedNote = verified ? `${verified.reference}, signed off${verified.signedOffByName ? ` by ${verified.signedOffByName}` : ''}${verified.signedOffAt ? ` ${formatDate(verified.signedOffAt)}` : ''}` : 'Nothing signed off yet.';
  const reportedNote = reported ? `${reported.reference}${reported.byName ? ` by ${reported.byName} (${ORG_ROLE_LABEL[reported.byOrganisationRole]})` : ''}, period to ${formatDate(reported.periodEnd)}` : 'No report sent yet.';
  const plannedNote = planned === null ? 'The project has no start and finish dates yet.' : 'From the original dates, as of today.';

  return (
    <section aria-label="Progress" className="relative mt-4 overflow-hidden rounded-2xl bg-[var(--panel-dark)] p-4 text-white shadow-lg md:p-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgb(52_211_153/0.16),transparent_50%)]" />
      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 className="text-sm font-bold uppercase tracking-wider text-white/80">Progress</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm text-white/80">
            {extension.pending !== null && extension.pending > 0 && <Badge tone="warning">{`${extension.pending} ${extension.pending === 1 ? 'request' : 'requests'} for time waiting`}</Badge>}
            {summary.originalEndDate && (
              <p>
                {`Original finish ${formatDate(summary.originalEndDate)}`}
                {extension.grantedDays > 0 && extension.extendedEndDate && (
                  <>
                    {' · '}
                    <strong className="text-white">{`Extended by ${formatDays(extension.grantedDays)} to ${formatDate(extension.extendedEndDate)}`}</strong>
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        <dl className="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-end">
          <div className="min-w-0">
            <dt className="flex items-center gap-2 text-sm font-bold">
              <span aria-hidden="true" className="size-3 shrink-0 rounded-sm bg-emerald-400" />
              Verified by the project manager
            </dt>
            <dd>
              <span className="block text-5xl font-extrabold leading-tight tabular-nums">{formatPercent(verified?.percent ?? null)}</span>
              <span className="block text-sm text-white/75">{verifiedNote}</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-2 text-sm font-bold">
              <span aria-hidden="true" className="size-3 shrink-0 rounded-sm bg-amber-400" />
              Reported
            </dt>
            <dd>
              <span className="block text-2xl font-bold tabular-nums">{formatPercent(reported?.percent ?? null)}</span>
              <span className="block text-sm text-white/75">{reportedNote}</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-2 text-sm font-bold">
              <span aria-hidden="true" className="size-3 shrink-0 rounded-full border-2 border-white" />
              Planned by the programme
            </dt>
            <dd>
              <span className="block text-2xl font-bold tabular-nums">{formatPercent(planned)}</span>
              <span className="block text-sm text-white/75">{plannedNote}</span>
            </dd>
          </div>
        </dl>

        {/* The track. Decorative: the figures above say the same in words. */}
        <div aria-hidden="true" className="mt-5">
          <div className="relative h-16">
            {planned !== null && (
              <div className="absolute inset-y-0 z-10" style={{ left: `${clamp(planned)}%` }}>
                <span className={`absolute top-0 whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-sm font-bold text-[var(--sidebar)] ${flagLean}`}>{`Programme ${formatPercent(planned)}`}</span>
                <span className="absolute bottom-0 top-7 w-0.5 -translate-x-1/2 bg-white" />
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 h-8 overflow-hidden rounded-full bg-white/15 ring-1 ring-white/20">
              {reported?.percent != null && (
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-amber-400/80"
                  style={{ width: barWidth(reported.percent), backgroundImage: 'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.28) 0 6px, transparent 6px 12px)' }}
                />
              )}
              {verified?.percent != null && <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300" style={{ width: barWidth(verified.percent) }} />}
              {[25, 50, 75].map((tick) => (
                <span key={tick} className="absolute inset-y-2 w-px bg-white/30" style={{ left: `${tick}%` }} />
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex justify-between text-sm text-white/70">
            <span>0%</span>
            <span>50%</span>
            <span>100%</span>
          </div>
        </div>

        {gap && <p role="status" className="mt-4 inline-block rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold ring-1 ring-white/15">{gap.text}</p>}
      </div>
    </section>
  );
}
