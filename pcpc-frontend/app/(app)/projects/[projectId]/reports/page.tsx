'use client';

import { EmptyState } from '@/components/ui/EmptyState';

/** Reports are displayed and received here. They come after the first release, so the place is kept and says so. */
export default function ReportsPage() {
  return (
    <>
      <h1 className="text-xl md:text-2xl">Reports</h1>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">Where reports are displayed and received.</p>
      <EmptyState title="Reports are coming">
        This is where reports will be displayed and received. They arrive after the first release. Until then, field reports and requests for
        time are under Progress.
      </EmptyState>
    </>
  );
}
