'use client';

import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/Badge';
import { WeekRecords } from '@/components/weekly/WeekRecords';
import { INCIDENT_LABEL, PPE_LABEL, STATUS_LABEL, STATUS_TONE, WEATHER_LABEL, dayLong, dayShort } from '@/lib/weekly-report';
import type { ApiProgressReportDetail, ApiReportTemplate, SectionData } from '@/types/api';

const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const Empty = ({ children = 'Nothing entered.' }: { children?: ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;
const Bullets = ({ lines }: { lines: string[] }) => <ul className="list-disc space-y-1 pl-5 text-sm">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>;
const None = ({ what }: { what: string }) => <Empty>{`No ${what} this week.`}</Empty>;

function Body({ sectionKey, data, report }: { sectionKey: string; data: SectionData | undefined; report: ApiProgressReportDetail }) {
  const d = data ?? {};
  const items = list<Record<string, unknown>>(d['items']);
  switch (sectionKey) {
    case 'intro': return String(d['text'] ?? '') ? <p className="whitespace-pre-line text-sm">{String(d['text'])}</p> : <Empty>Standard introduction only.</Empty>;
    case 'activities': return items.length === 0 ? <Empty /> : (
      <ul className="space-y-2">{items.map((a) => (
        <li key={String(a['id'])} className="rounded-lg border border-border p-3 text-sm"><div className="flex justify-between gap-3"><b>{String(a['name'])}</b><span className="tabular-nums">{a['percent'] === null ? '\u2013' : `${String(a['percent'])}%`}</span></div>
          <p className="text-xs text-muted-foreground">{a['previousPercent'] === null || a['previousPercent'] === undefined ? 'New this week' : `Last week ${String(a['previousPercent'])}%`}</p>{String(a['status'] ?? '') && <p className="mt-1">{String(a['status'])}</p>}</li>
      ))}</ul>
    );
    case 'summary': return (<div className="space-y-2"><Bullets lines={list<string>(d['bullets'])} />{typeof d['overallPercent'] === 'number' && <p className="text-sm font-bold">{`Overall physical progress: ${d['overallPercent']}%`}</p>}</div>);
    case 'qualityChecks': case 'qualityAssurance': case 'matters': return d['none'] === true ? <None what="entries" /> : list<string>(d['bullets']).length ? <Bullets lines={list<string>(d['bullets'])} /> : <Empty />;
    case 'materials': return d['none'] === true ? <None what="deliveries" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${String(i['material'])}: ${String(i['quantity'])} ${String(i['unit'])}${i['note'] ? ` (${String(i['note'])})` : ''}`)} />;
    case 'instructions': return (<div className="space-y-3"><WeekRecords derived={report.derived} />{items.length === 0 ? <Empty>No other instructions entered by the clerk of works.</Empty> : <Bullets lines={items.map((i) => `${dayShort(String(i['date']))}: ${String(i['text'])}`)} />}</div>);
    case 'visitors': return d['none'] === true ? <None what="visitors" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${dayShort(String(i['date']))}: ${String(i['name'])}${i['role'] ? `, ${String(i['role'])}` : ''}${i['organisation'] ? `, ${String(i['organisation'])}` : ''}`)} />;
    case 'targets': { const lines = (report.derived?.targets ?? []).filter((l) => l.previousTarget !== null || l.nextTarget !== null); return lines.length === 0 ? <Empty /> : <Bullets lines={lines.map((l) => `${l.name}: ${l.previousTarget === null ? 'no target last week' : `target last week ${l.previousTarget}%`}, done ${l.percent === null ? '-' : `${l.percent}%`}${l.deviation === null ? '' : `, deviation ${l.deviation > 0 ? '+' : ''}${l.deviation}%`}${l.nextTarget === null ? '' : `. Target for next week ${l.nextTarget}%`}`)} />; }
    case 'meetings': return d['none'] === true ? <None what="meetings" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${dayShort(String(i['date']))}: ${String(i['subject'])}. ${String(i['notes'])}`)} />;
    case 'rfis': return d['none'] === true ? <None what="requests for information" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${dayShort(String(i['date']))}: ${String(i['subject'])} (${i['responded'] ? `answered ${String(i['responded'])}` : 'waiting for an answer'})`)} />;
    case 'variations': return d['none'] === true ? <None what="variations" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${i['reference'] ? `${String(i['reference'])}: ` : ''}${String(i['description'])}${i['effect'] ? `. Effect: ${String(i['effect'])}` : ''}`)} />;
    case 'equipment': return d['none'] === true ? <None what="equipment" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${String(i['name'])} x${String(i['number'])}${i['work'] ? `, ${String(i['work'])}` : ''}: ${String(i['hours'])} h`)} />;
    case 'ehsTraining': return d['none'] === true ? <None what="training" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${dayShort(String(i['date']))}: ${String(i['topic'])} (${String(i['trained'])} trained)`)} />;
    case 'hazards': return d['none'] === true ? <None what="hazards" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${String(i['hazard'])}. Control: ${String(i['control'])} (${i['status'] === 'open' ? 'open' : 'controlled'})`)} />;
    case 'incidents': return d['none'] === true ? <None what="incidents" /> : items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${dayShort(String(i['date']))}, ${INCIDENT_LABEL[String(i['category'])] ?? String(i['category'])}: ${String(i['what'])}${i['action'] ? ` Action: ${String(i['action'])}` : ''}`)} />;
    case 'ppe': return items.length === 0 ? <Empty /> : <Bullets lines={items.map((i) => `${String(i['item'])}: ${PPE_LABEL[String(i['state'])] ?? String(i['state'])}${i['note'] ? ` (${String(i['note'])})` : ''}`)} />;
    case 'emergencyPlan': return d['unchanged'] === true ? <Empty>The plan is unchanged.</Empty> : <p className="whitespace-pre-line text-sm">{String(d['update'] ?? '')}</p>;
    case 'weather': {
      const days = Object.entries((d['days'] ?? {}) as Record<string, { morning: string; afternoon: string; hoursLost: number; note: string }>).sort(([a], [b]) => a.localeCompare(b));
      return days.length === 0 ? <Empty /> : <Bullets lines={days.map(([date, w]) => `${dayLong(date)}: ${WEATHER_LABEL[w.morning] ?? w.morning}, then ${WEATHER_LABEL[w.afternoon] ?? w.afternoon}${w.hoursLost ? `. ${w.hoursLost} h lost` : ''}${w.note ? `. ${w.note}` : ''}`)} />;
    }
    case 'labour': {
      const perDay = report.derived?.labour.perDay ?? [];
      const trades = list<string>(d['trades']);
      const days = (d['days'] ?? {}) as Record<string, { counts: Record<string, number> }>;
      if (perDay.length === 0) return <Empty />;
      return (
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th scope="col" className="py-1 pr-3">Trade</th>{perDay.map((p) => <th key={p.date} scope="col" className="px-2 text-center">{dayShort(p.date)}</th>)}</tr></thead>
          <tbody>{trades.map((t) => <tr key={t} className="border-t border-border"><th scope="row" className="py-1 pr-3 text-left font-medium">{t}</th>{perDay.map((p) => <td key={p.date} className="px-2 text-center tabular-nums">{days[p.date]?.counts[t] ?? 0}</td>)}</tr>)}
            {([['Total', 'total'], ['Men', 'men'], ['Women', 'women'], ['PWD', 'pwd'], ['Plant', 'plant']] as const).map(([label, field]) => <tr key={field} className="border-t border-border font-semibold"><th scope="row" className="py-1 pr-3 text-left">{label}</th>{perDay.map((p) => <td key={p.date} className="px-2 text-center tabular-nums">{p[field]}</td>)}</tr>)}</tbody></table>
          <p className="mt-2 text-xs text-muted-foreground">{`Week: ${report.derived!.labour.week.men} men, ${report.derived!.labour.week.women} women, ${report.derived!.labour.week.pwd} PWD.`}</p></div>
      );
    }
    case 'photos': return <p className="text-sm">{`${report.derived?.photoCount ?? 0} photograph(s), shown under Files.`}</p>;
    default: return null;
  }
}

/** A structured weekly report, read-only: what the clerk of works entered, section by section, for the project manager, consultants and the client. */
export function WeeklyReportView({ report, template, showStatus }: { report: ApiProgressReportDetail; template: ApiReportTemplate; showStatus: boolean }) {
  const sections = report.content?.sections ?? {};
  return (
    <div className="space-y-4" aria-label="The weekly report">
      {report.documentNumber && <p className="pcpc-eyebrow">{`${report.documentNumber} · Week ${String(report.weekNumber ?? '').padStart(2, '0')}`}</p>}
      {template.sections.map((section) => {
        const status = report.completeness?.[section.key] ?? 'not_started';
        return (
          <section key={section.key} aria-label={`${section.number} ${section.title}`} className="space-y-2">
            <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold">{`${section.number} ${section.title}`}</h2>{showStatus && <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>}</div>
            <Body sectionKey={section.key} data={sections[section.key]} report={report} />
          </section>
        );
      })}
    </div>
  );
}
