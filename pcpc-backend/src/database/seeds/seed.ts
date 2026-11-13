import { and, eq, inArray, ne } from 'drizzle-orm';
import type { DbExecutor } from '../transaction.js';
import { disciplines } from '../schema/disciplines.js';
import { permissions, rolePermissions, roles } from '../schema/access-control.js';
import { projectMembers } from '../schema/projects.js';
import { instructions, observations, siteVisits } from '../schema/site-operations.js';
import { LEGACY_CLOSED_VISIT_STATUSES, LEGACY_OPEN_VISIT_STATUSES, RETIRED_PROJECT_ROLE_KEYS } from '../../shared/constants/database.js';
import { ALL_PERMISSIONS } from './config/permissions.catalog.js';
import { ROLE_DEFINITIONS, ROLE_PERMISSIONS } from './config/role-permissions.config.js';

// The disciplines as decided. Inserted only when missing: after that an administrator manages the list, and the seed never overwrites
// their changes.
const DISCIPLINES = [
  { key: 'architecture', name: 'Architecture', shortCode: 'ARCH' },
  { key: 'civil_structural', name: 'Engineer (civil and structural)', shortCode: 'ENG' },
  { key: 'services_engineering', name: 'Services (plumbing and electrical)', shortCode: 'SERV' },
  { key: 'quantity_surveying', name: 'Quantity surveying', shortCode: 'QS' },
];
// Names these four had before an administrator could manage them: only a name still equal to the old one is updated.
const OLD_DISCIPLINE_NAMES: Record<string, string> = { civil_structural: 'Civil / Structural Engineering', services_engineering: 'Services Engineering' };
// No longer offered. They are made inactive (old records point at them), and stay inactive.
const RETIRED_DISCIPLINES = ['project_management', 'main_consultant_engineering', 'ict'];

/**
 * Idempotent: upserts by key, adds missing role-permission mappings and removes
 * mappings that are no longer in config (system-defined roles only).
 * Pass a transaction so a failed seed leaves nothing half-applied.
 */
export async function seedReferenceData(tx: DbExecutor): Promise<void> {
  for (const discipline of DISCIPLINES) {
    await tx.insert(disciplines).values(discipline).onConflictDoNothing({ target: disciplines.key });
    // Give an existing discipline its code and its new name once, without overriding anything an administrator chose.
    const [existing] = await tx.select().from(disciplines).where(eq(disciplines.key, discipline.key)).limit(1);
    if (existing && existing.shortCode === null) await tx.update(disciplines).set({ shortCode: discipline.shortCode }).where(eq(disciplines.id, existing.id));
    const oldName = OLD_DISCIPLINE_NAMES[discipline.key];
    if (existing && oldName && existing.name === oldName) await tx.update(disciplines).set({ name: discipline.name }).where(eq(disciplines.id, existing.id));
  }
  await tx.update(disciplines).set({ isActive: false }).where(inArray(disciplines.key, RETIRED_DISCIPLINES));

  for (const role of ROLE_DEFINITIONS) {
    await tx
      .insert(roles)
      .values({ ...role, isSystemDefined: true })
      .onConflictDoUpdate({
        target: roles.key,
        // scope is never updated: it backs the composite role-scope foreign keys.
        set: { name: role.name, description: role.description, isSystemDefined: true, updatedAt: new Date() },
      });
  }

  for (const permission of ALL_PERMISSIONS) {
    await tx
      .insert(permissions)
      .values(permission)
      .onConflictDoUpdate({ target: permissions.key, set: { description: permission.description, updatedAt: new Date() } });
  }

  const roleRows = await tx.select({ id: roles.id, key: roles.key }).from(roles);
  const permissionRows = await tx.select({ id: permissions.id, key: permissions.key }).from(permissions);
  const roleIdByKey = new Map(roleRows.map((row) => [row.key, row.id]));
  const permissionIdByKey = new Map(permissionRows.map((row) => [row.key, row.id]));

  for (const role of ROLE_DEFINITIONS) {
    const roleId = roleIdByKey.get(role.key);
    if (!roleId) throw new Error(`Seed failed: role ${role.key} missing after upsert`);

    const desired = new Set<string>();
    for (const key of ROLE_PERMISSIONS[role.key]) {
      const permissionId = permissionIdByKey.get(key);
      if (!permissionId) throw new Error(`Seed failed: permission ${key} is not in the catalog`);
      desired.add(permissionId);
    }

    const existing = await tx
      .select({ permissionId: rolePermissions.permissionId })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, roleId));
    const existingIds = new Set(existing.map((row) => row.permissionId));

    const toAdd = [...desired].filter((id) => !existingIds.has(id));
    if (toAdd.length > 0) {
      await tx
        .insert(rolePermissions)
        .values(toAdd.map((permissionId) => ({ roleId, permissionId })))
        .onConflictDoNothing();
    }

    const toRemove = [...existingIds].filter((id) => !desired.has(id));
    if (toRemove.length > 0) {
      await tx
        .delete(rolePermissions)
        .where(and(eq(rolePermissions.roleId, roleId), inArray(rolePermissions.permissionId, toRemove)));
    }
  }

  // A permission that left the catalogue is removed, with every link to it, so the table always matches the configuration.
  const inCatalogue = new Set<string>(ALL_PERMISSIONS.map((permission) => permission.key));
  const stale = permissionRows.filter((row) => !inCatalogue.has(row.key)).map((row) => row.id);
  if (stale.length > 0) {
    await tx.delete(rolePermissions).where(inArray(rolePermissions.permissionId, stale));
    await tx.delete(permissions).where(inArray(permissions.id, stale));
  }

  await retireRoles(tx);
  await convertLegacyVisits(tx);
  await convertLegacyInstructions(tx);
}

/**
 * A role that no longer exists in the configuration loses every permission straight away, so nobody can act through it. The role
 * itself is deleted when no one holds it; if someone still does, it is kept (inert) rather than breaking their membership.
 */
async function retireRoles(tx: DbExecutor): Promise<void> {
  for (const key of RETIRED_PROJECT_ROLE_KEYS) {
    const [role] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.key, key)).limit(1);
    if (!role) continue;
    await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, role.id));
    const [holder] = await tx.select({ id: projectMembers.id }).from(projectMembers).where(eq(projectMembers.roleId, role.id)).limit(1);
    if (!holder) await tx.delete(roles).where(eq(roles.id, role.id));
  }
}

/** Inspections used to be requested and approved. They are now simply open or closed. Safe to repeat: it only touches old values. */
async function convertLegacyVisits(tx: DbExecutor): Promise<void> {
  await tx.update(siteVisits).set({ status: 'open' }).where(inArray(siteVisits.status, [...LEGACY_OPEN_VISIT_STATUSES]));
  await tx.update(siteVisits).set({ status: 'closed' }).where(inArray(siteVisits.status, [...LEGACY_CLOSED_VISIT_STATUSES]));
}

/** "On hold" was renamed "Paused", so it is no longer confused with the instruction TYPE "Suspension / Hold Work". Safe to repeat. */
async function convertLegacyInstructions(tx: DbExecutor): Promise<void> {
  await tx.update(instructions).set({ status: 'paused' }).where(eq(instructions.status, 'on_hold'));
  // There is no audience to choose any more: everything in the Site Instruction Book is read by every party. Safe to repeat.
  await tx.update(instructions).set({ visibility: 'all_parties' }).where(ne(instructions.visibility, 'all_parties'));
  await tx.update(observations).set({ visibility: 'all_parties' }).where(ne(observations.visibility, 'all_parties'));
}
