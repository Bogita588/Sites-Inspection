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
      // Only the administrator can put someone else in charge of a project (the manager is on leave, or has left).
      'project:change_manager',
      // The ICT administrator may also move a project to another phase (and reopen a closed one).
      'project:update_phase',
      'organisation:create',
      'organisation:edit',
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

  it('lets the client read what is shared, open an inspection and write suggestions, and write nothing else in the book', () => {
    const writes = ROLE_PERMISSIONS.client_representative.filter((key) => !key.endsWith(':view'));
    expect(writes.sort()).toEqual(['sim_page:open', 'suggestion:create']);
  });

  it('gives only the administrator the right to change a project manager', () => {
    const holders = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => (keys as readonly string[]).includes('project:change_manager')).map(([role]) => role);
    expect(holders).toEqual(['ict_admin']);
  });

  it('makes the main consultant one system-wide role that sees every project and closes projects, and writes like a consultant but never verifies or decides', () => {
    const role = ROLE_DEFINITIONS.find((definition) => definition.key === 'main_consultant');
    expect(role?.scope).toBe('system');
    for (const key of ROLE_PERMISSIONS.main_consultant) {
      expect(/:(verify|verify_site|assign|submit|acknowledge|respond|decide|request)/.test(key), key).toBe(false);
    }
    // The Project Lead acts for the project manager on the team, so it may manage members.
    expect(ROLE_PERMISSIONS.main_consultant).toContain('project:manage_members');
    expect(ROLE_PERMISSIONS.main_consultant).toEqual(expect.arrayContaining(['project:close', 'sim_page:open', 'sim_page:view']));
  });

  it('has no per-project main consultant any more', () => {
    expect(ROLE_DEFINITIONS.map((definition) => definition.key as string)).not.toContain('main_consultant_engineer');
    expect(Object.keys(ROLE_PERMISSIONS)).not.toContain('main_consultant_engineer');
  });

  it('makes the project manager the only final authority on submissions, with consultants only recommending', () => {
    expect(ROLE_PERMISSIONS.project_manager).toContain('progress:verify');
    for (const role of ['consultant', 'clerk_of_works', 'contractor_representative', 'client_representative'] as const) {
      expect(ROLE_PERMISSIONS[role], role).not.toContain('progress:verify');
    }
    expect(ROLE_PERMISSIONS.consultant).toContain('progress:review');
  });

  it('lets every role on a project open an inspection, but only the consultants, the project manager (a consultant too) and the clerk of works write observations and instructions', () => {
    const holders = (permission: string) => Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => (keys as readonly string[]).includes(permission)).map(([role]) => role).sort();
    const everyone = ['beneficiary_representative', 'clerk_of_works', 'client_representative', 'consultant', 'contractor_representative', 'main_consultant', 'project_manager'];
    expect(holders('sim_page:open')).toEqual(everyone);
    const writers = ['clerk_of_works', 'consultant', 'main_consultant', 'project_manager'];
    for (const permission of ['observation:create', 'observation:edit', 'instruction:create', 'instruction:issue', 'instruction:amend']) expect(holders(permission), permission).toEqual(writers);
  });

  it('leaves everyone else only viewing what the consultants, the project manager and the clerk of works write', () => {
    for (const role of ['contractor_representative', 'client_representative', 'beneficiary_representative'] as const) {
      for (const key of ['observation:create', 'observation:edit', 'instruction:create', 'instruction:issue', 'instruction:amend']) expect(ROLE_PERMISSIONS[role], `${role} ${key}`).not.toContain(key);
    }
  });

  it('keeps the project manager verifying and closing the work that was instructed', () => {
    expect(ROLE_PERMISSIONS.project_manager).toEqual(expect.arrayContaining(['instruction:view', 'instruction:verify', 'sim_page:close', 'sim_page:upload']));
  });

  it('lets the clerk of works verify on site as well as write instructions', () => {
    expect(ROLE_PERMISSIONS.clerk_of_works).toEqual(expect.arrayContaining(['instruction:create', 'instruction:issue', 'instruction:verify_site']));
    expect(ROLE_PERMISSIONS.clerk_of_works).not.toContain('instruction:verify');
    expect(ROLE_PERMISSIONS.consultant).toContain('instruction:close_own');
    for (const role of ['main_consultant', 'clerk_of_works', 'contractor_representative'] as const) expect(ROLE_PERMISSIONS[role], role).not.toContain('instruction:close_own');
  });

  it('lets the project manager, the consultants and the Project Lead close an inspection, but not the clerk of works, while everyone on the project can read it', () => {
    const closers = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('sim_page:close')).map(([role]) => role);
    expect(closers.sort()).toEqual(['consultant', 'main_consultant', 'project_manager']);
    expect(ROLE_PERMISSIONS.clerk_of_works).not.toContain('sim_page:close');
    for (const role of ['project_manager', 'consultant', 'clerk_of_works', 'contractor_representative', 'client_representative', 'main_consultant'] as const) {
      expect(ROLE_PERMISSIONS[role], role).toContain('sim_page:view');
    }
  });

  it('lets only the ICT administrator and the Project Lead create projects, the project manager edit the details of their own, and the PM and Project Lead close them', () => {
    expect(ROLE_PERMISSIONS.project_manager).toContain('project:close');
    for (const role of ['ict_admin', 'main_consultant'] as const) expect(ROLE_PERMISSIONS[role], role).toEqual(expect.arrayContaining(['project:create', 'project:edit']));
    expect(ROLE_PERMISSIONS.project_manager).toContain('project:edit');
    for (const role of ['consultant', 'clerk_of_works', 'contractor_representative', 'client_representative'] as const) {
      expect(ROLE_PERMISSIONS[role], role).not.toContain('project:edit');
    }
    for (const role of ['project_manager', 'consultant', 'clerk_of_works', 'contractor_representative', 'client_representative'] as const) {
      expect(ROLE_PERMISSIONS[role], role).not.toContain('project:create');
    }
    for (const role of ['consultant', 'clerk_of_works', 'contractor_representative', 'client_representative'] as const) {
      expect(ROLE_PERMISSIONS[role], role).not.toContain('project:close');
    }
  });

  it('lets the ICT administrator, the Project Lead and the project manager edit project details, and the project manager, the Project Lead and the administrator edit its parties', () => {
    const editors = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('project:edit')).map(([role]) => role).sort();
    expect(editors).toEqual(['ict_admin', 'main_consultant', 'project_manager']);
    const managers = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('project:manage_members')).map(([role]) => role).sort();
    expect(managers).toEqual(['ict_admin', 'main_consultant', 'project_manager']);
  });

  it('lets only the project manager, the Project Lead and the administrator create organisations', () => {
    const creators = Object.entries(ROLE_PERMISSIONS).filter(([, keys]) => keys.includes('organisation:create')).map(([role]) => role).sort();
    expect(creators).toEqual(['ict_admin', 'main_consultant', 'project_manager']);
  });

  it('has no request or approval of visits at all: inspections are opened and closed, and the only visit permission left is to read them', () => {
    const visitKeys = new Set(Object.values(ROLE_PERMISSIONS).flat().filter((key) => key.startsWith('site_visit:')));
    expect([...visitKeys]).toEqual(['site_visit:view']);
  });

  it('lets the Project Lead write in the Site Instruction Book of every project, but not verify work or decide suggestions', () => {
    expect(ROLE_PERMISSIONS.main_consultant).toEqual(expect.arrayContaining(['observation:create', 'instruction:create', 'instruction:issue', 'sim_page:close', 'sim_page:upload', 'suggestion:create']));
    for (const withheld of ['instruction:verify', 'instruction:verify_site', 'suggestion:decide', 'progress:review']) expect(ROLE_PERMISSIONS.main_consultant, withheld).not.toContain(withheld);
  });
});
