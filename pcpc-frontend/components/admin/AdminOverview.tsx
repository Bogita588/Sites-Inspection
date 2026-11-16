'use client';

import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { LoadingBlock } from '@/components/ui/Spinner';
import { humanizeAction } from '@/lib/audit';
import { formatDateTime } from '@/lib/format';
import { useAdminOverview } from '@/lib/queries';
import type { ApiAdminOverview } from '@/types/api';

const PHASES: Record<string, string> = { scoping: 'Scoping', design: 'Design', tendering: 'Tendering', implementation: 'Implementation', completion: 'Completion' };
const ORG_TYPES: Record<string, string> = { pleng: 'PLENG', client: 'Clients', contractor: 'Contractors', other: 'Other' };

function Stat({ label, value, hint, tone }: { label: string; value: number | string; hint?: string; tone?: 'danger' | 'warning' }) {
  return (
    <div className="pcpc-card p-4">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className={`mt-1 text-3xl font-extrabold ${tone === 'danger' ? 'text-danger' : tone === 'warning' ? 'text-warning' : ''}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

interface Item {
  key: string;
  text: string;
  detail?: string;
  href: string;
  tone: 'warning' | 'danger';
}

/** What needs the administrator's attention, each with a link to where it is fixed. */
export function attentionItems(data: ApiAdminOverview): Item[] {
  const a = data.attention;
  return [
    ...a.lockedAccounts.map((u): Item => ({ key: `l-${u.id}`, text: `${u.fullName} is locked out`, detail: u.lockedUntil ? `until ${formatDateTime(u.lockedUntil)}` : undefined, href: '/administration/users', tone: 'danger' })),
    ...(a.failedEmails > 0 ? [{ key: 'mail', text: `${a.failedEmails} ${a.failedEmails === 1 ? 'email' : 'emails'} failed in the last 24 hours`, href: '/administration/emails?status=failed', tone: 'danger' as const }] : []),
    ...a.staleInvites.map((u): Item => ({ key: `i-${u.id}`, text: `${u.fullName} has not accepted their invitation`, detail: `invited ${formatDateTime(u.invitedAt)}`, href: '/administration/users', tone: 'warning' })),
    ...a.projectsWithoutManager.map((p): Item => ({ key: `m-${p.id}`, text: `${p.reference} ${p.name} has no project manager`, href: `/projects/${p.id}/team`, tone: 'danger' })),
    ...a.projectsWithoutClerk.map((p): Item => ({ key: `c-${p.id}`, text: `${p.reference} ${p.name} has no clerk of works`, href: `/projects/${p.id}/team`, tone: 'warning' })),
  ];
}

/** The top of the Administration page: how the platform is doing, what needs attention, and what just happened. */
export function AdminOverview() {
  const overview = useAdminOverview();
  if (overview.isPending) return <LoadingBlock label="Loading the overview" />;
  if (overview.isError) {
    return (
      <div className="pcpc-card flex items-center justify-between gap-3 p-4 text-sm">
        <span>Could not load the overview.</span>
        <button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={() => void overview.refetch()}>Try again</button>
      </div>
    );
  }
  const data = overview.data;
  const items = attentionItems(data);
  const activeProjects = data.projects.byStatus['active'] ?? 0;
  const phases = Object.entries(data.projects.activeByPhase).filter(([, n]) => n > 0);

  return (
    <div className="space-y-5">
      <ul aria-label="Totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <li><Stat label="People" value={(data.people.active ?? 0) + (data.people.invited ?? 0)} hint={`${data.people.active ?? 0} active, ${data.people.invited ?? 0} invited, ${data.people.disabled ?? 0} disabled`} /></li>
        <li><Stat label="Active projects" value={activeProjects} hint={phases.map(([k, n]) => `${n} ${PHASES[k] ?? k}`).join(', ') || 'None yet'} /></li>
        <li><Stat label="Organisations" value={Object.values(data.organisations).reduce((a, b) => a + b, 0)} hint={Object.entries(data.organisations).map(([k, n]) => `${n} ${ORG_TYPES[k] ?? k}`).join(', ')} /></li>
        <li>
          <Stat
            label="Email"
            value={data.email.enabled ? 'On' : 'Off'}
            hint={`${data.email.waiting} waiting, ${data.email.last24h['sent'] ?? 0} sent in 24h`}
            {...(data.email.last24h['failed'] ? { tone: 'danger' as const } : {})}
          />
        </li>
      </ul>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="pcpc-card p-4" aria-labelledby="attention">
          <h2 id="attention" className="pcpc-eyebrow mb-2">Needs attention</h2>
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing needs attention right now.</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.key}>
                  <Link href={item.href} className="flex items-start gap-2 rounded-md p-2 text-sm hover:bg-accent">
                    <Badge tone={item.tone}>{item.tone === 'danger' ? 'Act' : 'Check'}</Badge>
                    <span>{item.text}{item.detail && <span className="block text-xs text-muted-foreground">{item.detail}</span>}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="pcpc-card p-4" aria-labelledby="recent">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="recent" className="pcpc-eyebrow">Recent activity</h2>
            <Link href="/administration/audit" className="text-xs text-info hover:underline">Open the audit log</Link>
          </div>
          {data.activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing has been recorded yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {data.activity.map((a) => (
                <li key={a.id} className="text-sm">
                  <span className="font-semibold">{humanizeAction(a.action)}</span>
                  <span className="block text-xs text-muted-foreground">{a.actorName ?? 'System'} &middot; {formatDateTime(a.occurredAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
