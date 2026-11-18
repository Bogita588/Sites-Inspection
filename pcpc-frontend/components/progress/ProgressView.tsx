'use client';

import { ProgressSummaryCard } from '@/components/progress/ProgressSummaryCard';
import { EntryFiles } from '@/components/sim/SimEntries';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { EXTENSION_STATUS_LABEL, EXTENSION_STATUS_TONE, formatDate, formatDays } from '@/lib/format';
import { useAttachments } from '@/lib/queries';
import type { ApiExtension, ApiProgressSummary } from '@/types/api';

interface Props {
  projectId: string;
  summary: ApiProgressSummary | undefined;
  /** Undefined when this person may not see requests for time (the client): the tab is then not shown. */
  extensions: ApiExtension[] | undefined;
  nameOf: (userId: string) => string;
  currentUserId: string;
  mayRequest: boolean;
  mayDecide: boolean;
  onRequestExtension: () => void;
  onDecide: (extension: ApiExtension) => void;
  onWithdraw: (extension: ApiExtension) => void;
}

function ExtensionFiles({ projectId, extensionId }: { projectId: string; extensionId: string }) {
  const files = useAttachments(projectId, 'extension_request', extensionId);
  return <EntryFiles projectId={projectId} files={files.data} />;
}

/** The project's progress: the figures, and (for those who may see them) requests for more time. Field reports are under Reports. */
export function ProgressView({ projectId, summary, extensions, nameOf, currentUserId, mayRequest, mayDecide, onRequestExtension, onDecide, onWithdraw }: Props) {
  const showTime = extensions !== undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Progress</h1>
          <p className="text-xs text-muted-foreground">How far along the work is, and time.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mayRequest && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={onRequestExtension}>Request extension of time</button>}
        </div>
      </div>

      {summary && <ProgressSummaryCard summary={summary} />}

      {!showTime ? null : (extensions ?? []).length === 0 ? (
        <EmptyState title="No requests for time">{mayRequest ? 'If the work was held up, ask for an extension of time.' : 'Requests from the contractor appear here.'}</EmptyState>
      ) : (
        <ul aria-label="Requests for time" className="grid gap-3 md:grid-cols-2">
          {(extensions ?? []).map((extension) => (
            <li key={extension.id} className="pcpc-card bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pcpc-eyebrow">{extension.reference}</span>
                <Badge tone={EXTENSION_STATUS_TONE[extension.status]}>{EXTENSION_STATUS_LABEL[extension.status]}</Badge>
              </div>
              <h2 className="mt-1 text-sm font-bold">
                {`Asked for ${formatDays(extension.requestedDays)}`}
                {extension.status === 'granted' && extension.grantedDays !== null && <>{' · '}<span className="text-success">{`Granted ${formatDays(extension.grantedDays)}`}</span></>}
              </h2>
              <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{extension.reason}</p>
              {extension.decisionReason && <p className="mt-1 text-xs"><strong>Decision: </strong>{extension.decisionReason}</p>}
              <p className="mt-1 text-2xs text-muted-foreground">{`Requested by ${nameOf(extension.requestedBy)}, ${formatDate(extension.createdAt)}`}</p>
              <ExtensionFiles projectId={projectId} extensionId={extension.id} />
              {extension.status === 'requested' && (mayDecide || (mayRequest && extension.requestedBy === currentUserId)) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {mayDecide && <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => onDecide(extension)}>Decide</button>}
                  {mayRequest && extension.requestedBy === currentUserId && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onWithdraw(extension)}>Withdraw</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
