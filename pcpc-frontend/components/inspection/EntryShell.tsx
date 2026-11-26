'use client';

import type { ReactNode } from 'react';

import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';

/**
 * Where one entry is shown. On its own screen (the Instructions page, reached from Follow-up or a link) it is a page with a Back
 * button; on an inspection's page, where the person is in the middle of writing, it stays a dialog over that page.
 */
export function EntryShell({ asPage, inline = false, title, heading, onClose, children }: { asPage: boolean; /** Shown where it stands, inside another page (a row of Follow-up), with no frame of its own. */ inline?: boolean; title: string; heading: ReactNode; onClose: () => void; children: ReactNode }) {
  if (inline) return <section aria-label={title}>{children}</section>;
  if (!asPage) {
    return (
      <Modal wide title={title} heading={heading} onClose={onClose}>
        {children}
      </Modal>
    );
  }
  return (
    <section aria-label={title} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary text-xs">
          <Icon name="back" className="size-4" />
          Back
        </button>
        <h2 className="flex flex-wrap items-center gap-2 text-base font-bold">{heading}</h2>
      </div>
      <div className="pcpc-card bg-card p-4 sm:p-5">{children}</div>
    </section>
  );
}
