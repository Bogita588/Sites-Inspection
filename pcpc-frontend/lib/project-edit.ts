/**
 * lib/project-edit.ts
 *
 * The rules for creating and editing a project's details, free of screens so they can be tested alone. Only the ICT administrator and the
 * Project Lead create a project, and they and the project's manager edit it (the server enforces it); everything here is about sending exactly what changed, and nothing else.
 */

import type { Project } from '@/types/api';

/** A Project ID as the server stores it: spaces tidied and in capitals, so `mf-02-24` and `MF-02-24` are the same ID. */
export const normaliseReference = (value: string): string => value.trim().replace(/\s+/g, ' ').toUpperCase();

/** What is wrong with a typed Project ID, in plain words, or null. Formats differ between clients, so only the length and characters are checked. */
export function referenceProblem(value: string): string | null {
  const reference = normaliseReference(value);
  if (reference.length < 2) return 'The Project ID needs at least 2 characters.';
  if (reference.length > 40) return 'The Project ID can be at most 40 characters.';
  if (!/^[A-Z0-9][A-Z0-9 ._/-]*$/.test(reference)) return 'Use letters, numbers, dashes, dots, slashes and spaces only.';
  return null;
}

/** The typed budget as a number, null when empty, or undefined when it is not a valid amount (negative, not a number, or more than 2 decimals). */
export function parseBudget(value: string): number | null | undefined {
  const text = value.replace(/,/g, '').trim();
  if (text === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return undefined;
  return Number(text);
}

export interface ProjectForm {
  name: string;
  county: string;
  clientPhase: string;
  budget: string;
  locationText: string;
  beneficiary: string;
  description: string;
  start: string;
  end: string;
  reason: string;
}

export const formFromProject = (project: Project): ProjectForm => ({
  name: project.name,
  county: project.county ?? '',
  clientPhase: project.clientPhase ?? '',
  budget: project.budget ? String(Number(project.budget)) : '',
  locationText: project.locationText ?? '',
  beneficiary: project.beneficiary ?? '',
  description: project.description ?? '',
  start: project.plannedStartDate ?? '',
  end: project.plannedEndDate ?? '',
  reason: '',
});

/** What is wrong with the form, in plain words, or null when it can be saved. */
export function projectFormProblem(form: ProjectForm): string | null {
  if (form.name.trim().length < 2) return 'The project needs a name.';
  if (form.start && form.end && form.end < form.start) return 'The planned end date is before the start date.';
  if (parseBudget(form.budget) === undefined) return 'The budget must be an amount in KES with at most 2 decimals.';
  return null;
}

export interface ProjectChanges {
  name?: string;
  county?: string | null;
  clientPhase?: string | null;
  budget?: number | null;
  locationText?: string | null;
  beneficiary?: string | null;
  description?: string | null;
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
  if ((form.county || null) !== (project.county ?? null)) changes.county = form.county || null;
  if (optional(form.clientPhase) !== (project.clientPhase ?? null)) changes.clientPhase = optional(form.clientPhase);
  const budget = parseBudget(form.budget);
  const currentBudget = project.budget ? Number(project.budget) : null;
  if (budget !== undefined && budget !== currentBudget) changes.budget = budget;
  if ((form.start || null) !== project.plannedStartDate) changes.plannedStartDate = form.start || null;
  if ((form.end || null) !== project.plannedEndDate) changes.plannedEndDate = form.end || null;
  return changes;
}

/** The types of organisation a person may create: a project manager or Project Lead adds clients, contractors and others; PLENG's own are the administrator's. */
export function creatableOrganisationTypes(isAdministrator: boolean): ('client' | 'contractor' | 'other' | 'pleng')[] {
  return isAdministrator ? ['client', 'contractor', 'other', 'pleng'] : ['client', 'contractor', 'other'];
}
