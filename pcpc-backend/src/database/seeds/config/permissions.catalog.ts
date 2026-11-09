// PROVISIONAL. Not approved PLENG policy. Edit config and re-run `pnpm db:seed` to change.
// The only place permissions are defined. Keys are `resource:action`.

export const PERMISSION_CATALOG = {
  project: ['view', 'create', 'edit', 'manage_members'],
  site_visit: ['request', 'approve', 'view', 'record'],
  sim_page: ['upload', 'view'],
  instruction: ['view', 'create', 'issue', 'acknowledge', 'respond', 'verify'],
  defect: ['view', 'create', 'assign', 'respond', 'verify'],
  progress: ['view', 'submit', 'review'],
  document: ['view', 'upload', 'manage'],
  meeting: ['view', 'create', 'record'],
  user: ['view', 'manage'],
  audit: ['view'],
} as const;

type Catalog = typeof PERMISSION_CATALOG;

export type PermissionKey = {
  [R in keyof Catalog & string]: `${R}:${Catalog[R][number]}`;
}[keyof Catalog & string];

export interface PermissionSeed {
  key: PermissionKey;
  resource: string;
  action: string;
  description: string;
}

export const ALL_PERMISSIONS: readonly PermissionSeed[] = (
  Object.entries(PERMISSION_CATALOG) as [string, readonly string[]][]
).flatMap(([resource, actions]) =>
  actions.map((action) => ({
    key: `${resource}:${action}` as PermissionKey,
    resource,
    action,
    description: `${action.replaceAll('_', ' ')} ${resource.replaceAll('_', ' ')}`,
  })),
);
