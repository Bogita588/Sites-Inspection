import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS } from '../../src/database/seeds/config/permissions.catalog.js';
import { ROLE_DEFINITIONS, ROLE_PERMISSIONS } from '../../src/database/seeds/config/role-permissions.config.js';

const catalogKeys = new Set<string>(ALL_PERMISSIONS.map((permission) => permission.key));

describe('role permission config', () => {
  it('maps every role and only uses permissions that exist in the catalog', () => {
    for (const role of ROLE_DEFINITIONS) {
      const mapped = ROLE_PERMISSIONS[role.key];
      expect(mapped.length, role.key).toBeGreaterThan(0);
      for (const key of mapped) expect(catalogKeys.has(key), `${role.key} -> ${key}`).toBe(true);
    }
  });

  it('keeps ICT admin free of engineering authority', () => {
    const allowed = new Set([
      'user:view',
      'user:manage',
      'audit:view',
      'project:view',
      'project:create',
      'project:edit',
      'project:manage_members',
      'organisation:create',
      'settings:view',
      'settings:manage',
    ]);
    for (const key of ROLE_PERMISSIONS.ict_admin) expect(allowed.has(key), key).toBe(true);
  });

  it('keeps contractors and clients away from issue, verify and approve', () => {
    for (const role of ['contractor_representative', 'client_representative'] as const) {
      for (const key of ROLE_PERMISSIONS[role]) {
        expect(/:(issue|verify|approve|assign|manage)/.test(key), `${role} -> ${key}`).toBe(false);
      }
    }
  });

  it('limits the client role to viewing, plus asking for a visit', () => {
    const mayAlsoRequest = new Set(['site_visit:request', 'site_visit:request_emergency']);
    for (const key of ROLE_PERMISSIONS.client_representative) {
      expect(key.endsWith(':view') || mayAlsoRequest.has(key), key).toBe(true);
    }
  });

  it('makes the main consultant a system role that views, approves and closes but never issues or verifies', () => {
    const role = ROLE_DEFINITIONS.find((definition) => definition.key === 'main_consultant');
    expect(role?.scope).toBe('system');
    for (const key of ROLE_PERMISSIONS.main_consultant) {
      expect(/:(issue|verify|create|assign|manage_members|submit|upload|record|acknowledge|respond)/.test(key), key).toBe(false);
    }
    expect(ROLE_PERMISSIONS.main_consultant).toEqual(expect.arrayContaining(['project:close', 'site_visit:approve', 'site_visit:approve_emergency']));
  });

  it('makes the project manager the only final authority on submissions, with consultants only recommending', () => {
    expect(ROLE_PERMISSIONS.project_manager).toContain('progress:verify');
    for (const role of ['consultant', 'clerk_of_works', 'contractor_representative', 'client_representative'] as const) {
      expect(ROLE_PERMISSIONS[role], role).not.toContain('progress:verify');
    }
    expect(ROLE_PERMISSIONS.consultant).toContain('progress:review');
  });

  it('lets the project manager open every visit, and the main consultant too, but nobody else', () => {
    const openers = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('site_visit:approve')).map(([role]) => role).sort();
    expect(openers).toEqual(['main_consultant', 'main_consultant_engineer', 'project_manager']);
  });

  it('lets only the project manager write on any open SIM page, while everyone on the project can read it', () => {
    const managers = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('sim_page:manage')).map(([role]) => role);
    expect(managers).toEqual(['project_manager']);
    for (const role of ['project_manager', 'consultant', 'clerk_of_works', 'contractor_representative', 'client_representative', 'main_consultant'] as const) {
      expect(ROLE_PERMISSIONS[role], role).toContain('sim_page:view');
    }
  });

  it('lets consultants and project managers start projects, and only the PM and main consultant close them', () => {
    expect(ROLE_PERMISSIONS.project_manager).toEqual(expect.arrayContaining(['project:create', 'project:close']));
    expect(ROLE_PERMISSIONS.consultant).toContain('project:create');
    for (const role of ['clerk_of_works', 'contractor_representative', 'client_representative'] as const) {
      expect(ROLE_PERMISSIONS[role], role).not.toContain('project:create');
    }
    for (const role of ['consultant', 'clerk_of_works', 'contractor_representative', 'client_representative'] as const) {
      expect(ROLE_PERMISSIONS[role], role).not.toContain('project:close');
    }
  });

  it('lets only the project manager (and the administrator, for support) edit a project and its parties', () => {
    const editors = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('project:edit')).map(([role]) => role).sort();
    expect(editors).toEqual(['ict_admin', 'project_manager']);
    const managers = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('project:manage_members')).map(([role]) => role).sort();
    expect(managers).toEqual(['ict_admin', 'project_manager']);
  });

  it('lets only the project manager and the administrator create organisations', () => {
    const creators = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('organisation:create')).map(([role]) => role).sort();
    expect(creators).toEqual(['ict_admin', 'project_manager']);
  });

  it('lets only the project manager (and the main consultant) approve an emergency visit, while everyone can request one', () => {
    const approvers = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('site_visit:approve_emergency')).map(([role]) => role).sort();
    expect(approvers).toEqual(['main_consultant', 'main_consultant_engineer', 'project_manager']);
    for (const role of ['project_manager', 'consultant', 'clerk_of_works', 'contractor_representative', 'client_representative'] as const) {
      expect(ROLE_PERMISSIONS[role], role).toContain('site_visit:request_emergency');
    }
  });
});
