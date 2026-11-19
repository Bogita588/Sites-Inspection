import type { ProjectPhase } from '@/types/api';

/**
 * A colour for each phase, used as a cue beside the phase's name (never instead of it): the dot in the project header and the stripe on
 * a project card. Early phases are blue, tendering is violet, work in progress is green, completed is teal, paused is amber, closed is grey.
 */
export const PHASE_DOT: Record<ProjectPhase, string> = {
  design_stage: 'bg-sky-400',
  dr_submitted: 'bg-sky-400',
  tendering: 'bg-indigo-400',
  pending_ter: 'bg-indigo-400',
  re_tendering: 'bg-indigo-400',
  pending_ter_approval: 'bg-indigo-400',
  in_progress: 'bg-emerald-500',
  completed: 'bg-teal-400',
  closed: 'bg-slate-400',
  on_hold: 'bg-amber-500',
};

export const PHASE_STRIPE: Record<ProjectPhase, string> = {
  design_stage: 'border-l-sky-400',
  dr_submitted: 'border-l-sky-400',
  tendering: 'border-l-indigo-400',
  pending_ter: 'border-l-indigo-400',
  re_tendering: 'border-l-indigo-400',
  pending_ter_approval: 'border-l-indigo-400',
  in_progress: 'border-l-emerald-500',
  completed: 'border-l-teal-400',
  closed: 'border-l-slate-400',
  on_hold: 'border-l-amber-500',
};
