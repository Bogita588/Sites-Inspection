// PROVISIONAL. Not approved PLENG policy. Edit config and re-run `pnpm db:seed` to change.
// The only place permissions are defined. Keys are `resource:action`.

export const PERMISSION_CATALOG = {
  // 'add_site_person' registers a contractor, client or beneficiary representative on the project, on site, without the administrator.
  // 'change_manager' puts someone else in charge of a project. Only the administrator holds it.
  project: ['view', 'create', 'edit', 'manage_members', 'change_manager', 'close', 'update_phase', 'add_site_person'],
  // Inspections are not requested or approved: this site does not handle visit logistics. 'view' is the base right to read them.
  site_visit: ['view'],
  // 'open' starts an inspection's SIM page (anyone but the client); 'close' ends it and records who was present (the PM).
  sim_page: ['open', 'close', 'upload', 'view'],
  // 'amend' changes an instruction that has already been issued; every amendment is audited with its reason.
  // Verification has two steps: 'verify_site' (the clerk of works checks the work on site, with evidence) then 'verify' (the project
  // manager closes it). Nobody else verifies; consultants advise outside the platform.
  instruction: ['view', 'create', 'issue', 'amend', 'withdraw', 'acknowledge', 'respond', 'verify_site', 'verify', 'close_own'],
  // 'create' = log a factual note (everyone but the client); 'edit' = staff may correct any note.
  observation: ['create', 'edit'],
  // A client's suggestion. 'create' = write one (the client, and PLENG on the client's behalf); 'decide' = accept, note or decline (the project manager).
  suggestion: ['view', 'create', 'decide'],
  // 'review' = a consultant or clerk of works recommends; 'verify' = the project manager signs off (the only final authority).
  progress: ['view', 'submit', 'review', 'verify', 'request'],
  // Time: the contractor asks, the project manager decides. Consultants and the clerk of works can read.
  extension: ['view', 'request', 'decide'],
  document: ['view', 'upload', 'manage'],
  // Creating an organisation: the administrator, and a project manager while setting up a project.
  // 'edit' corrects its name, contacts and logo (the administrator and the Project Lead); switching it off stays with user:manage.
  organisation: ['create', 'edit'],
  user: ['view', 'manage'],
  settings: ['view', 'manage'],
  audit: ['view'],
  // The management view across projects: overdue work, contractor response, verification bottlenecks, monthly performance. Read-only.
  oversight: ['view'],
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
