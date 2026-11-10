'use client';

/**
 * components/shell/AppShell.tsx
 *
 * One shell, three layouts, chosen by screen size (not by user type):
 *
 *   phone   (< 768px)     top bar + thumb-reach bottom tab bar (first four sections + "More")
 *   tablet  (768-1023px)  top bar + slim icon rail on the left (portrait iPad / Android tablet)
 *   wide    (>= 1024px)   top bar + full labelled sidebar (tablet landscape and desktop)
 *
 * `data-portal` (internal / contractor / client) is worked out per project from the person's
 * role there, and switches the accent colour and sidebar treatment in globals.css.
 */

import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { BrandMark } from '@/components/ui/Brand';
import { Icon } from '@/components/ui/Icon';
import { initials, roleLabel } from '@/lib/format';
import { isAdmin, membershipsFor, portalForProject, sectionHref, sectionsFor, type IconName } from '@/lib/portal';
import { useProject } from '@/lib/queries';
import { useSession } from '@/lib/session';

interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  href: string;
  ready: boolean;
  tab: boolean;
  /** Match only this exact path (the overview), not everything beneath it. */
  exact: boolean;
}

function isActive(pathname: string, item: NavItem): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function NavLink({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate?: () => void }) {
  const content = (
    <>
      <Icon name={item.icon} />
      <span className="md:sr-only lg:not-sr-only">{item.label}</span>
      {!item.ready && <span className="ml-auto text-2xs font-bold tracking-wide uppercase md:hidden lg:inline">Soon</span>}
    </>
  );
  return item.ready ? (
    <Link href={item.href} aria-current={isActive(pathname, item) ? 'page' : undefined} title={item.label} onClick={onNavigate} className="pcpc-nav-item md:justify-center lg:justify-start">
      {content}
    </Link>
  ) : (
    <span aria-disabled="true" title={`${item.label} (coming soon)`} className="pcpc-nav-item cursor-not-allowed opacity-50 md:justify-center lg:justify-start">
      {content}
    </span>
  );
}

function UserMenu({ roleText, onSignOut }: { roleText: string; onSignOut: () => void }) {
  const { session } = useSession();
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
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((value) => !value)}
        className="flex size-11 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground hover:bg-primary-hover md:size-10"
      >
        {initials(session.user.fullName)}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-64 rounded-lg border border-border bg-popover p-2 shadow-lg">
          <div className="border-b border-border px-3 pt-2 pb-3">
            <p className="truncate font-bold">{session.user.fullName}</p>
            <p className="truncate text-xs text-muted-foreground">{session.user.email}</p>
            <p className="pcpc-eyebrow mt-2">{roleText}</p>
          </div>
          <Link href="/account" role="menuitem" onClick={() => setOpen(false)} className="pcpc-nav-item mt-1 w-full text-foreground hover:bg-accent">
            <Icon name="settings" />
            My account
          </Link>
          <button type="button" role="menuitem" onClick={onSignOut} className="pcpc-nav-item mt-1 w-full text-foreground hover:bg-accent">
            <Icon name="logout" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** Slides up from the bottom on phones. Holds the sections that do not fit in the tab bar. */
function MoreSheet({ items, pathname, onClose, onSignOut, showAdmin }: { items: NavItem[]; pathname: string; onClose: () => void; onSignOut: () => void; showAdmin: boolean }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="More sections">
      <button type="button" aria-label="Close menu" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className="pb-safe absolute inset-x-0 bottom-0 rounded-t-xl border-t border-border bg-card p-3 shadow-lg">
        <div className="flex items-center justify-between px-2 pb-2">
          <p className="pcpc-eyebrow">More</p>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-md hover:bg-accent">
            <Icon name="close" />
          </button>
        </div>
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.key}>
              {item.ready ? (
                <Link href={item.href} onClick={onClose} aria-current={isActive(pathname, item) ? 'page' : undefined} className="flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold hover:bg-accent aria-[current=page]:bg-accent">
                  <Icon name={item.icon} />
                  {item.label}
                </Link>
              ) : (
                <span aria-disabled="true" className="flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold opacity-50">
                  <Icon name={item.icon} />
                  {item.label}
                  <span className="ml-auto text-2xs font-bold tracking-wide uppercase">Soon</span>
                </span>
              )}
            </li>
          ))}
          <li className="mt-1 border-t border-border pt-1">
            <Link href="/projects" onClick={onClose} className="flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold hover:bg-accent">
              <Icon name="folder" />
              All projects
            </Link>
          </li>
          {showAdmin && (
            <li>
              <Link href="/administration" onClick={onClose} className="flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold hover:bg-accent">
                <Icon name="settings" />
                Administration
              </Link>
            </li>
          )}
          <li>
            <Link href="/account" onClick={onClose} className="flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold hover:bg-accent">
              <Icon name="users" />
              My account
            </Link>
          </li>
          <li>
            <button type="button" onClick={onSignOut} className="flex min-h-12 w-full items-center gap-3 rounded-md px-3 font-semibold hover:bg-accent">
              <Icon name="logout" />
              Sign out
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, logout } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams<{ projectId?: string }>();
  const projectId = params.projectId;
  const { data: project } = useProject(projectId);
  const [moreOpen, setMoreOpen] = useState(false);

  const portal = portalForProject(session, projectId);

  const items: NavItem[] = projectId
    ? sectionsFor(session, projectId).map((section) => ({
        key: section.key,
        label: section.label,
        icon: section.icon,
        href: sectionHref(projectId, section),
        ready: section.ready,
        tab: Boolean(section.tab),
        exact: section.path === '',
      }))
    : [
        { key: 'projects', label: 'Projects', icon: 'folder', href: '/projects', ready: true, tab: true, exact: false },
        ...(isAdmin(session) ? [{ key: 'admin', label: 'Administration', icon: 'settings' as const, href: '/administration', ready: true, tab: false, exact: false }] : []),
      ];

  const tabItems = items.filter((item) => item.tab).slice(0, 4);
  const moreItems = items.filter((item) => !tabItems.includes(item));
  const showTabBar = Boolean(projectId) && items.length > 1;

  const roleText =
    membershipsFor(session, projectId)[0]?.role !== undefined
      ? roleLabel(membershipsFor(session, projectId)[0]!.role)
      : isAdmin(session)
        ? 'Administrator'
        : '';

  const signOut = async () => {
    setMoreOpen(false);
    await logout();
    router.replace('/login');
  };

  return (
    <div data-portal={portal} className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:font-bold">
        Skip to content
      </a>

      {/* Tablet rail and wide sidebar */}
      <aside className="pcpc-sidebar sticky top-0 hidden h-dvh w-16 shrink-0 flex-col md:flex lg:w-60">
        <Link href="/projects" className="flex items-center justify-center gap-3 px-3 py-4 lg:justify-start" aria-label="PCPC home">
          <BrandMark className="size-9" />
          <span className="hidden lg:block">
            <span className="block text-base leading-none font-extrabold tracking-tight">PCPC</span>
            <span className="mt-1 block text-2xs leading-none font-bold tracking-[0.08em] uppercase opacity-60">Project control</span>
          </span>
        </Link>
        <nav aria-label="Primary" className="flex-1 overflow-y-auto px-2 pb-4 lg:px-3">
          <ul className="space-y-0.5">
            {items.map((item) => (
              <li key={item.key}>
                <NavLink item={item} pathname={pathname} />
              </li>
            ))}
          </ul>
        </nav>
        {projectId && (
          <div className="border-t border-sidebar-border p-2 lg:p-3">
            <Link href="/projects" title="All projects" className="pcpc-nav-item md:justify-center lg:justify-start">
              <Icon name="folder" />
              <span className="md:sr-only lg:not-sr-only">All projects</span>
            </Link>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="pt-safe sticky top-0 z-20 border-b border-border bg-card">
          <div className="pcpc-safe-x flex min-h-14 items-center gap-3">
            {projectId ? (
              <Link href="/projects" aria-label="Back to projects" className="-ml-2 flex size-11 items-center justify-center rounded-md hover:bg-accent md:hidden">
                <Icon name="back" />
              </Link>
            ) : (
              <Link href="/projects" aria-label="PCPC home" className="flex items-center gap-2 md:hidden">
                <BrandMark className="size-8" />
                <span className="font-extrabold tracking-tight">PCPC</span>
              </Link>
            )}
            <div className="min-w-0 flex-1">
              {project ? (
                <div className="flex min-w-0 items-center gap-2">
                  <span className="pcpc-code hidden shrink-0 sm:inline-block">{project.reference}</span>
                  <p className="truncate font-bold">{project.name}</p>
                </div>
              ) : (
                <p className="hidden truncate font-bold md:block">{projectId ? 'Project' : 'Your projects'}</p>
              )}
            </div>
            <UserMenu roleText={roleText} onSignOut={signOut} />
          </div>
        </header>

        <main id="main" className={`pcpc-safe-x mx-auto w-full max-w-6xl flex-1 pt-4 md:pt-6 md:pb-8 ${showTabBar ? 'pb-28' : 'pb-8'}`}>
          {children}
        </main>
      </div>

      {/* Phone bottom tab bar */}
      {showTabBar && (
        <nav aria-label="Primary" className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card md:hidden">
          <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabItems.length + (moreItems.length > 0 ? 1 : 0)}, minmax(0, 1fr))` }}>
            {tabItems.map((item) => {
              const active = isActive(pathname, item);
              const cell = 'flex min-h-14 flex-col items-center justify-center gap-1 border-t-2 text-2xs font-bold';
              return (
                <li key={item.key}>
                  {item.ready ? (
                    <Link href={item.href} aria-current={active ? 'page' : undefined} className={`${cell} ${active ? 'border-portal text-foreground' : 'border-transparent text-muted-foreground'}`}>
                      <Icon name={item.icon} className="size-6" />
                      {item.label}
                    </Link>
                  ) : (
                    <span aria-disabled="true" className={`${cell} border-transparent text-muted-foreground opacity-50`}>
                      <Icon name={item.icon} className="size-6" />
                      {item.label}
                    </span>
                  )}
                </li>
              );
            })}
            {moreItems.length > 0 && (
              <li>
                <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" className="flex min-h-14 w-full flex-col items-center justify-center gap-1 border-t-2 border-transparent text-2xs font-bold text-muted-foreground">
                  <Icon name="more" className="size-6" />
                  More
                </button>
              </li>
            )}
          </ul>
        </nav>
      )}

      {moreOpen && <MoreSheet items={moreItems} pathname={pathname} onClose={() => setMoreOpen(false)} onSignOut={signOut} showAdmin={isAdmin(session)} />}
    </div>
  );
}
