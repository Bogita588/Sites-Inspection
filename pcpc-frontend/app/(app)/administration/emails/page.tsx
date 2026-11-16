'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { NoAccess } from '@/components/ui/NoAccess';
import { LoadingBlock } from '@/components/ui/Spinner';
import { formatDateTime, type Tone } from '@/lib/format';
import { canDo, isAdmin } from '@/lib/portal';
import { useEmailLog, useRetryEmail } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { EmailStatus } from '@/types/api';

const STATUSES: { key: '' | EmailStatus; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'failed', label: 'Failed' },
  { key: 'pending', label: 'Waiting' },
  { key: 'sent', label: 'Sent' },
  { key: 'skipped', label: 'Skipped' },
];
const TONE: Record<EmailStatus, Tone> = { sent: 'success', failed: 'danger', pending: 'warning', skipped: 'neutral' };
const LABEL: Record<EmailStatus, string> = { sent: 'Sent', failed: 'Failed', pending: 'Waiting', skipped: 'Skipped' };

export default function EmailLogPage() {
  return (
    <Suspense fallback={<LoadingBlock label="Loading emails" />}>
      <EmailLog />
    </Suspense>
  );
}

/** The outbox: what was emailed, to whom, and what went wrong. A failed email can be put back in the queue. */
function EmailLog() {
  const { session } = useSession();
  const allowed = isAdmin(session) && canDo(session, 'settings:view');
  const mayRetry = canDo(session, 'settings:manage');
  const initial = useSearchParams().get('status') ?? '';
  const [status, setStatus] = useState(STATUSES.some((s) => s.key === initial) ? initial : '');
  const log = useEmailLog(status || undefined, { enabled: allowed });
  const retry = useRetryEmail();
  const save = useSave();
  const [busy, setBusy] = useState<string | null>(null);

  if (!allowed) return <NoAccess what="administration" />;

  const pages = log.data?.pages ?? [];
  const items = pages.flatMap((p) => p.items);
  const counts = pages[0]?.byStatus ?? {};

  async function tryAgain(id: string) {
    setBusy(id);
    try {
      await save(async () => void (await retry.mutateAsync(id)), 'Put back in the queue.');
    } catch {
      // The reason was shown.
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <p className="text-sm"><Link href="/administration" className="text-info hover:underline">Administration</Link></p>
      <h1 className="mt-1 text-xl md:text-2xl">Email log</h1>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">Every email the system has queued. If email is switched off, emails wait here until it is turned on.</p>

      <div role="group" aria-label="Filter by status" className="mb-4 flex flex-wrap gap-2">
        {STATUSES.map((s) => {
          const n = s.key ? counts[s.key] : Object.values(counts).reduce((a, b) => a + b, 0);
          return (
            <button key={s.key} type="button" aria-pressed={status === s.key} onClick={() => setStatus(s.key)} className={`pcpc-btn min-h-11 text-sm ${status === s.key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
              {s.label}{n !== undefined && pages.length > 0 ? ` (${n})` : ''}
            </button>
          );
        })}
      </div>

      {log.isPending ? (
        <LoadingBlock label="Loading emails" />
      ) : log.isError ? (
        <EmptyState title="Could not load the email log" action={<button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={() => void log.refetch()}>Try again</button>}>
          Check your connection and try again.
        </EmptyState>
      ) : items.length === 0 ? (
        <EmptyState title="No emails here">Nothing has been queued with this status.</EmptyState>
      ) : (
        <>
          <ul className="space-y-2" aria-label="Emails">
            {items.map((m) => (
              <li key={m.id} className="pcpc-card p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{m.title}</p>
                    <p className="truncate text-sm text-muted-foreground">To {m.recipientName} ({m.recipientEmail})</p>
                  </div>
                  <Badge tone={TONE[m.status]}>{LABEL[m.status]}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Queued {formatDateTime(m.createdAt)}
                  {m.sentAt && ` · sent ${formatDateTime(m.sentAt)}`}
                  {m.status === 'pending' && m.nextAttemptAt && ` · next try ${formatDateTime(m.nextAttemptAt)}`}
                  {m.attempts > 0 && ` · ${m.attempts} ${m.attempts === 1 ? 'attempt' : 'attempts'}`}
                </p>
                {m.lastError && <p className="mt-1 text-sm text-danger">{m.lastError}</p>}
                {m.status === 'failed' && mayRetry && (
                  <button type="button" disabled={busy === m.id} onClick={() => void tryAgain(m.id)} className="pcpc-btn pcpc-btn-secondary mt-2 min-h-11 text-xs disabled:opacity-60">
                    {busy === m.id ? 'Working…' : 'Try again'}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {log.hasNextPage && (
            <div className="mt-4 text-center">
              <button type="button" disabled={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()} className="pcpc-btn pcpc-btn-secondary min-h-11">
                {log.isFetchingNextPage ? 'Loading…' : 'Show more'}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
