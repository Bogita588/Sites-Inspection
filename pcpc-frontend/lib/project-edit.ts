/**
 * lib/project-edit.ts
 *
 * The rules for editing a project's details, free of screens so they can be tested alone. Only the project manager edits a project
 * (the server enforces it); everything here is about sending exactly what changed, and nothing else.
 */

import type { Project, ProjectPhase } from '@/types/api';

export interface ProjectForm {
  name: string;
  locationText: string;
  beneficiary: string;
  description: string;
  phase: ProjectPhase;
  start: string;
  end: string;
  reason: string;
}

export const formFromProject = (project: Project): ProjectForm => ({
  name: project.name,
  locationText: project.locationText ?? '',
  beneficiary: project.beneficiary ?? '',
  description: project.description ?? '',
  phase: project.lifecyclePhase,
  start: project.plannedStartDate ?? '',
  end: project.plannedEndDate ?? '',
  reason: '',
});

/** What is wrong with the form, in plain words, or null when it can be saved. */
export function projectFormProblem(form: ProjectForm): string | null {
  if (form.name.trim().length < 2) return 'The project needs a name.';
  if (form.start && form.end && form.end < form.start) return 'The planned end date is before the start date.';
  return null;
}

export interface ProjectChanges {
  name?: string;
  locationText?: string | null;
  beneficiary?: string | null;
  description?: string | null;
  lifecyclePhase?: ProjectPhase;
  plannedStartDate?: string | null;
  plannedEndDate?: string | null;
}

/** Only what really changed. An optional detail that was emptied is sent as null, which clears it. */
export function buildProjectChanges(project: Project, form: ProjectForm): ProjectChanges {
  const changes: ProjectChanges = {};
  const optional = (value: string): string | null => (value.trim() === '' ? null : value.trim());
  if (form.name.trim() !== project.name) changes.name = form.name.trim();
  if (optional(form.locationText) !== project.locationText) changes.locationText = optional(form.locationText);
  if (optional(form.beneficiary) !== (project.beneficiary ?? null)) changes.beneficiary = optional(form.beneficiary);
  if (optional(form.description) !== project.description) changes.description = optional(form.description);
  if (form.phase !== project.lifecyclePhase) changes.lifecyclePhase = form.phase;
  if ((form.start || null) !== project.plannedStartDate) changes.plannedStartDate = form.start || null;
  if ((form.end || null) !== project.plannedEndDate) changes.plannedEndDate = form.end || null;
  return changes;
}

/** The types of organisation a person may create: a project manager adds clients, contractors and others; PLENG's own are the administrator's. */
export function creatableOrganisationTypes(isAdministrator: boolean): ('client' | 'contractor' | 'other' | 'pleng')[] {
  return isAdministrator ? ['client', 'contractor', 'other', 'pleng'] : ['client', 'contractor', 'other'];
}
