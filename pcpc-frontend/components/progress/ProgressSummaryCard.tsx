import { Badge } from '@/components/ui/Badge';
import { formatDate, formatDays, formatPercent } from '@/lib/format';
import { barWidth } from '@/lib/progress';
import type { ApiProgressSummary } from '@/types/api';

function Bar({ label, percent, tone, note }: { label: string; percent: number | null; tone: string; note?: string | undefined }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-bold">{label}</span>
        <span className="text-sm font-bold tabular-nums">{formatPercent(percent)}</span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} {...(percent === null ? {} : { 'aria-valuenow': percent })} className="mt-1 h-2.5 overflow-hidden rounded-full bg-secondary">
        <div className={`h-full rounded-full ${tone}`} style={{ width: barWidth(percent) }} />
      </div>
      {note && <p className="mt-0.5 text-2xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/**
 * Three figures side by side: where the programme says the project should be, where the latest report says it is, and where the
 * project manager has verified it to be. The original finish date is never replaced: time that was granted shows beside it.
 */
export function ProgressSummaryCard({ summary }: { summary: ApiProgressSummary }) {
  const { reported, verified, extension } = summary;
  return (
    <section aria-label="Progress" className="pcpc-card space-y-4 bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">Progress</h2>
        {extension.pending !== null && extension.pending > 0 && <Badge tone="warning">{`${extension.pending} ${extension.pending === 1 ? 'request' : 'requests'} for time waiting`}</Badge>}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Bar label="Planned by the programme" percent={summary.plannedPercent} tone="bg-muted-foreground/60" note={summary.plannedPercent === null ? 'The project has no start and finish dates yet.' : 'From the original dates, as of today.'} />
        <Bar label="Reported" percent={reported?.percent ?? null} tone="bg-warning" note={reported ? `${reported.reference}, period to ${formatDate(reported.periodEnd)}` : 'No report sent yet.'} />
        <Bar label="Verified by the project manager" percent={verified?.percent ?? null} tone="bg-success" note={verified ? `${verified.reference}, signed off${verified.signedOffAt ? ` ${formatDate(verified.signedOffAt)}` : ''}` : 'Nothing signed off yet.'} />
      </div>
      {summary.originalEndDate && (
        <p className="text-xs text-muted-foreground">
          {`Original finish ${formatDate(summary.originalEndDate)}`}
          {extension.grantedDays > 0 && extension.extendedEndDate && (
            <>
              {' · '}
              <strong className="text-foreground">{`Extended by ${formatDays(extension.grantedDays)} to ${formatDate(extension.extendedEndDate)}`}</strong>
            </>
          )}
        </p>
      )}
    </section>
  );
}
