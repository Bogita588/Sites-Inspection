'use client';

import { useState, type ReactNode } from 'react';

import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { useIsWide } from '@/lib/use-wide';

/**
 * A group of filter controls. From tablet width up they sit where they are, inline. On a phone they collapse into one "Filters" button
 * that opens them in a sheet, so six controls do not stack into a column taller than the list they filter.
 */
export function FilterSheet({ activeCount, children }: { activeCount: number; children: ReactNode }) {
  const wide = useIsWide();
  const [open, setOpen] = useState(false);
  if (wide) return <>{children}</>;
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="pcpc-btn pcpc-btn-secondary min-h-11 w-full justify-between">
        <span className="inline-flex items-center gap-2">
          <Icon name="filter" className="size-4" />
          {activeCount > 0 ? `Filters (${activeCount})` : 'Filters'}
        </span>
        <Icon name="chevron" className="size-4" />
      </button>
      {open && (
        <Modal title="Filters" onClose={() => setOpen(false)}>
          <div className="space-y-3">{children}</div>
          <div className="mt-4 flex justify-end border-t border-border pt-3">
            <button type="button" onClick={() => setOpen(false)} className="pcpc-btn pcpc-btn-primary min-h-11">
              Done
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
