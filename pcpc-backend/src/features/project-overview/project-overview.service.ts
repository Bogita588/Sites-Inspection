import type { AuthContext } from '../../shared/types/express-auth.js';
import { can, getAccessSummary, getVisibleVisibilities } from '../authorization/index.js';
import { awaitingStatuses, closeStatusesFor } from '../home/index.js';
import { listExtensions, listReports, listRequests, progressSummary } from '../progress/index.js';
import * as repo from './project-overview.repository.js';

/** Which look the page takes. It follows the person's role on this project; the Project Lead has no project role, only the system one. */
export type OverviewView = 'project_manager' | 'consultant' | 'clerk_of_works' | 'contractor' | 'lead' | 'client' | 'other';

const VIEW_OF_ROLE: Record<string, OverviewView> = {
  project_manager: 'project_manager',
  consultant: 'consultant',
  clerk_of_works: 'clerk_of_works',
  contractor_representative: 'contractor',
  client_representative: 'client',
  beneficiary_representative: 'client',
};

const GROUPS = {
  issued: ['issued', 'acknowledged'],
  inProgress: ['in_progress', 'reopened'],
  awaitingVerification: ['submitted_for_verification', 'site_verified'],
  completed: ['completed'],
  paused: ['paused', 'withdrawn', 'on_hold'],
} as const;

const today = (): string => new Date().toISOString().slice(0, 10);
const sum = (counts: Record<string, number>, statuses: readonly string[]): number => statuses.reduce((total, status) => total + (counts[status] ?? 0), 0);
const KIND_LABEL: Record<string, string> = { weekly: 'Weekly', biweekly: 'Two-weekly', monthly: 'Monthly', special: 'Special' };

export interface WaitingItem {
  kind: 'instruction' | 'report' | 'request' | 'extension' | 'suggestion';
  id: string;
  reference: string | null;
  title: string;
  status: string | null;
  dueDate: string | null;
  overdue: boolean;
}

/** Overdue first, then the earliest due, then those with no date. */
function byUrgency(a: WaitingItem, b: WaitingItem): number {
  if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
  if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
  if (a.dueDate) return -1;
  if (b.dueDate) return 1;
  return 0;
}

/** The phases before the work starts on site. */
const BEFORE_SITE_WORK = ['design_stage', 'dr_submitted', 'tendering', 'pending_ter', 're_tendering', 'pending_ter_approval'];

export interface PhaseNudge {
  suggestedPhase: 'in_progress' | 'completed';
  reason: string;
}

/**
 * A quiet suggestion for the project manager that the phase may be out of date. The system never changes the phase itself: it only
 * says why it thinks it should change, and the manager decides. Two causes, the verified progress first:
 *  - the latest signed-off report verifies 100% and the project is not Completed (or Closed): suggest Completed;
 *  - site work has been recorded while the project is still before In Progress: suggest In Progress.
 */
async function phaseNudge(projectId: string): Promise<PhaseNudge | null> {
  const phase = await repo.projectPhase(projectId);
  if (!phase || phase === 'completed' || phase === 'closed') return null;
  const verified = await repo.latestVerifiedPercent(projectId);
  if (verified !== null && verified >= 100) {
    return { suggestedPhase: 'completed', reason: 'The latest signed-off report verifies the work as 100% complete.' };
  }
  if (BEFORE_SITE_WORK.includes(phase) && (await repo.siteWorkStarted(projectId))) {
    return { suggestedPhase: 'in_progress', reason: 'Site work has been recorded, but the project is not yet In Progress.' };
  }
  return null;
}

/**
 * One project's Overview: what waits on the viewer, how the work stands and what has just happened. Everything is worked out here,
 * limited to what this person may see; a part they may not see is returned as null, so the screen simply leaves it out. The page only
 * reads: it creates, closes and links nothing.
 */
export async function overview(actor: AuthContext, projectId: string) {
  const access = await getAccessSummary(actor.userId);
  const membership = access.memberships.find((m) => m.projectId === projectId);
  const view: OverviewView = membership ? (VIEW_OF_ROLE[membership.role] ?? 'other') : access.systemPermissions.includes('oversight:view') ? 'lead' : 'other';
  const asks = (permission: string) => can(actor.userId, permission, { projectId });
  const [canInstructions, canProgress, canVisits, canOpenVisits, canDecideExtensions, canDecideSuggestions, canAsk, writesReports] = await Promise.all([
    asks('instruction:view'),
    asks('progress:view'),
    asks('site_visit:view'),
    asks('sim_page:open'),
    asks('extension:decide'),
    asks('suggestion:decide'),
    asks('progress:request'),
    asks('progress:submit'),
  ]);
  const day = today();
  const isClient = view === 'client';
  // The client sees what is shared with them and nothing internal: no overdue figures, no counts of work in progress.
  const showInstructionFigures = canInstructions && !isClient;

  const instructionVisibilities = canInstructions ? await getVisibleVisibilities(actor.userId, 'instruction:view', projectId) : [];
  const reportVisibilities = canProgress ? await getVisibleVisibilities(actor.userId, 'progress:view', projectId) : [];
  const visitVisibilities = canVisits ? await getVisibleVisibilities(actor.userId, 'site_visit:view', projectId) : [];

  // ---- progress, reports, requests: reused from the progress feature, so the own-only rules are the ones the Reports screen applies
  const page = { limit: 200, offset: 0 };
  const [progress, requests, submittedReports, signedOffReports, returnedReports, latestReports, extensionsAsked] = canProgress
    ? await Promise.all([
        progressSummary(actor, projectId),
        listRequests(actor, projectId, page),
        listReports(actor, projectId, { status: 'submitted', ...page }),
        listReports(actor, projectId, { status: 'signed_off', ...page }),
        listReports(actor, projectId, { status: 'returned', ...page }),
        listReports(actor, projectId, { limit: 1, offset: 0 }),
        canDecideExtensions ? listExtensions(actor, projectId, { status: 'requested', ...page }) : Promise.resolve([]),
      ])
    : [null, [], [], [], [], [], []];

  const openRequests = requests.filter((request) => request.status === 'open');
  const overdueRequests = openRequests.filter((request) => request.overdue);
  const latest = latestReports[0];

  // ---- instructions
  const counts = showInstructionFigures ? await repo.instructionCounts(projectId, instructionVisibilities) : {};
  const overdueInstructionCount = showInstructionFigures ? await repo.overdueInstructions(projectId, instructionVisibilities, day) : 0;

  // ---- what waits on this person
  let waiting: { total: number; items: WaitingItem[] } | null = null;
  if (view === 'project_manager' || view === 'consultant' || view === 'clerk_of_works' || view === 'contractor') {
    const items: WaitingItem[] = [];
    let total = 0;
    if (showInstructionFigures) {
      const statuses = await awaitingStatuses(membership!.role, projectId);
      total += sum(counts, statuses);
      let found = await repo.instructionsIn(projectId, statuses, instructionVisibilities, 50);
      // What the contractor asked or declined waits on the instruction's writer, not on the contractor.
      if (view === 'contractor') {
        const blocked = new Set(await repo.blockedOnPleng(projectId, statuses, instructionVisibilities));
        total -= blocked.size;
        found = found.filter((row) => !blocked.has(row.id));
      }
      found = found.slice(0, 5);
      const toClose = membership!.permissions.includes('instruction:close_own') ? await repo.writtenByIn(projectId, actor.userId, await closeStatusesFor(projectId), instructionVisibilities) : [];
      total += toClose.length;
      found = [...found, ...toClose].slice(0, 5);
      const asked = membership!.permissions.includes('instruction:create') ? await repo.openClarifications(projectId, actor.userId, instructionVisibilities, statuses) : [];
      const seen = new Set([...found, ...toClose].map((row) => row.id));
      const askedNew = asked.filter((row) => !seen.has(row.id));
      total += askedNew.length;
      for (const row of [...found, ...askedNew.slice(0, 5)]) {
        items.push({ kind: 'instruction', id: row.id, reference: row.reference, title: row.title, status: row.status, dueDate: row.dueDate, overdue: Boolean(row.dueDate && row.dueDate < day) });
      }
    }
    // Report requests addressed to the viewer, and (for the project manager) every one that is late.
    const requestsOnYou = view === 'project_manager' ? overdueRequests : openRequests;
    total += requestsOnYou.length;
    for (const request of requestsOnYou.slice(0, 5)) {
      items.push({ kind: 'request', id: request.id, reference: null, title: `${KIND_LABEL[request.kind] ?? request.kind} report, ${request.periodStart} to ${request.periodEnd}`, status: request.status, dueDate: request.dueDate, overdue: request.overdue });
    }
    // Reports sent back to their author, and reports the project manager has to sign off.
    const reportsOnYou = view === 'project_manager' ? submittedReports : writesReports ? returnedReports : [];
    total += reportsOnYou.length;
    for (const report of reportsOnYou.slice(0, 5)) {
      items.push({ kind: 'report', id: report.id, reference: report.reference, title: view === 'project_manager' ? 'Report to sign off' : 'Report sent back to you', status: report.status, dueDate: null, overdue: false });
    }
    if (canDecideExtensions) {
      total += extensionsAsked.length;
      for (const extension of extensionsAsked.slice(0, 5)) {
        items.push({ kind: 'extension', id: extension.id, reference: extension.reference, title: `Asked for ${extension.requestedDays} days more`, status: extension.status, dueDate: null, overdue: false });
      }
    }
    if (canDecideSuggestions || membership!.permissions.includes('instruction:create')) {
      const suggestions = await repo.suggestionsToDecide(projectId, actor.userId, canDecideSuggestions, await getVisibleVisibilities(actor.userId, 'suggestion:view', projectId), 5);
      total += suggestions.total;
      for (const suggestion of suggestions.items) items.push({ kind: 'suggestion', id: suggestion.id, reference: suggestion.reference, title: suggestion.title, status: 'submitted', dueDate: null, overdue: false });
    }
    waiting = { total, items: items.sort(byUrgency).slice(0, 5) };
  }

  // ---- the Project Lead and the client are not waited on: they are shown the newest instructions instead
  const newest = view === 'lead' || isClient ? await repo.latestInstructions(projectId, instructionVisibilities, 5) : null;

  // ---- inspections
  const found = canVisits || canOpenVisits ? await repo.inspections(projectId) : null;
  const inspections = canVisits && found ? { open: found.open, lastClosedAt: found.lastClosedAt, observations: await repo.observationCount(projectId, visitVisibilities) } : null;
  const banner = canOpenVisits && found?.newest ? { id: found.newest.id, reference: found.newest.reference, purpose: found.newest.purpose, scheduledAt: found.newest.scheduledAt, more: Math.max(0, found.open - 1) } : null;

  // ---- recent activity
  const recent = await repo.activity(
    projectId,
    {
      instructions: canInstructions ? instructionVisibilities : null,
      reports: canProgress ? { visibilities: reportVisibilities, viewerId: actor.userId, ownOnly: writesReports } : null,
      visits: canVisits,
    },
    8,
  );

  return {
    view,
    phaseNudge: view === 'project_manager' ? await phaseNudge(projectId) : null,
    banner,
    waiting,
    overdue: showInstructionFigures || canAsk || writesReports || view === 'lead' ? { instructions: overdueInstructionCount, requests: overdueRequests.length } : null,
    progress,
    reports: canProgress
      ? {
          openRequests: openRequests.length,
          overdueRequests: overdueRequests.length,
          awaitingSignOff: submittedReports.length,
          signedOff: signedOffReports.length,
          latest: latest ? { id: latest.id, reference: latest.reference, status: latest.status, periodStart: latest.periodStart, periodEnd: latest.periodEnd } : null,
        }
      : null,
    instructions: showInstructionFigures
      ? {
          total: Object.values(counts).reduce((a, b) => a + b, 0),
          groups: Object.fromEntries(Object.entries(GROUPS).map(([key, statuses]) => [key, sum(counts, statuses)])),
          overdue: overdueInstructionCount,
        }
      : null,
    latest: newest,
    inspections,
    activity: recent,
  };
}
