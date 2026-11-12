import { describe, expect, it } from 'vitest';
import { addDays, plannedPercent, samePercent } from '../../src/features/progress/progress.calc.js';
import { ROLE_PERMISSIONS } from '../../src/database/seeds/config/role-permissions.config.js';
import { PROGRESS_WORKFLOW } from '../../src/features/progress/progress.workflow.js';
import { requiredPermission } from '../../src/shared/workflow/state-machine.js';

describe('planned progress', () => {
  it('is how far through the original programme today is', () => {
    expect(plannedPercent('2026-01-01', '2026-01-11', '2026-01-06')).toBe(50);
    expect(plannedPercent('2026-01-01', '2026-01-11', '2026-01-01')).toBe(0);
    expect(plannedPercent('2026-01-01', '2026-01-11', '2026-01-11')).toBe(100);
  });

  it('stays between 0 and 100 before the start and after the end', () => {
    expect(plannedPercent('2026-06-01', '2026-12-01', '2026-01-01')).toBe(0);
    expect(plannedPercent('2026-06-01', '2026-12-01', '2027-06-01')).toBe(100);
  });

  it('rounds to one decimal', () => {
    expect(plannedPercent('2026-01-01', '2026-01-04', '2026-01-02')).toBe(33.3);
  });

  it('is unknown without both dates, or when the end is not after the start', () => {
    expect(plannedPercent(null, '2026-12-01', '2026-06-01')).toBeNull();
    expect(plannedPercent('2026-01-01', null, '2026-06-01')).toBeNull();
    expect(plannedPercent('2026-05-01', '2026-05-01', '2026-05-01')).toBeNull();
    expect(plannedPercent('2026-05-02', '2026-05-01', '2026-05-01')).toBeNull();
  });
});

describe('moving a date by days', () => {
  it('counts calendar days, across months and years, and leap days', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-25', 10)).toBe('2027-01-04');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-06-15', 0)).toBe('2026-06-15');
  });
});

describe('comparing percentages', () => {
  it('treats figures that agree to the stored two decimals as the same', () => {
    expect(samePercent(45, 45.0)).toBe(true);
    expect(samePercent(45.004, 45)).toBe(true);
    expect(samePercent(45.01, 45)).toBe(false);
    expect(samePercent(40, 45)).toBe(false);
  });
});

describe('who may do what with reports and time (the configuration)', () => {
  const holders = (permission: string) => Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => (keys as readonly string[]).includes(permission)).map(([role]) => role).sort();

  it('lets the clerk of works and the contractor write reports, and nobody else', () => {
    expect(holders('progress:submit')).toEqual(['clerk_of_works', 'contractor_representative']);
  });

  it('lets only the project manager sign a report off or return it', () => {
    expect(holders('progress:verify')).toEqual(['project_manager']);
  });

  it('lets consultants and the clerk of works recommend, and the project manager too', () => {
    expect(holders('progress:review')).toEqual(expect.arrayContaining(['consultant', 'clerk_of_works', 'project_manager', 'main_consultant_engineer']));
    expect(holders('progress:review')).not.toContain('contractor_representative');
    expect(holders('progress:review')).not.toContain('client_representative');
  });

  it('lets only the contractor ask for time and only the project manager decide', () => {
    expect(holders('extension:request')).toEqual(['contractor_representative']);
    expect(holders('extension:decide')).toEqual(['project_manager']);
  });

  it('keeps the client out of extension requests, though the client may read progress', () => {
    expect(holders('extension:view')).not.toContain('client_representative');
    expect(ROLE_PERMISSIONS.client_representative).toContain('progress:view');
  });

  it('has a report workflow in which only the project manager moves a sent report on, and a signed-off report goes nowhere', () => {
    expect(requiredPermission(PROGRESS_WORKFLOW, 'draft', 'submitted')).toBe('progress:submit');
    expect(requiredPermission(PROGRESS_WORKFLOW, 'returned', 'submitted')).toBe('progress:submit');
    expect(requiredPermission(PROGRESS_WORKFLOW, 'submitted', 'signed_off')).toBe('progress:verify');
    expect(requiredPermission(PROGRESS_WORKFLOW, 'submitted', 'returned')).toBe('progress:verify');
    expect(requiredPermission(PROGRESS_WORKFLOW, 'draft', 'signed_off')).toBeNull();
    expect(requiredPermission(PROGRESS_WORKFLOW, 'returned', 'signed_off')).toBeNull();
    for (const to of ['draft', 'submitted', 'returned', 'signed_off'] as const) expect(requiredPermission(PROGRESS_WORKFLOW, 'signed_off', to)).toBeNull();
  });
});
