import type { Session, SiteVisitType } from '@/types/api';
import { canDo } from '@/lib/portal';

/** The server refuses an emergency visit without a reason of at least this length. */
export const MIN_EMERGENCY_REASON = 10;

/** What to tell the person about the emergency reason, or null when it is fine (or not needed). */
export function emergencyReasonError(visitType: SiteVisitType, reason: string): string | null {
  if (visitType !== 'emergency') return null;
  const length = reason.trim().length;
  if (length === 0) return 'Say why this cannot wait.';
  if (length < MIN_EMERGENCY_REASON) return `Add a little more detail (at least ${MIN_EMERGENCY_REASON} characters).`;
  return null;
}

/** Anyone on the project may ask for an emergency visit; ordinary requests follow the role's permission. */
export function mayRequestVisit(session: Session | null, projectId: string): boolean {
  return canDo(session, 'site_visit:request', projectId) || canDo(session, 'site_visit:request_emergency', projectId);
}

/** An emergency visit is also decided by the project manager; an ordinary one only by whoever holds site_visit:approve. */
export function mayDecideVisit(session: Session | null, projectId: string, visitType: SiteVisitType): boolean {
  if (canDo(session, 'site_visit:approve', projectId)) return true;
  return visitType === 'emergency' && canDo(session, 'site_visit:approve_emergency', projectId);
}
