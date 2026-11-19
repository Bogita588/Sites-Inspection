'use client';

import { useEffect } from 'react';

import { PHASE_LABEL } from '@/lib/format';
import { markReminderShown, phaseNotice, reminderShown } from '@/lib/phase-notice';
import { portalForProject } from '@/lib/portal';
import { useProject } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toast';

/**
 * A closed project says, on every page, that it is read-only. A project that is On Hold or not yet In Progress only reminds the people
 * who record site work, with a short pop-up (a few seconds, once for each project in a browser session), not a banner that stays on the
 * page. It never blocks anything except on a closed project, where the server refuses changes.
 */
export function PhaseNotice({ projectId }: { projectId: string }) {
  const { session } = useSession();
  const { data: project } = useProject(projectId);
  const toast = useToast();
  const phase = project?.lifecyclePhase;
  const notice = project && phase ? phaseNotice(phase, PHASE_LABEL[phase]) : null;
  // The reminder is for the people who record site work; the contractor and the client are not asked to.
  const reminder = notice?.tone === 'warning' && portalForProject(session, projectId) === 'internal' ? notice.text : null;

  useEffect(() => {
    if (!reminder || !phase || reminderShown(projectId, phase)) return;
    markReminderShown(projectId, phase);
    toast.info(reminder);
  }, [reminder, phase, projectId, toast]);

  if (notice?.tone !== 'closed') return null;
  return (
    <p role="alert" className="mb-4 rounded-md border border-danger px-3 py-2 text-sm font-semibold text-danger">
      {notice.text}
    </p>
  );
}
