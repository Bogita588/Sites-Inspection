'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { formatHours, INSTRUCTION_STATUS_LABEL } from '@/lib/format';
import { useOversight } from '@/lib/queries';
import type { ApiOversight, ApiOversightStep } from '@/types/api';

const currentMonth = (): string => new Date().toISOString().slice(0, 7);
const instructionHref = (projectId: string, instructionId: string): string => `/projects/${projectId}/instructions?open=${instructionId}`;
const days = (n: number): string => (n === 1 ? '1 day' : `${n} days`);

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="pcpc-card space-y-3 p-4" aria-label={title}>
      <div>
        <h2 className="text-base">{title}</h2>
        {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Table({ label, head, children }: { label: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full min-w-max text-left text-sm">
        <thead>
          <tr className="border-b border-border text-2xs font-bold uppercase tracking-wide text-muted-foreground">
            {head.map((cell) => (
              <th key={cell} scope="col" className="px-2 py-1.5 font-bold">{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-border/60">{children}</tbody>
      </table>
    </div>
  );
}
const cell = 'px-2 py-2 align-top';

function InstructionLink({ item }: { item: { projectId: string; instructionId: string; reference: string; title: string } }) {
  return (
    <Link href={instructionHref(item.projectId, item.instructionId)} className="font-bold hover:underline">
      {item.reference}
      <span className="ml-1.5 font-normal text-muted-foreground">{item.title}</span>
    </Link>
  );
}

function Overdue({ data }: { data: ApiOversight['overdue'] }) {
  if (data.total === 0) return <Card title="Overdue instructions"><p className="text-sm text-muted-foreground">Nothing is overdue.</p></Card>;
  return (
    <Card title="Overdue instructions" note="Issued, past the due date, and not yet closed.">
      <p className="text-sm"><span className="text-2xl font-bold">{data.total}</span> overdue across {data.projects.length} {data.projects.length === 1 ? 'project' : 'projects'}</p>
      <Table label="Overdue by project" head={['Project', 'Overdue', 'Oldest']}>
        {data.projects.map((row) => (
          <tr key={row.projectId}>
            <td className={cell}>{row.reference} <span className="text-muted-foreground">{row.name}</span></td>
            <td className={`${cell} font-bold`}>{row.count}</td>
            <td className={cell}>{days(row.oldestDays)} late</td>
          </tr>
        ))}
      </Table>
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
    <Card title="Contractor response" note={`For instructions issued in ${month}. Times are elapsed time, weekends included; the middle value is shown.`}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No instructions were issued this month.</p>
      ) : (
        <Table label="Contractor response" head={['Contractor', 'Issued', 'To acknowledge', 'To first submission', 'Not yet acknowledged', 'Sent back']}>
          {rows.map((row) => (
            <tr key={row.contractor}>
              <td className={`${cell} font-bold`}>{row.contractor}</td>
              <td className={cell}>{row.issued}</td>
              <td className={cell}>{formatHours(row.medianHoursToAcknowledge)}</td>
              <td className={cell}>{formatHours(row.medianHoursToSubmit)}</td>
              <td className={`${cell} ${row.unacknowledgedNow > 0 ? 'font-bold' : ''}`}>{row.unacknowledgedNow}</td>
              <td className={cell}>{row.sentBack}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

function Step({ title, step }: { title: string; step: ApiOversightStep }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3">
      <div className="text-xs font-bold">{title}</div>
      <div className="mt-1 text-2xl font-bold">{step.waitingNow}</div>
      <div className="text-2xs text-muted-foreground">waiting now{step.waitingNow > 0 ? `, oldest ${days(step.oldestDays)}` : ''}</div>
      <div className="mt-1.5 text-2xs text-muted-foreground">{`This month: ${step.finishedThisMonth} finished, typically ${formatHours(step.medianHoursThisMonth)}`}</div>
    </div>
  );
}

function Verification({ data }: { data: ApiOversight['verification'] }) {
  return (
    <Card title="Verification" note="Finished work waits for the clerk of works to check it on site, then for the project manager to verify and close it.">
      <div className="grid gap-3 sm:grid-cols-2">
        <Step title="Waiting for the clerk of works" step={data.clerkOfWorks} />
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
  const beside = (now: number, before: number) => <span>{now} <span className="text-2xs text-muted-foreground">{`(before: ${before})`}</span></span>;
  return (
    <Card title="Project performance" note={`${month}, with the month before in brackets.`}>
      <Table label="Project performance" head={['Project', 'Issued', 'Closed', 'Sent back', 'Open now']}>
        {rows.map((row) => (
          <tr key={row.projectId}>
            <td className={cell}>
              <Link href={`/projects/${row.projectId}`} className="font-bold hover:underline">{row.reference}</Link> <span className="text-muted-foreground">{row.name}</span>
            </td>
            <td className={cell}>{beside(row.issued, row.previous.issued)}</td>
            <td className={cell}>{beside(row.closed, row.previous.closed)}</td>
            <td className={cell}>{row.sentBack}</td>
            <td className={cell}>{row.openNow}</td>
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl">Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data ? `Across ${data.projectsCovered} ${data.projectsCovered === 1 ? 'project' : 'projects'}. ` : ''}What is late, how fast contractors respond, where verification waits, and how each project did.
          </p>
        </div>
        <label className="text-xs font-bold">
          Month
          <input type="month" value={month} max={currentMonth()} onChange={(event) => event.target.value && setMonth(event.target.value)} className="pcpc-input mt-1 block min-h-11 text-sm" />
        </label>
      </div>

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
