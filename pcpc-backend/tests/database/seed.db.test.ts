import { describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { withTransaction } from '../../src/database/transaction.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { permissions, rolePermissions, roles } from '../../src/database/schema/access-control.js';
import { disciplines } from '../../src/database/schema/disciplines.js';
import { ALL_PERMISSIONS } from '../../src/database/seeds/config/permissions.catalog.js';
import { ROLE_DEFINITIONS, ROLE_PERMISSIONS } from '../../src/database/seeds/config/role-permissions.config.js';

async function counts() {
  return {
    disciplines: (await db.select().from(disciplines)).length,
    roles: (await db.select().from(roles)).length,
    permissions: (await db.select().from(permissions)).length,
    mappings: (await db.select().from(rolePermissions)).length,
  };
}

describe('seedReferenceData', () => {
  it('is idempotent and matches the config', async () => {
    await withTransaction((tx) => seedReferenceData(tx));
    const first = await counts();
    await withTransaction((tx) => seedReferenceData(tx));
    expect(await counts()).toEqual(first);

    expect(first.disciplines).toBe(7);
    expect(first.roles).toBe(ROLE_DEFINITIONS.length);
    expect(first.permissions).toBe(ALL_PERMISSIONS.length);
    expect(first.mappings).toBe(Object.values(ROLE_PERMISSIONS).reduce((sum, keys) => sum + keys.length, 0));
  });
});
