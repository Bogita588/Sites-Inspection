import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { ROLE_SCOPES } from '../../shared/constants/database.js';
import { users } from './users.js';
import {
  createdAt,
  deletedAt,
  updatedAt,
  sqlValueList,
  uuidPk,
  versionColumn,
} from './_helpers.js';

// Roles and permissions are data-driven (Engineering Rule 1). Role keys,
// permission keys and their mappings come from seed config, never from code.

export const roles = pgTable(
  'roles',
  {
    id: uuidPk(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    scope: text('scope').notNull(),
    isSystemDefined: boolean('is_system_defined').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    uniqueIndex('roles_key_unique').on(table.key),
    check('roles_scope_check', sql`${table.scope} IN (${sqlValueList(ROLE_SCOPES)})`),
    // Target of the composite (role_id, role_scope) foreign keys on
    // project_members and user_system_roles. It lets the database reject a
    // role of the wrong scope.
    unique('roles_id_scope_unique').on(table.id, table.scope),
  ],
);

// Lookup/config table: timestamps only, no version or deleted_at.
export const permissions = pgTable(
  'permissions',
  {
    id: uuidPk(),
    key: text('key').notNull(),
    resource: text('resource').notNull(),
    action: text('action').notNull(),
    description: text('description'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('permissions_key_unique').on(table.key),
    check(
      'permissions_key_format_check',
      sql`${table.key} = ${table.resource} || ':' || ${table.action}`,
    ),
  ],
);

// Lookup/config join table: timestamps only.
export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id').notNull(),
    permissionId: uuid('permission_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({
      name: 'role_permissions_pk',
      columns: [table.roleId, table.permissionId],
    }),
    foreignKey({
      name: 'role_permissions_role_fk',
      columns: [table.roleId],
      foreignColumns: [roles.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'role_permissions_permission_fk',
      columns: [table.permissionId],
      foreignColumns: [permissions.id],
    }).onDelete('restrict'),
    index('role_permissions_permission_idx').on(table.permissionId),
  ],
);

// Platform-wide roles (for example ICT admin). System roles grant NO
// engineering, technical or contractual authority.
export const userSystemRoles = pgTable(
  'user_system_roles',
  {
    userId: uuid('user_id').notNull(),
    roleId: uuid('role_id').notNull(),
    // Fixed to 'system'. Used with role_id in a composite FK so a
    // project-scoped role cannot be granted here.
    roleScope: text('role_scope').notNull().default('system'),
    grantedBy: uuid('granted_by'),
    grantedAt: timestamp('granted_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'user_system_roles_pk',
      columns: [table.userId, table.roleId],
    }),
    foreignKey({
      name: 'user_system_roles_user_fk',
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'user_system_roles_role_scope_fk',
      columns: [table.roleId, table.roleScope],
      foreignColumns: [roles.id, roles.scope],
    }).onDelete('restrict'),
    foreignKey({
      name: 'user_system_roles_granted_by_fk',
      columns: [table.grantedBy],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    check('user_system_roles_role_scope_check', sql`${table.roleScope} = 'system'`),
    index('user_system_roles_role_idx').on(table.roleId),
  ],
);
