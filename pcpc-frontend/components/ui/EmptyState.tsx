import type { ReactNode } from 'react';

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="pcpc-card bg-dot-grid [--dot-gap:16px] flex flex-col items-center px-6 py-12 text-center">
      <div className="rounded-lg bg-card px-4 py-3">
        <h2 className="text-base">{title}</h2>
        {children && <p className="mt-1 max-w-md text-sm text-muted-foreground">{children}</p>}
      </div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
