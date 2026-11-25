'use client';

/**
 * components/shell/AppShell.tsx
 *
 * One shell, three layouts, chosen by screen size (not by user type):
 *
 *   phone   (< 768px)     top bar + thumb-reach bottom tab bar (Projects first, then the project's main sections, + "More")
 *   tablet  (768-1023px)  top bar + slim icon rail on the left (portrait iPad / Android tablet)
 *   wide    (>= 1024px)   top bar + full labelled sidebar (tablet landscape and desktop)
 *
 * The menu is the same everywhere: the workspace group (Projects, Calendar, Management, Administration) never moves; opening a
 * project adds that project's block BELOW it. The footer (theme, account, sign out) is the same on every screen.
 *
 * `data-portal` (internal / contractor / client) is worked out per project from the person's
 * role there, and switches the accent colour and sidebar treatment in globals.css.
 */

import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { NotificationBell } from '@/components/shell/NotificationBell';
import { ProjectSwitcher } from '@/components/shell/ProjectSwitcher';
import { SectionTabs } from '@/components/shell/SectionTabs';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { BrandMark } from '@/components/ui/Brand';
import { Icon } from '@/components/ui/Icon';
import { initials, roleLabel } from '@/lib/format';
import { pageTitle } from '@/lib/page-title';
import { canViewOversight, inSection, isAdmin, membershipsFor, onScreen, portalForProject, sectionsFor, systemRoleLabel, type IconName } from '@/lib/portal';
import { useMyOverview, useProject, useProjectLookup } from '@/lib/queries';
import { useSession } from '@/lib/session';

interface NavChild {
  key: string;
  label: string;
  href: string;
  active: boolean;
  /** How many of the screen's items wait on this person. */
  badge?: number;
}

interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  href: string;
  ready: boolean;
  tab: boolean;
  /** The person is in this section now. */
  active: boolean;
  /** A flag: how many things in this section need a look (for example inspections that are open). */
  badge?: number;
  /** The screens inside the section, listed under it while it is the active one. */
  children?: NavChild[];
}

/** On a tablet the rail is narrow, so each item is an icon with its short name under it; the wide sidebar puts the name beside the icon. */
const RAIL_ITEM = 'md:flex-col md:justify-center md:gap-0.5 md:px-1 md:py-1.5 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:py-0';
const RAIL_LABEL = 'md:text-center md:text-2xs md:leading-tight md:break-words lg:text-sm lg:leading-normal';

function NavLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const flag = item.badge ? (
    <>
      <span aria-label={`${item.badge} need attention`} className={`ml-auto rounded-full bg-attention px-1.5 text-xs font-bold text-attention-foreground md:absolute md:top-0.5 md:right-1.5 md:ml-0 lg:static lg:ml-auto ${item.children?.length ? 'lg:hidden' : ''}`}>{item.badge}</span>
    </>
  ) : null;
  const content = (
    <>
      <Icon name={item.icon} />
      <span className={RAIL_LABEL}>{item.label}</span>
      {flag}
    </>
  );
  return item.ready ? (
    <Link href={item.href} aria-current={item.active ? 'page' : undefined} title={item.label} onClick={onNavigate} className={`pcpc-nav-item relative ${RAIL_ITEM}`}>
      {content}
    </Link>
  ) : (
    <span aria-disabled="true" title={item.label} className={`pcpc-nav-item cursor-not-allowed opacity-50 ${RAIL_ITEM}`}>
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
        className="flex size-11 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground hover:bg-primary-hover"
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
function MoreSheet({ items, onClose, onSignOut }: { items: NavItem[]; onClose: () => void; onSignOut: () => void }) {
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
                <Link href={item.href} onClick={onClose} aria-current={item.active ? 'page' : undefined} className="flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold hover:bg-accent aria-[current=page]:bg-accent">
                  <Icon name={item.icon} />
                  {item.label}
                </Link>
              ) : (
                <span aria-disabled="true" className="flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold opacity-50">
                  <Icon name={item.icon} />
                  {item.label}
                </span>
              )}
            </li>
          ))}
          <li className="mt-1 border-t border-border pt-1" aria-hidden="true" />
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
  // The address holds the project's name; the server is asked about its id.
  const segment = params.projectId;
  const { data: resolved } = useProjectLookup(segment);
  const projectId = resolved?.id;
  const { data: project } = useProject(projectId);
  const [moreOpen, setMoreOpen] = useState(false);

  const portal = portalForProject(session, projectId);

  // Every page names itself to the browser tab and to screen readers (WCAG 2.4.2).
  const title = pageTitle(pathname, project ?? null);
  useEffect(() => {
    document.title = title;
  }, [title]);

  const overview = useMyOverview({ enabled: Boolean(session) });
  const base = resolved ? `/projects/${resolved.slug}` : '';
  const under = projectId && pathname.startsWith(base) ? pathname.slice(base.length) : '';
  const mine = overview.data?.projects.find((entry) => entry.projectId === projectId);
  // Instructions waiting on this person: everyone works on them in the Site Instruction Book.
  const awaiting = mine?.awaitingYou ?? 0;

  // The workspace group: the same four places on every screen. Opening a project adds a block below it; none of these move.
  const workspaceItems: NavItem[] = [
    { key: 'projects', label: 'Projects', icon: 'folder', href: '/projects', ready: true, tab: true, active: pathname === '/projects' },
    // On a phone, inside a project the bar belongs to the project: these wait under More.
    { key: 'calendar', label: 'Calendar', icon: 'calendar', href: '/calendar', ready: true, tab: !projectId, active: pathname.startsWith('/calendar') },
    ...(canViewOversight(session) ? [{ key: 'management', label: 'Management', icon: 'chart' as const, href: '/oversight', ready: true, tab: !projectId, active: pathname.startsWith('/oversight') }] : []),
    ...(isAdmin(session) ? [{ key: 'admin', label: 'Administration', icon: 'settings' as const, href: '/administration', ready: true, tab: !projectId, active: pathname.startsWith('/administration') }] : []),
  ];

  // The open project's block. Sections that are not built yet are left out, not shown greyed; sections the person may not use are never listed.
  const projectItems: NavItem[] = projectId
    ? sectionsFor(session, projectId)
        .filter((section) => section.ready)
        .map((section) => ({
          key: section.key,
          label: section.label,
          icon: section.icon,
          href: `${base}${section.path}`,
          ready: section.ready,
          tab: Boolean(section.tab),
          active: inSection(section, under),
          // A flag on Site inspection while an inspection is open: that is where there is something to write on.
          // The same flag carries what waits on the person: instructions to act on sit with the section where they are worked through.
          ...(() => {
            const total = section.key === 'site-inspection' ? awaiting : 0;
            return total > 0 ? { badge: total } : {};
          })(),
          ...(section.children
            ? {
                children: section.children.map((child) => ({
                  key: child.key,
                  label: child.label,
                  href: `${base}${child.path}`,
                  active: onScreen(child, under),
                  // What waits on the person is followed up on the Follow-up screen.
                  ...(child.key === 'follow-up' && awaiting > 0 ? { badge: awaiting } : {}),
                })),
              }
            : {}),
        }))
    : [];

  // The phone's bottom bar always starts with Projects. Inside a project the next tabs are its main sections; outside, the rest of the workspace.
  const tabItems = projectId ? [workspaceItems[0]!, ...projectItems.filter((item) => item.tab).slice(0, 3)] : workspaceItems.slice(0, 4);
  const moreItems = [...projectItems, ...workspaceItems].filter((item) => !tabItems.includes(item));
  const showTabBar = true;

  const roleText =
    membershipsFor(session, projectId)[0]?.role !== undefined
      ? roleLabel(membershipsFor(session, projectId)[0]!.role)
      : systemRoleLabel(session);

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
      <aside className="pcpc-sidebar sticky top-0 hidden h-dvh w-[5.5rem] shrink-0 flex-col md:flex lg:w-60">
        <Link href="/projects" className="flex items-center justify-center gap-3 px-3 py-4 lg:justify-start" aria-label="Pleng Project Control home">
          <BrandMark className="size-9" />
          <span className="hidden lg:block">
            <span className="block text-base leading-none font-extrabold tracking-tight">Pleng</span>
            <span className="mt-1 block text-2xs leading-none font-bold tracking-[0.08em] uppercase opacity-60">Project Control</span>
          </span>
        </Link>
        <nav aria-label="Primary" className="flex-1 overflow-y-auto px-2 pb-4 lg:px-3">
          <ul aria-label="Workspace" className="space-y-0.5">
            {workspaceItems.map((item) => (
              <li key={item.key}>
                <NavLink item={item} />
              </li>
            ))}
          </ul>
          {projectId && (
            <div role="group" aria-label="This project" className="mt-3 border-t border-sidebar-border pt-3">
              <div className="-mx-2 hidden lg:-mx-3 lg:block">
                <ProjectSwitcher project={project} currentId={projectId} />
              </div>
              <ul className="space-y-0.5">
                {projectItems.map((item) => (
                  <li key={item.key}>
                    <NavLink item={item} />
                    {item.children && item.children.length > 0 && (
                      <ul aria-label={`${item.label} screens`} className="mt-0.5 mb-1 ml-6 hidden space-y-0.5 border-l border-sidebar-border pl-2 lg:block">
                        {item.children.map((child) => (
                          <li key={child.key}>
                            <Link href={child.href} aria-current={child.active ? 'page' : undefined} className={`block rounded-md px-3 py-1.5 text-sm font-semibold hover:bg-accent/10 ${child.active ? 'bg-accent/10' : 'opacity-80'}`}>
                              {child.label}
                              {child.badge ? <span aria-label={`${child.badge} waiting for you`} className="ml-2 rounded-full bg-attention px-1.5 text-xs font-bold text-attention-foreground">{child.badge}</span> : null}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </nav>
        <div aria-label="Your settings" className="space-y-0.5 border-t border-sidebar-border p-2 lg:p-3">
          <ThemeToggle />
          <Link href="/account" title="My account" className={`pcpc-nav-item ${RAIL_ITEM}`}>
            <Icon name="settings" />
            <span className={RAIL_LABEL}>My account</span>
          </Link>
          <button type="button" title="Sign out" onClick={signOut} className={`pcpc-nav-item w-full ${RAIL_ITEM}`}>
            <Icon name="logout" />
            <span className={RAIL_LABEL}>Sign out</span>
          </button>
          {session && (
            <p className="hidden truncate px-3 pt-2 text-2xs font-bold tracking-wide uppercase opacity-60 lg:block">{`${session.user.fullName} \u00b7 ${roleText || 'PLENG'}`}</p>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="pt-safe sticky top-0 z-20 border-b border-border bg-card">
          <div className="pcpc-safe-x flex min-h-14 items-center gap-3">
            {projectId ? (
              <Link href="/projects" aria-label="Back to projects" className="-ml-2 flex size-11 items-center justify-center rounded-md hover:bg-accent md:hidden">
                <Icon name="back" />
              </Link>
            ) : (
              <Link href="/projects" aria-label="Pleng Project Control home" className="flex items-center gap-2 md:hidden">
                <BrandMark className="size-8" />
                <span className="text-sm font-extrabold tracking-tight">Pleng Project Control</span>
              </Link>
            )}
            <div className="min-w-0 flex-1">
              {project ? (
                <div className="flex min-w-0 items-center gap-2">
                  <span className="pcpc-code hidden shrink-0 sm:inline-block md:hidden lg:inline-block">{project.reference}</span>
                  <p className="truncate font-bold md:hidden lg:block">{project.name}</p>
                  {/* On a tablet the sidebar has no room for the switcher, so the project's name here opens it. */}
                  {projectId && (
                    <div className="hidden min-w-0 md:block lg:hidden">
                      <ProjectSwitcher compact project={project} currentId={projectId} />
                    </div>
                  )}
                </div>
              ) : (
                <p className="hidden truncate font-bold md:block">{projectId ? 'Project' : 'Your projects'}</p>
              )}
            </div>
            <NotificationBell />
            <UserMenu roleText={roleText} onSignOut={signOut} />
          </div>
        </header>

        <main id="main" tabIndex={-1} className={`outline-none pcpc-safe-x mx-auto w-full max-w-6xl flex-1 pt-4 md:pt-6 md:pb-8 ${showTabBar ? 'pb-28' : 'pb-8'}`}>
          {projectId && <SectionTabs projectId={projectId} waiting={awaiting} />}
          {children}
        </main>
      </div>

      {/* Phone bottom tab bar */}
      {showTabBar && (
        <nav aria-label="Primary" className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card md:hidden">
          <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabItems.length + 1}, minmax(0, 1fr))` }}>
            {tabItems.map((item) => {
              const active = item.active;
              const cell = 'flex min-h-14 flex-col items-center justify-center gap-1 border-t-2 text-xs font-bold';
              return (
                <li key={item.key}>
                  {item.ready ? (
                    <Link href={item.href} aria-current={active ? 'page' : undefined} className={`${cell} ${active ? 'border-portal text-foreground' : 'border-transparent text-muted-foreground'}`}>
                      <span className="relative">
                        <Icon name={item.icon} className="size-6" />
                        {item.badge ? <span aria-label={`${item.badge} need attention`} className="absolute -top-1 -right-2 min-w-4 rounded-full bg-attention px-1 text-center text-xs font-bold leading-4 text-attention-foreground">{item.badge}</span> : null}
                      </span>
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
            {(
              <li>
                <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" className="flex min-h-14 w-full flex-col items-center justify-center gap-1 border-t-2 border-transparent text-xs font-bold text-muted-foreground">
                  <Icon name="more" className="size-6" />
                  More
                </button>
              </li>
            )}
          </ul>
        </nav>
      )}

      {moreOpen && <MoreSheet items={moreItems} onClose={() => setMoreOpen(false)} onSignOut={signOut} />}
    </div>
  );
}
