import type { OrganisationRole, ProjectPhase, ProjectStatus } from '@/types/api';

export type Tone = 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'danger';

const dateFormat = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });

/** `2026-11-09` or a full ISO timestamp -> `9 Nov 2026`. Empty for missing values. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

export const PHASE_LABEL: Record<ProjectPhase, string> = {
  scoping: 'Scoping',
  design: 'Design',
  tendering: 'Tendering',
  implementation: 'Implementation',
  completion: 'Completion',
};

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: 'Active',
  on_hold: 'On hold',
  completed: 'Completed',
  archived: 'Archived',
};

export const STATUS_TONE: Record<ProjectStatus, Tone> = {
  active: 'success',
  on_hold: 'warning',
  completed: 'info',
  archived: 'neutral',
};

export const ROLE_LABEL: Record<string, string> = {
  project_manager: 'Project Manager',
  consultant: 'Consultant',
  main_consultant_engineer: 'Main Consultant Engineer',
  clerk_of_works: 'Clerk of Works',
  contractor_representative: 'Contractor',
  client_representative: 'Client',
  ict_admin: 'Administrator',
};

export const ORG_ROLE_LABEL: Record<OrganisationRole, string> = {
  consultant: 'Consultant',
  contractor: 'Contractor',
  client: 'Client',
};

/** `site_visit` -> `Site visit`. Fallback for keys without a hand-written label. */
export function humanise(key: string): string {
  const text = key.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function roleLabel(key: string): string {
  return ROLE_LABEL[key] ?? humanise(key);
}

export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase() || '?';
}
