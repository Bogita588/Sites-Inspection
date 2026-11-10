import { EmptyState } from '@/components/ui/EmptyState';

/** Shown when the basics of a page (project, people) could not be loaded. */
export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <EmptyState
      title={`Could not load ${what}`}
      action={
        <button type="button" onClick={onRetry} className="pcpc-btn pcpc-btn-secondary min-h-11 text-sm">
          Try again
        </button>
      }
    >
      Check your connection. If this keeps happening, you may not have access to this project.
    </EmptyState>
  );
}
