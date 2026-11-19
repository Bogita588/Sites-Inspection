import type { ProjectPhase } from '@/types/api';

/** The phases before work starts on site. Recording site work then is allowed, with a reminder. */
export const BEFORE_SITE_WORK: readonly ProjectPhase[] = ['design_stage', 'dr_submitted', 'tendering', 'pending_ter', 're_tendering', 'pending_ter_approval'];

export type PhaseNotice = { tone: 'closed' | 'warning'; text: string } | null;

/**
 * What to tell people who record site work about the project's phase. A closed project is read-only. A project that is On Hold or not
 * yet In Progress can still be worked on: it is a reminder, never a block.
 */
export function phaseNotice(phase: ProjectPhase, label: string): PhaseNotice {
  if (phase === 'closed') return { tone: 'closed', text: 'This project is closed. It can only be read. The ICT administrator or the Project Lead can reopen it.' };
  if (phase === 'on_hold') return { tone: 'warning', text: 'This project is On Hold. You can still record site work, but check that it should go ahead.' };
  if (BEFORE_SITE_WORK.includes(phase)) return { tone: 'warning', text: `This project is in ${label}, not yet In Progress. You can still record site work.` };
  return null;
}

const key = (projectId: string, suggested: ProjectPhase) => `pcpc.phase-nudge.${projectId}.${suggested}`;

/** Whether the person said "Not now" to this suggestion on this project. A different suggestion later is shown again. */
export function nudgeDismissed(projectId: string, suggested: ProjectPhase): boolean {
  try {
    return window.localStorage.getItem(key(projectId, suggested)) === '1';
  } catch {
    return false;
  }
}

export function dismissNudge(projectId: string, suggested: ProjectPhase): void {
  try {
    window.localStorage.setItem(key(projectId, suggested), '1');
  } catch {
    // Not remembered: it is shown again next time, which is harmless.
  }
}

const reminderKey = (projectId: string, phase: ProjectPhase) => `pcpc.phase-reminder.${projectId}.${phase}`;

/** Whether the pop-up reminder was already shown for this project and phase in this browser session. */
export function reminderShown(projectId: string, phase: ProjectPhase): boolean {
  try {
    return window.sessionStorage.getItem(reminderKey(projectId, phase)) === '1';
  } catch {
    return false;
  }
}

export function markReminderShown(projectId: string, phase: ProjectPhase): void {
  try {
    window.sessionStorage.setItem(reminderKey(projectId, phase), '1');
  } catch {
    // Not remembered: the reminder may show once more, which is harmless.
  }
}
