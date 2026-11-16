import { describe, expect, it } from 'vitest';

import { buildProjectChanges, creatableOrganisationTypes, formFromProject, projectFormProblem } from '@/lib/project-edit';
import type { Project } from '@/types/api';

const project: Project = {
  id: 'p',
  reference: 'PRJ-2026-001',
  name: 'Westlands Office Block',
  description: 'Eight storeys of offices',
  locationText: 'Westlands, Nairobi',
  lifecyclePhase: 'implementation',
  status: 'active',
  plannedStartDate: '2026-03-01',
  plannedEndDate: '2027-09-30',
  createdAt: '2026-01-01T00:00:00Z',
  version: 4,
};

describe('the project edit form', () => {
  it('starts from what the project is today, with the optional details as empty text', () => {
    expect(formFromProject(project)).toEqual({ name: 'Westlands Office Block', locationText: 'Westlands, Nairobi', beneficiary: '', description: 'Eight storeys of offices', phase: 'implementation', start: '2026-03-01', end: '2027-09-30', reason: '' });
    expect(formFromProject({ ...project, description: null, locationText: null, plannedStartDate: null, plannedEndDate: null })).toMatchObject({ description: '', locationText: '', start: '', end: '' });
  });

  it('needs a name, and a planned end that is not before the start', () => {
    const form = formFromProject(project);
    expect(projectFormProblem(form)).toBeNull();
    expect(projectFormProblem({ ...form, name: ' x ' })).toMatch(/needs a name/i);
    expect(projectFormProblem({ ...form, start: '2027-10-01', end: '2027-09-30' })).toMatch(/before the start date/i);
    expect(projectFormProblem({ ...form, start: '', end: '2020-01-01' })).toBeNull();
  });
});

describe('what an edit sends', () => {
  it('is nothing when nothing changed, even with stray spaces', () => {
    expect(buildProjectChanges(project, formFromProject(project))).toEqual({});
    expect(buildProjectChanges(project, { ...formFromProject(project), name: '  Westlands Office Block  ', reason: 'only a reason' })).toEqual({});
  });

  it('is only the fields that changed', () => {
    const changes = buildProjectChanges(project, { ...formFromProject(project), name: 'Westlands Tower', phase: 'completion', end: '2027-12-31' });
    expect(changes).toEqual({ name: 'Westlands Tower', lifecyclePhase: 'completion', plannedEndDate: '2027-12-31' });
  });

  it('clears an optional detail that was emptied, by sending null', () => {
    const changes = buildProjectChanges(project, { ...formFromProject(project), locationText: '', description: '   ', start: '' });
    expect(changes).toEqual({ locationText: null, description: null, plannedStartDate: null });
  });

  it('adds a detail that was empty before', () => {
    const bare = { ...project, locationText: null };
    expect(buildProjectChanges(bare, { ...formFromProject(bare), locationText: ' Karen ' })).toEqual({ locationText: 'Karen' });
  });
});

describe('which organisations a person may create', () => {
  it('are clients, contractors and others for a project manager; PLENG\'s own stay with the administrator', () => {
    expect(creatableOrganisationTypes(false)).toEqual(['client', 'contractor', 'other']);
    expect(creatableOrganisationTypes(true)).toEqual(['client', 'contractor', 'other', 'pleng']);
  });
});

describe('the beneficiary', () => {
  it('starts empty, is sent when set, and cleared with null', () => {
    expect(formFromProject(project).beneficiary).toBe('');
    expect(buildProjectChanges(project, { ...formFromProject(project), beneficiary: ' Komothai School ' })).toEqual({ beneficiary: 'Komothai School' });
    const named = { ...project, beneficiary: 'Komothai School' };
    expect(buildProjectChanges(named, formFromProject(named))).toEqual({});
    expect(buildProjectChanges(named, { ...formFromProject(named), beneficiary: '' })).toEqual({ beneficiary: null });
  });
});
