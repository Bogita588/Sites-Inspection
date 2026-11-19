import { describe, expect, it } from 'vitest';

import { buildProjectChanges, creatableOrganisationTypes, formFromProject, normaliseReference, parseBudget, projectFormProblem, referenceProblem } from '@/lib/project-edit';
import type { Project } from '@/types/api';

const project: Project = {
  id: 'p',
  reference: 'PRJ-2026-001',
  name: 'Westlands Office Block',
  description: 'Eight storeys of offices',
  locationText: 'Westlands, Nairobi',
  lifecyclePhase: 'in_progress',
  status: 'active',
  plannedStartDate: '2026-03-01',
  plannedEndDate: '2027-09-30',
  createdAt: '2026-01-01T00:00:00Z',
  version: 4,
};

describe('the project edit form', () => {
  it('starts from what the project is today, with the optional details as empty text', () => {
    expect(formFromProject(project)).toEqual({ name: 'Westlands Office Block', county: '', clientPhase: '', budget: '', locationText: 'Westlands, Nairobi', beneficiary: '', description: 'Eight storeys of offices', start: '2026-03-01', end: '2027-09-30', reason: '' });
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
    const changes = buildProjectChanges(project, { ...formFromProject(project), name: 'Westlands Tower', end: '2027-12-31' });
    expect(changes).toEqual({ name: 'Westlands Tower', plannedEndDate: '2027-12-31' });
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

describe('county, client phase and budget', () => {
  it('start from what the project has, and the budget is shown without trailing zeros', () => {
    const full = { ...project, county: 'Kisumu', clientPhase: '10', budget: '1500000.50' };
    expect(formFromProject(full)).toMatchObject({ county: 'Kisumu', clientPhase: '10', budget: '1500000.5' });
    expect(buildProjectChanges(full, formFromProject(full))).toEqual({});
  });

  it('are sent when they change, and cleared with null', () => {
    const full = { ...project, county: 'Kisumu', clientPhase: '10', budget: '1500000.00' };
    expect(buildProjectChanges(full, { ...formFromProject(full), county: 'Nairobi', clientPhase: 'Western', budget: '2,000,000' })).toEqual({ county: 'Nairobi', clientPhase: 'Western', budget: 2000000 });
    expect(buildProjectChanges(full, { ...formFromProject(full), county: '', clientPhase: ' ', budget: '' })).toEqual({ county: null, clientPhase: null, budget: null });
  });

  it('refuse a budget that is not an amount', () => {
    const form = formFromProject(project);
    for (const bad of ['-5', 'abc', '10.123', '1e6']) expect(projectFormProblem({ ...form, budget: bad }), bad).toMatch(/budget/i);
    expect(parseBudget('1,500,000.5')).toBe(1500000.5);
    expect(parseBudget('')).toBeNull();
  });
});

describe('the Project ID', () => {
  it('is tidied and put in capitals, the way the server stores it', () => {
    expect(normaliseReference('  mf-02-24 ')).toBe('MF-02-24');
    expect(normaliseReference('sf   1')).toBe('SF 1');
  });

  it('accepts the company formats and refuses odd characters or the wrong length', () => {
    for (const good of ['MF-01-24', 'SF-1', 'plg/2026/014', 'A1']) expect(referenceProblem(good), good).toBeNull();
    for (const bad of ['', 'X', 'MF<02>', ';DROP', 'A'.repeat(41)]) expect(referenceProblem(bad), bad).not.toBeNull();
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
