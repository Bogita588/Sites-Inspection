'use client';

import Link from 'next/link';

import { AdminOverview } from '@/components/admin/AdminOverview';
import { Icon } from '@/components/ui/Icon';
import { NoAccess } from '@/components/ui/NoAccess';
import { canDo, isAdmin } from '@/lib/portal';
import { useSession } from '@/lib/session';

export default function AdministrationPage() {
  const { session } = useSession();
  if (!isAdmin(session)) return <NoAccess what="administration" />;

  const tiles = [
    { href: '/administration/users', icon: 'users' as const, title: 'People', text: 'Invite people, reset passwords, disable accounts.' },
    { href: '/administration/organisations', icon: 'briefcase' as const, title: 'Organisations', text: 'PLENG, clients and contractors.' },
    { href: '/administration/disciplines', icon: 'list' as const, title: 'Disciplines', text: 'The disciplines people and records are tagged with, and which may lead a project.' },
    ...(canDo(session, 'audit:view') ? [{ href: '/administration/audit', icon: 'clipboard' as const, title: 'Audit log', text: 'Who did what and when, with filters and export.' }] : []),
    { href: '/administration/projects', icon: 'folder' as const, title: 'All projects', text: 'Every project with its manager, team and late instructions.' },
    { href: '/projects', icon: 'folder' as const, title: 'Projects', text: 'Create projects, then add organisations and people from each project\u2019s Team page.' },
    ...(canDo(session, 'settings:view') ? [
      { href: '/administration/emails', icon: 'clipboard' as const, title: 'Email log', text: 'What was emailed, what failed, and try again.' },
      { href: '/administration/settings', icon: 'list' as const, title: 'Settings', text: 'The email switch and alerts.' },
    ] : []),
  ];

  return (
    <>
      <h1 className="text-xl md:text-2xl">Administration</h1>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">Set up the people and projects. Everything here is recorded in the audit log.</p>
      <AdminOverview />
      <h2 className="pcpc-eyebrow mt-6 mb-2">Manage</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((tile) => (
          <li key={tile.href}>
            <Link href={tile.href} className="pcpc-card flex h-full min-h-24 items-start gap-3 p-4 hover:border-primary">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-sunken">
                <Icon name={tile.icon} className="size-5" />
              </span>
              <span>
                <span className="block font-bold">{tile.title}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{tile.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
