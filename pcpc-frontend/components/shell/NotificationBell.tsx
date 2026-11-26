'use client';

/**
 * components/shell/NotificationBell.tsx
 *
 * The bell in the top bar: a plain dot when something is unread (never a number, so a number anywhere in PCPC always means "act"),
 * and the latest messages, ONE LINE PER ENTRY (an instruction with five updates is one line saying "5 updates"). Choosing a line marks
 * its messages read and opens the entry. On a project page the list can be narrowed to that project. The inbox is checked again every minute (lib/queries.ts), so nothing here needs a live connection.
 */

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { useInbox, useMarkAllNotificationsRead, useMarkNotificationRead } from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { ApiNotification } from '@/types/api';

/** The page a message opens: the instruction, in the Site Instruction Book, where everyone reads and acts on it. */
export function notificationHref(item: ApiNotification): string {
  // An inspection (scheduled, cancelled, closed) opens its page.
  if (item.entityType === 'site_visit') return `/projects/${item.projectSlug ?? item.projectId}/sim/${item.entityId}`;
  // A project update (a new phase) opens the project itself.
  if (item.entityType === 'project') return `/projects/${item.projectSlug ?? item.projectId}`;
  const project = `/projects/${item.projectSlug ?? item.projectId}`;
  // A report (sent, returned, signed off) opens in Reports; a request for one opens the list, where it waits to be started.
  if (item.entityType === 'progress_report') return `${project}/reports/${item.entityId}`;
  if (item.entityType === 'report_request') return `${project}/reports`;
  // An alert that the contractor has gone quiet opens the instruction with the reminder ready to prepare.
  if (['alert.unacknowledged', 'alert.due_soon', 'alert.overdue'].includes(item.event)) return `${project}/sim/instructions?open=${item.entityId}&remind=1`;
  // Everything else is followed up in one shared place: Follow-up, with the entry open.
  return `${project}/sim/follow-up?open=${item.entityId}`;
}

/** One line in the bell: everything that happened to one entry, newest first. */
export interface NotificationGroup {
  key: string;
  latest: ApiNotification;
  count: number;
  unreadIds: string[];
}

/** Groups the messages (newest first) by the entry they are about. The groups keep the order of their newest message. */
export function groupNotifications(items: ApiNotification[]): NotificationGroup[] {
  const groups = new Map<string, NotificationGroup>();
  for (const item of items) {
    const key = `${item.entityType}:${item.entityId}`;
    const group = groups.get(key) ?? { key, latest: item, count: 0, unreadIds: [] };
    group.count += 1;
    if (!item.readAt) group.unreadIds.push(item.id);
    groups.set(key, group);
  }
  return [...groups.values()];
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
  const params = useParams<{ projectId?: string }>();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<'all' | 'project'>('all');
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
  const here = params?.projectId;
  const narrowed = Boolean(here) && scope === 'project';
  const all = inbox.data?.items ?? [];
  const items = narrowed ? all.filter((item) => item.projectId === here || item.projectSlug === here) : all;
  const groups = groupNotifications(items);

  const choose = (group: NotificationGroup) => {
    for (const id of group.unreadIds) markRead.mutate(id);
    setOpen(false);
    router.push(notificationHref(group.latest));
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread > 0 ? 'Notifications, unread' : 'Notifications'}
        onClick={() => setOpen((value) => !value)}
        className="relative flex size-11 items-center justify-center rounded-full hover:bg-accent"
      >
        <Icon name="bell" />
        {unread > 0 && (
          <span aria-hidden="true" data-testid="unread-dot" className="absolute top-2 right-2 size-3 rounded-full bg-attention ring-2 ring-background" />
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
          {here && (
            <div role="group" aria-label="Show notifications for" className="flex gap-1 border-b border-border px-3 py-2">
              {([['all', 'All projects'], ['project', 'This project']] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)} className={`min-h-9 rounded-full px-3 text-sm font-semibold ${scope === value ? 'bg-primary text-primary-foreground' : 'bg-secondary hover:bg-accent'}`}>{label}</button>
              ))}
            </div>
          )}
          {inbox.isError && <p className="px-3 py-4 text-sm text-muted-foreground">Could not load your notifications. They will refresh in a minute.</p>}
          {!inbox.isError && groups.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">{narrowed ? 'Nothing yet on this project.' : 'Nothing yet. You will see here when something needs you.'}</p>}
          {groups.length > 0 && (
            <ul className="max-h-[70dvh] overflow-y-auto">
              {groups.map((group) => {
                const item = group.latest;
                const isUnread = group.unreadIds.length > 0;
                return (
                  <li key={group.key} className="border-b border-border last:border-b-0">
                    <button type="button" onClick={() => choose(group)} className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-accent">
                      <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${isUnread ? 'bg-attention' : 'bg-transparent'}`} />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${isUnread ? 'font-bold' : 'font-medium'}`}>
                          {item.title}
                          {isUnread && <span className="sr-only"> (unread)</span>}
                        </span>
                        {item.projectName && (
                          <span className="mt-0.5 block truncate text-xs font-semibold text-muted-foreground">
                            {item.projectReference ? `${item.projectReference} \u00b7 ` : ''}{item.projectName}
                          </span>
                        )}
                        {item.body && <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{item.body}</span>}
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {group.count > 1 ? `${group.count} updates \u00b7 latest ` : ''}{timeAgo(item.createdAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
