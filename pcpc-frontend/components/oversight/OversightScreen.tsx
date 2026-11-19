'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ACCENT, type Accent } from '@/lib/accent';
import { formatDateTime, formatHours, INSTRUCTION_STATUS_LABEL } from '@/lib/format';
import { useOversight } from '@/lib/queries';
import type { ApiOversight, ApiOversightStep } from '@/types/api';

const currentMonth = (): string => new Date().toISOString().slice(0, 7);
const instructionHref = (projectId: string, instructionId: string): string => `/projects/${projectId}/sim/instructions?open=${instructionId}`;
const days = (n: number): string => (n === 1 ? '1 day' : `${n} days`);
const monthName = (month: string): string => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** Up, down or the same compared with the month before: an arrow and words, never colour alone. */
function trend(now: number, before: number): { glyph: string; words: string } {
  if (now > before) return { glyph: '▲', words: `up ${now - before}` };
  if (now < before) return { glyph: '▼', words: `down ${before - now}` };
  return { glyph: '=', words: 'no change' };
}

function Card({ title, note, accent, children }: { title: string; note?: string; accent: Accent; children: ReactNode }) {
  return (
    <section className={`pcpc-card overflow-hidden border-t-4 ${ACCENT[accent].top}`} aria-label={title}>
      <div className={`border-b border-border p-3 md:p-4 ${ACCENT[accent].head}`}>
        <h2 className="text-lg font-bold">{title}</h2>
        {note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}
      </div>
      <div className="space-y-4 p-3 md:p-4">{children}</div>
    </section>
  );
}

function Table({ label, head, children }: { label: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table aria-label={label} className="w-full min-w-max text-left text-sm">
        <thead className="bg-sunken">
          <tr className="border-b border-border text-xs font-bold tracking-wide text-muted-foreground uppercase">
            {head.map((cell) => (
              <th key={cell} scope="col" className="px-3 py-2 font-bold">{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-border/60 [&>tr:hover]:bg-accent [&>tr:last-child]:border-b-0">{children}</tbody>
      </table>
    </div>
  );
}
const cell = 'px-3 py-2.5 align-top';

function InstructionLink({ item }: { item: { projectId: string; instructionId: string; reference: string; title: string } }) {
  return (
    <Link href={instructionHref(item.projectId, item.instructionId)} className="font-bold text-primary underline-offset-2 hover:underline">
      {item.reference}
      <span className="ml-1.5 font-normal text-muted-foreground">{item.title}</span>
    </Link>
  );
}

function Tile({ label, value, note }: { label: string; value: ReactNode; note: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.07] p-2.5 md:p-3">
      <p className="text-2xs font-bold tracking-[0.08em] text-white/60 uppercase">{label}</p>
      <p className="mt-0.5 text-2xl font-extrabold text-white tabular-nums md:text-3xl">{value}</p>
      <p className="mt-0.5 text-xs font-medium text-white/70">{note}</p>
    </div>
  );
}

/** The head of the page: the month, and the four numbers a person who runs several projects looks for first. */
function Hero({ data, month, onMonth }: { data: ApiOversight | undefined; month: string; onMonth: (value: string) => void }) {
  const issued = data?.monthly.reduce((sum, row) => sum + row.issued, 0) ?? 0;
  const issuedBefore = data?.monthly.reduce((sum, row) => sum + row.previous.issued, 0) ?? 0;
  const closed = data?.monthly.reduce((sum, row) => sum + row.closed, 0) ?? 0;
  const closedBefore = data?.monthly.reduce((sum, row) => sum + row.previous.closed, 0) ?? 0;
  const waiting = data ? data.verification.clerkOfWorks.waitingNow + data.verification.projectManager.waitingNow : 0;
  const compare = (now: number, before: number) => {
    const t = trend(now, before);
    return <><span aria-hidden="true">{t.glyph} </span>{`${t.words} on last month (${before})`}</>;
  };

  return (
    <section aria-label="Management summary" className="relative overflow-hidden rounded-2xl bg-[var(--sidebar)] text-white shadow-lg">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgb(98_188_201/0.22),transparent_55%)]" />
      <div className="relative p-3 md:p-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold tracking-tight text-white md:text-4xl">Management</h1>
            <p className="mt-1 text-sm text-white/75">
              {data ? `Across ${data.projectsCovered} ${data.projectsCovered === 1 ? 'project' : 'projects'}. ` : ''}What is late, how fast contractors respond, where verification waits, and how each project did.
            </p>
          </div>
          <label className="text-xs font-bold text-white/80">
            Month
            <input type="month" value={month} max={currentMonth()} onChange={(event) => event.target.value && onMonth(event.target.value)} className="pcpc-input mt-1 block min-h-11 text-sm" />
          </label>
        </div>
        {data && data.projectsCovered > 0 && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-1.5 md:mt-6 md:grid-cols-4 md:gap-3">
              <Tile label="Overdue" value={data.overdue.total} note={data.overdue.total === 0 ? 'Nothing is late' : `across ${data.overdue.projects.length} ${data.overdue.projects.length === 1 ? 'project' : 'projects'}`} />
              <Tile label="Waiting for verification" value={waiting} note={`${data.verification.clerkOfWorks.waitingNow} clerk of works · ${data.verification.projectManager.waitingNow} project manager`} />
              <Tile label={`Issued in ${monthName(data.month)}`} value={issued} note={compare(issued, issuedBefore)} />
              <Tile label={`Closed in ${monthName(data.month)}`} value={closed} note={compare(closed, closedBefore)} />
            </div>
            <p className="mt-3 text-xs text-white/60">Updated {formatDateTime(data.generatedAt)}</p>
          </>
        )}
      </div>
    </section>
  );
}

function Overdue({ data }: { data: ApiOversight['overdue'] }) {
  if (data.total === 0) return <Card title="Overdue instructions" accent="success"><p className="text-sm">Nothing is overdue.</p></Card>;
  const most = Math.max(...data.projects.map((row) => row.count), 1);
  return (
    <Card title="Overdue instructions" note="Issued, past the due date, and not yet closed." accent="danger">
      <p className="text-sm"><span className="text-3xl font-extrabold tabular-nums">{data.total}</span> overdue across {data.projects.length} {data.projects.length === 1 ? 'project' : 'projects'}</p>
      <ul aria-label="Overdue by project" className="space-y-3">
        {data.projects.map((row) => (
          <li key={row.projectId}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="min-w-0"><span className="font-bold">{row.reference}</span> <span className="text-muted-foreground">{row.name}</span></span>
              <span className="font-bold tabular-nums">{row.count} overdue <span className="font-normal text-muted-foreground">&middot; oldest {days(row.oldestDays)} late</span></span>
            </div>
            <div aria-hidden="true" className="mt-1 h-2.5 overflow-hidden rounded-full bg-danger-soft">
              <div className="h-full rounded-full bg-danger" style={{ width: `${Math.max(4, Math.round((row.count / most) * 100))}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <Table label="Most overdue instructions" head={['Instruction', 'Project', 'Contractor', 'Status', 'Late']}>
        {data.worst.map((row) => (
          <tr key={row.instructionId}>
            <td className={cell}><InstructionLink item={row} /></td>
            <td className={cell}>{row.projectReference}</td>
            <td className={cell}>{row.contractor ?? 'Unassigned'}</td>
            <td className={cell}><Badge>{INSTRUCTION_STATUS_LABEL[row.status as keyof typeof INSTRUCTION_STATUS_LABEL] ?? row.status}</Badge></td>
            <td className={`${cell} font-bold`}>{days(row.daysLate)}</td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

function Contractors({ rows, month }: { rows: ApiOversight['contractors']; month: string }) {
  return (
    <Card title="Contractor response" note={`For instructions issued in ${monthName(month)}. Times are elapsed time, weekends included; the middle value is shown.`} accent="info">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No instructions were issued this month.</p>
      ) : (
        <Table label="Contractor response" head={['Contractor', 'Issued', 'To acknowledge', 'To first submission', 'Not yet acknowledged', 'Sent back']}>
          {rows.map((row) => (
            <tr key={row.contractor}>
              <td className={`${cell} font-bold`}>{row.contractor}</td>
              <td className={`${cell} tabular-nums`}>{row.issued}</td>
              <td className={cell}>{formatHours(row.medianHoursToAcknowledge)}</td>
              <td className={cell}>{formatHours(row.medianHoursToSubmit)}</td>
              <td className={cell}>{row.unacknowledgedNow > 0 ? <span className="rounded bg-warning-soft px-2 py-0.5 font-bold text-warning tabular-nums">{row.unacknowledgedNow}</span> : <span className="tabular-nums">0</span>}</td>
              <td className={`${cell} tabular-nums`}>{row.sentBack}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

function Step({ title, step }: { title: string; step: ApiOversightStep }) {
  return (
    <div className={`rounded-lg border border-l-4 border-border p-3 ${step.waitingNow > 0 ? 'border-l-warning bg-warning-soft' : 'border-l-success bg-success-soft'}`}>
      <div className="text-sm font-bold">{title}</div>
      <div className="mt-1 text-3xl font-extrabold tabular-nums">{step.waitingNow}</div>
      <div className="text-sm text-muted-foreground">waiting now{step.waitingNow > 0 ? `, oldest ${days(step.oldestDays)}` : ''}</div>
      <div className="mt-1.5 text-sm text-muted-foreground">{`This month: ${step.finishedThisMonth} finished, typically ${formatHours(step.medianHoursThisMonth)}`}</div>
    </div>
  );
}

function Verification({ data }: { data: ApiOversight['verification'] }) {
  return (
    <Card title="Verification" note="Finished work waits for the clerk of works to check it on site, then for the project manager to verify and close it." accent="warning">
      <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <Step title="Waiting for the clerk of works" step={data.clerkOfWorks} />
        <span aria-hidden="true" className="hidden items-center text-2xl text-muted-foreground sm:flex">&rarr;</span>
        <Step title="Waiting for the project manager" step={data.projectManager} />
      </div>
      {data.oldest.length > 0 && (
        <Table label="Longest waiting" head={['Instruction', 'Project', 'Contractor', 'Waiting for', 'Waiting']}>
          {data.oldest.map((row) => (
            <tr key={row.instructionId}>
              <td className={cell}><InstructionLink item={row} /></td>
              <td className={cell}>{row.projectReference}</td>
              <td className={cell}>{row.contractor ?? 'Unassigned'}</td>
              <td className={cell}>{row.waitingOn === 'clerk_of_works' ? 'Clerk of works' : 'Project manager'}</td>
              <td className={`${cell} font-bold`}>{days(row.daysWaiting)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

function Monthly({ rows, month }: { rows: ApiOversight['monthly']; month: string }) {
  const beside = (now: number, before: number) => {
    const t = trend(now, before);
    return (
      <span className="tabular-nums">
        <span className="font-bold">{now}</span> <span className="text-xs text-muted-foreground">{`(before: ${before})`}</span>
        <span className="ml-1.5 text-xs font-semibold" title={t.words}><span aria-hidden="true">{t.glyph}</span><span className="sr-only">{t.words}</span></span>
      </span>
    );
  };
  return (
    <Card title="Project performance" note={`${monthName(month)}, with the month before in brackets.`} accent="success">
      <Table label="Project performance" head={['Project', 'Issued', 'Closed', 'Sent back', 'Open now']}>
        {rows.map((row) => (
          <tr key={row.projectId}>
            <td className={cell}>
              <Link href={`/projects/${row.projectId}`} className="font-bold text-primary underline-offset-2 hover:underline">{row.reference}</Link> <span className="text-muted-foreground">{row.name}</span>
            </td>
            <td className={cell}>{beside(row.issued, row.previous.issued)}</td>
            <td className={cell}>{beside(row.closed, row.previous.closed)}</td>
            <td className={`${cell} tabular-nums`}>{row.sentBack}</td>
            <td className={`${cell} font-bold tabular-nums`}>{row.openNow}</td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

/** The management view: the four questions a person who runs several projects asks, for one month. */
export function OversightScreen() {
  const [month, setMonth] = useState(currentMonth);
  const oversight = useOversight(month);
  const data = oversight.data;

  return (
    <>
      <Hero data={data} month={month} onMonth={setMonth} />

      <div className="mt-5 space-y-4">
        {oversight.isLoading && <LoadingBlock label="Loading the management view" />}
        {oversight.isError && <EmptyState title="Could not load this">Please try again in a moment.</EmptyState>}
        {data && data.projectsCovered === 0 && <EmptyState title="No projects yet">There is nothing to show until a project has been set up.</EmptyState>}
        {data && data.projectsCovered > 0 && (
          <>
            <Overdue data={data.overdue} />
            <Contractors rows={data.contractors} month={data.month} />
            <Verification data={data.verification} />
            <Monthly rows={data.monthly} month={data.month} />
          </>
        )}
      </div>
    </>
  );
}
