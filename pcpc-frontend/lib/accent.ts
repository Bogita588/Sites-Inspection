/** The colour cue of a card: a coloured top edge and a tinted header. Colour is only a cue; every card also says what it is in words. */
export type Accent = 'warning' | 'info' | 'success' | 'primary' | 'neutral' | 'danger';

export const ACCENT: Record<Accent, { top: string; head: string }> = {
  warning: { top: 'border-t-warning', head: 'bg-warning-soft' },
  info: { top: 'border-t-info', head: 'bg-info-soft' },
  success: { top: 'border-t-success', head: 'bg-success-soft' },
  danger: { top: 'border-t-danger', head: 'bg-danger-soft' },
  primary: { top: 'border-t-primary', head: 'bg-secondary' },
  neutral: { top: 'border-t-border', head: 'bg-sunken' },
};
