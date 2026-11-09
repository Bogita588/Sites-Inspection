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
      'project:manage_members',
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

  it('limits the client role to view access', () => {
    for (const key of ROLE_PERMISSIONS.client_representative) expect(key.endsWith(':view'), key).toBe(true);
  });
});
