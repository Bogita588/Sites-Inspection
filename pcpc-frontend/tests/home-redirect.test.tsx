import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Home from '@/app/page';
import { Providers } from '@/components/providers';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const SESSION = { user: { userId: 'u1', organisationId: 'o1', email: 'a@b.test', fullName: 'Demo' }, access: { systemRoles: [], systemPermissions: [], memberships: [] } };

const fetchMock = vi.fn();
beforeEach(() => {
  replace.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('the root page', () => {
  it('sends a signed-out visitor to the sign-in page instead of loading forever', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ success: false, error: { code: 'UNAUTHORIZED', message: 'x', details: [] } }, 401)));
    render(<Providers><Home /></Providers>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'), { timeout: 3000 });
  });

  it('sends a signed-in user to their projects', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ success: true, data: SESSION, meta: {} })));
    render(<Providers><Home /></Providers>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/projects'), { timeout: 3000 });
  });
});
