'use client';

/**
 * components/shell/NotificationBell.tsx
 *
 * The bell in the top bar: how many messages are unread, and the latest ones. Choosing a message marks it read and opens the
 * instruction it is about. The inbox is checked again every minute (lib/queries.ts), so nothing here needs a live connection.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { canDo } from '@/lib/portal';
import { useInbox, useMarkAllNotificationsRead, useMarkNotificationRead } from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { ApiNotification } from '@/types/api';

/** Events that ask the person to DO something: they open where instructions are worked on. The rest open where they are written. */
const ACT_ON = new Set([
  'instruction.issued',
  'instruction.follow_up_issued',
  'instruction.amended',
  'instruction.clarification_replied',
  'instruction.submitted',
  'instruction.site_verified',
  'instruction.sent_back',
]);

/** The page a message opens. */
export function notificationHref(item: ApiNotification, canWorkInstructions: boolean): string {
  // A project update (a new phase) opens the project itself.
  if (item.entityType === 'project') return `/projects/${item.projectSlug ?? item.projectId}`;
  const section = ACT_ON.has(item.event) && canWorkInstructions ? '/progress/instructions' : '/sim/instructions';
  return `/projects/${item.projectSlug ?? item.projectId}${section}?open=${item.entityId}`;
}

export function timeAgo(value: string, now: number = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function NotificationBell() {
  const { session } = useSession();
  const router = useRouter();
  const inbox = useInbox({ enabled: Boolean(session) });
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!session) return null;
  const unread = inbox.data?.unreadCount ?? 0;
  const items = inbox.data?.items ?? [];

  const choose = (item: ApiNotification) => {
    if (!item.readAt) markRead.mutate(item.id);
    setOpen(false);
    router.push(notificationHref(item, canDo(session, 'progress:view', item.projectId)));
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        onClick={() => setOpen((value) => !value)}
        className="relative flex size-11 items-center justify-center rounded-full hover:bg-accent"
      >
        <Icon name="bell" />
        {unread > 0 && (
          <span aria-hidden="true" className="absolute top-1 right-1 min-w-4 rounded-full bg-attention px-1 text-center text-xs leading-4 font-bold text-attention-foreground">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="fixed inset-x-2 top-16 z-40 rounded-lg border border-border bg-popover shadow-lg sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <p className="font-bold">Notifications</p>
            <button
              type="button"
              disabled={unread === 0 || markAll.isPending}
              onClick={() => markAll.mutate()}
              className="rounded-md px-2 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40"
            >
              Mark all read
            </button>
          </div>
          {inbox.isError && <p className="px-3 py-4 text-sm text-muted-foreground">Could not load your notifications. They will refresh in a minute.</p>}
          {!inbox.isError && items.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing yet. You will see here when something needs you.</p>}
          {items.length > 0 && (
            <ul className="max-h-[70dvh] overflow-y-auto">
              {items.map((item) => (
                <li key={item.id} className="border-b border-border last:border-b-0">
                  <button type="button" onClick={() => choose(item)} className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-accent">
                    <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${item.readAt ? 'bg-transparent' : 'bg-attention'}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${item.readAt ? 'font-medium' : 'font-bold'}`}>
                        {item.title}
                        {!item.readAt && <span className="sr-only"> (unread)</span>}
                      </span>
                      {item.projectName && (
                        <span className="mt-0.5 block truncate text-xs font-semibold text-muted-foreground">
                          {item.projectReference ? `${item.projectReference} \u00b7 ` : ''}{item.projectName}
                        </span>
                      )}
                      {item.body && <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{item.body}</span>}
                      <span className="mt-1 block text-xs text-muted-foreground">{timeAgo(item.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
