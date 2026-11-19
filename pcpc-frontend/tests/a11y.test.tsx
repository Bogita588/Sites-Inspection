import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AttentionPanel } from '@/components/home/AttentionPanel';
import { ProjectsPanel } from '@/components/home/ProjectsPanel';
import { SchedulePanel } from '@/components/home/SchedulePanel';
import { OverviewView } from '@/components/overview/OverviewView';
import { OversightScreen } from '@/components/oversight/OversightScreen';
import { ProgressGauge } from '@/components/progress/ProgressGauge';
import { ProjectHero } from '@/components/projects/ProjectHero';
import { DownloadBookDialog } from '@/components/sim/DownloadBookDialog';
import { OpenInspectionDialog } from '@/components/sim/OpenInspectionDialog';
import { Field } from '@/components/ui/Field';
import type { ApiOversight, ApiOverviewInspection, ApiProjectOverview, Project } from '@/types/api';

import { expectNoAxeViolations } from './axe';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.setConfig({ testTimeout: 30_000 });

const project = (id: string, name: string, phase: Project['lifecyclePhase']): Project => ({ id, reference: `P-${id}`, name, description: null, locationText: 'Githumu', lifecyclePhase: phase, status: 'active', plannedStartDate: '2026-11-01', plannedEndDate: '2026-11-30', createdAt: '2026-10-01T00:00:00Z', version: 1 }) as Project;

const overview: ApiProjectOverview = {
  view: 'project_manager', phaseNudge: null, banner: null,
  waiting: { total: 1, items: [{ kind: 'instruction', id: 'i1', reference: 'INS-1', title: 'Repair the slab', status: 'issued', dueDate: '2026-11-20', overdue: true }] },
  overdue: { instructions: 1, requests: 0 },
  progress: null,
  reports: { openRequests: 1, overdueRequests: 0, awaitingSignOff: 0, signedOff: 0, latest: null },
  instructions: { total: 3, overdue: 1, groups: { issued: 1, inProgress: 1, awaitingVerification: 1, completed: 0, paused: 0 } },
  latest: null, inspections: { open: 1, observations: 2, lastClosedAt: null }, activity: [],
};

const oversight: ApiOversight = {
  month: '2026-11', projectsCovered: 1, generatedAt: '2026-11-19T10:00:00Z',
  overdue: { total: 1, projects: [{ projectId: 'p1', reference: 'P-1', name: 'Githumu Hospital', count: 1, oldestDays: 4 }], worst: [{ projectId: 'p1', projectReference: 'P-1', projectName: 'Githumu Hospital', contractor: 'BuildCo', instructionId: 'i1', reference: 'INS-1', title: 'Repair', dueDate: '2026-11-15', status: 'in_progress', daysLate: 4 }] },
  contractors: [{ contractor: 'BuildCo', issued: 2, medianHoursToAcknowledge: 5, medianHoursToSubmit: 30, unacknowledgedNow: 1, sentBack: 0 }],
  verification: { clerkOfWorks: { waitingNow: 1, oldestDays: 2, medianHoursThisMonth: 10, finishedThisMonth: 1 }, projectManager: { waitingNow: 0, oldestDays: 0, medianHoursThisMonth: null, finishedThisMonth: 0 }, oldest: [] },
  monthly: [{ projectId: 'p1', reference: 'P-1', name: 'Githumu Hospital', issued: 2, closed: 1, sentBack: 0, openNow: 1, previous: { issued: 1, closed: 1 } }],
};
vi.mock('@/lib/queries', () => ({ useOversight: () => ({ data: oversight }) }));

const inspection: ApiOverviewInspection = { id: 's1', projectId: 'p1', projectName: 'Githumu Hospital', projectReference: 'P-1', reference: 'SV-1', purpose: 'Slab pour', visitType: 'routine', scheduledAt: '2026-11-19T08:00:00Z', locationText: 'Level 3' } as ApiOverviewInspection;

describe('accessibility checks (structure, names, roles, labels)', () => {
  it('the project hero', async () => {
    const { container } = render(<ProjectHero reference="MF-1" name="Githumu Hospital" location="Githumu" description="New wards" phase="in_progress" since={{ date: '2026-11-03', days: 12 }} clientName="Demo Client" clientPhase="10" budget="1000000" projectManager="Peter" start="2026-11-01" end="2026-11-30" today="2026-11-15" roleLabel="Consultant" onChangePhase={() => {}} onNewInspection={() => {}} />);
    await expectNoAxeViolations(container);
  });

  it('the project overview', async () => {
    const { container } = render(<OverviewView projectId="p1" data={overview} />);
    await expectNoAxeViolations(container);
  });

  it('the Projects page panels', async () => {
    const projects = [project('1', 'Githumu Hospital', 'in_progress'), project('2', 'Westlands Tower', 'on_hold')];
    const counts = [{ projectId: '1', openInspections: 1, awaitingYou: 2 }] as never;
    const { container } = render(<><ProjectsPanel projects={projects} loading={false} failed={false} onRetry={() => {}} counts={counts} roleOn={() => 'Consultant'} onNewProject={() => {}} onNewInspection={() => {}} /><SchedulePanel inspections={[inspection]} /><AttentionPanel projects={projects} counts={counts} /></>);
    await expectNoAxeViolations(container);
  });

  it('the Management page', async () => {
    const { container } = render(<OversightScreen />);
    await expectNoAxeViolations(container);
  });

  it('a form dialog, with its fields, hints and errors', async () => {
    const { baseElement } = render(<OpenInspectionDialog projects={[{ id: 'p1', label: 'Githumu Hospital' }]} onClose={() => {}} onConfirm={async () => {}} />);
    await expectNoAxeViolations(baseElement);
  });

  it('the progress band', async () => {
    const { container } = render(<ProgressGauge summary={{ originalStartDate: '2026-01-01', originalEndDate: '2026-11-30', plannedPercent: 62.1, reported: null, verified: null, extension: { grantedDays: 0, extendedEndDate: null, pending: 0 } }} />);
    await expectNoAxeViolations(container);
  });

  it('the dialog for printing the book, with its days and its tick box', async () => {
    const { baseElement } = render(<DownloadBookDialog projectId="p1" onClose={() => {}} />);
    await expectNoAxeViolations(baseElement);
  });

  it('a field with a hint and an error', async () => {
    const { container } = render(<form><Field label="Email" required hint="The address you sign in with." error="Enter a valid email address."><input type="email" /></Field></form>);
    await expectNoAxeViolations(container);
    expect(container.querySelector('input')).toHaveAttribute('aria-invalid', 'true');
  });

  it('the checker itself does find a problem, so a pass means something', async () => {
    // Deliberately broken markup (no button name, no alt) to prove the checker catches it.
    /* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */
    const { container } = render(<div><button type="button" /><img src="/x.png" /></div>);
    await expect(expectNoAxeViolations(container)).rejects.toThrow(/button-name|image-alt/);
  });
});
