import type { Page } from '@playwright/test';

const PERMISSIONS = ['project:view', 'sim_page:view', 'site_visit:view', 'instruction:view', 'observation:view', 'progress:view', 'document:view', 'sim_page:create'];

const session = {
  user: { userId: 'u1', organisationId: 'o1', email: 'wanjiru@pleng.test', fullName: 'Wanjiru Kamau' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', permissions: PERMISSIONS }] },
};

const project = {
  id: 'p1',
  reference: 'MF-55-25',
  name: 'Construction of Classrooms at Gichami Primary School, Nyandarua County',
  slug: 'gichami-primary-school',
  description: null,
  locationText: 'Gichami, Nyandarua County, a deliberately long place name to test wrapping',
  lifecyclePhase: 'in_progress',
  status: 'active',
  plannedStartDate: '2026-01-05',
  plannedEndDate: '2026-12-20',
  createdAt: '2026-01-01T00:00:00Z',
  version: 1,
};

const overview = {
  projects: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', openInspections: 2, awaitingYou: 3 }],
  inspections: [
    { id: 'v1', projectId: 'p1', projectName: project.name, projectReference: project.reference, reference: 'SV-0007', visitType: 'routine', status: 'open', purpose: 'Routine inspection of the structural works and the roof trusses at the main block', locationText: 'Block A, Gichami Primary School', scheduledAt: new Date().toISOString(), createdAt: '2026-11-01T00:00:00Z' },
    { id: 'v2', projectId: 'p1', projectName: project.name, projectReference: project.reference, reference: 'SV-0008', visitType: 'routine', status: 'open', purpose: 'Follow up on the honeycombing found at column C4', locationText: null, scheduledAt: null, createdAt: '2026-11-02T00:00:00Z' },
  ],
};

/** Answers the pages' requests with fixed data, so a screen can be checked without the server. Anything not listed gets an empty answer. */
export async function fakeServer(page: Page, options: { signedIn?: boolean } = {}) {
  const signedIn = options.signedIn ?? true;
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(status >= 400 ? body : { data: body, meta: {} }) });
    if (path === '/auth/me') return signedIn ? json(session) : json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in' } }, 401);
    if (path === '/projects') return json([project]);
    if (path === '/me/overview') return json(overview);
    if (path === '/me/notifications') return json({ unreadCount: 0, items: [] });
    if (path === '/projects/p1' || path === '/projects/gichami-primary-school') return json(project);
    return json([]);
  });
}
