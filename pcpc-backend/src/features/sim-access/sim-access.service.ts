import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { can } from '../authorization/index.js';
import * as repo from './sim-access.repository.js';

// ---------------------------------------------------------------------------------------------------------------------
// The SIM page of an inspection. An inspection IS its SIM page: it is written on while it is open, and it locks when the
// project manager closes it. Who may write is decided here, in one place, for the SIM feature, the page's own files and
// the inspection itself. It lives apart from site-visits so that files and instructions can ask without a circular import.
// ---------------------------------------------------------------------------------------------------------------------

const CLOSED_MESSAGE = 'This inspection is closed, so its Site Instruction Manual page is locked.';
const SCHEDULED_MESSAGE = 'This inspection is scheduled. Start it on site to write on its page.';
const CANCELLED_MESSAGE = 'This inspection was cancelled, so its page cannot be written on.';
const READ_ONLY_MESSAGE = 'Your role can read this Site Instruction Manual page but not write on it.';

function lockedMessage(status: string): string {
  return status === 'scheduled' ? SCHEDULED_MESSAGE : status === 'cancelled' ? CANCELLED_MESSAGE : CLOSED_MESSAGE;
}

export async function getVisit(projectId: string, id: string) {
  const visit = await repo.findVisit(projectId, id);
  if (!visit) throw new NotFoundError('Inspection not found');
  return { ...publicRecord(visit), attendees: await repo.listVisitAttendees(id) };
}

export interface SimAccess {
  visit: Awaited<ReturnType<typeof getVisit>>;
  canWrite: boolean;
  /** Whether this person may add suggestions to the page right now: everyone who writes on it, and the client side, who write nothing else. */
  canSuggest: boolean;
  /** Whether this person may close the page right now (the project manager, while it is open). */
  canClose: boolean;
  /** Whether this person may file or correct pages of the paper manual right now (the people who file it, while the page is open). */
  canFilePages: boolean;
  /** Why the page cannot be written on right now; null when it can. */
  lockedReason: string | null;
  /** 'closed' = the inspection is closed, cancelled or not started yet (a state); 'read_only' = it is open but this role cannot write; null = writable. */
  lockedKind: 'closed' | 'read_only' | null;
}

export async function getSimAccess(actor: AuthContext, projectId: string, visitId: string): Promise<SimAccess> {
  const visit = await getVisit(projectId, visitId);
  if (visit.status !== 'open') return { visit, canWrite: false, canSuggest: false, canClose: false, canFilePages: false, lockedReason: lockedMessage(visit.status), lockedKind: 'closed' };
  const [writer, suggester, closer, filer] = await Promise.all([
    can(actor.userId, 'observation:create', { projectId }),
    can(actor.userId, 'suggestion:create', { projectId }),
    can(actor.userId, 'sim_page:close', { projectId }),
    can(actor.userId, 'sim_page:upload', { projectId }),
  ]);
  if (writer) return { visit, canWrite: true, canSuggest: true, canClose: closer, canFilePages: filer, lockedReason: null, lockedKind: null };
  // The client side may add suggestions to an open page, and nothing else on it.
  return { visit, canWrite: false, canSuggest: suggester, canClose: closer, canFilePages: filer, lockedReason: suggester ? 'Your role may add suggestions to this page, but not other entries.' : READ_ONLY_MESSAGE, lockedKind: 'read_only' };
}

/** Throws unless the actor may write on this inspection's SIM page right now. */
export async function assertSimWriter(actor: AuthContext, projectId: string, visitId: string): Promise<void> {
  const access = await getSimAccess(actor, projectId, visitId);
  if (access.canWrite) return;
  const message = access.lockedReason ?? 'This Site Instruction Manual page cannot be written on.';
  throw access.lockedKind === 'closed' ? new ConflictError(message) : new ForbiddenError(message);
}

/** Throws unless this inspection's page is still open. Closing locks it for everyone: the paper manual can no longer be filed or corrected. */
export async function assertSimOpen(projectId: string, visitId: string): Promise<void> {
  const visit = await getVisit(projectId, visitId);
  if (visit.status !== 'open') throw new ConflictError(lockedMessage(visit.status));
}
