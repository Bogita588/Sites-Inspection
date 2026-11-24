'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

import { Icon } from '@/components/ui/Icon';

interface Props {
  title: string;
  /** What the heading shows when it is more than the title (a reference with its status badges). The title still names the dialog. */
  heading?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** A wider panel, for screens with a table or a long list inside. */
  wide?: boolean;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]';

/** What a keyboard can actually reach: not disabled, not hidden, not taken out of the tab order (tabindex -1). */
function reachable(node: HTMLElement): HTMLElement[] {
  return [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.closest('[hidden]'));
}

/**
 * A dialog. A bottom sheet on phones (thumb reach, room for the keyboard), a centred panel from
 * tablets up. Escape and the close button leave it; tapping the dim background deliberately does
 * NOT, so a long form is never lost to a stray tap. Focus moves in, stays in, and returns.
 */
export function Modal({ title, heading, onClose, children, wide = false }: Props) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = panel.current;
    // Start on the first field a person can type in; otherwise on the first control.
    const items = node ? reachable(node) : [];
    (items.find((el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) ?? items[0])?.focus();
    document.body.style.overflow = 'hidden';

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const items = reachable(node);
      if (items.length === 0) return;
      const firstItem = items[0]!;
      const lastItem = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl border border-border bg-card shadow-lg sm:rounded-xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border bg-sunken/40 px-4 py-2">
          <h2 id={titleId} className="flex min-w-0 flex-wrap items-center gap-2 text-base font-bold">
            {heading ?? title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Icon name="close" className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">{children}</div>
      </div>
    </div>
  );
}
