import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Providers } from '@/components/providers';
import { useSession } from '@/lib/session';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fail = (status: number, message: string) => json({ success: false, error: { code: 'UNAUTHORIZED', message, details: [] }, requestId: 'r' }, status);
const SESSION = { user: { userId: 'u1', organisationId: 'o1', email: 'a@b.test', fullName: 'Demo User' }, access: { systemRoles: [], systemPermissions: [], memberships: [] } };

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function Probe() {
  const { session, isLoading, signedOut, login, logout } = useSession();
  const client = useQueryClient();
  const other = useQuery({ queryKey: ['projects'], queryFn: () => Promise.resolve(['p1']), enabled: Boolean(session) });
  return (
    <div>
      <p data-testid="state">{isLoading ? 'loading' : session ? `signed-in:${session.user.fullName}` : 'signed-out'}</p>
      <p data-testid="projects">{other.data?.join(',') ?? 'none'}</p>
      <p data-testid="signedOut">{String(signedOut)}</p>
      <p data-testid="cached">{client.getQueryData(['projects']) ? 'cached' : 'empty'}</p>
      <button onClick={() => void login('a@b.test', 'pw').catch(() => undefined)}>login</button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  );
}

describe('SessionProvider', () => {
  it('finishes loading as signed out when nobody is signed in (me 401, refresh 401)', async () => {
    fetchMock.mockImplementation((url: string) => Promise.resolve(url.endsWith('/auth/refresh') ? fail(401, 'Session is invalid or has expired') : fail(401, 'Authentication is required')));
    render(<Providers><Probe /></Providers>);
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('signed-out'), { timeout: 3000 });
  });

  it('loads a signed-in session, and recovers silently when only the access cookie expired', async () => {
    let meCalls = 0;
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/refresh')) return Promise.resolve(json({ success: true, data: { user: SESSION.user }, meta: {} }));
      meCalls += 1;
      return Promise.resolve(meCalls === 1 ? fail(401, 'Authentication is required') : json({ success: true, data: SESSION, meta: {} }));
    });
    render(<Providers><Probe /></Providers>);
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('signed-in:Demo User'), { timeout: 3000 });
  });

  it('signs in, and sign-out wipes cached data so the next person never sees it', async () => {
    let signedIn = false;
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/login')) { signedIn = true; return Promise.resolve(json({ success: true, data: { user: SESSION.user }, meta: {} })); }
      if (url.endsWith('/auth/logout')) { signedIn = false; return Promise.resolve(json({ success: true, data: { loggedOut: true }, meta: {} })); }
      if (url.endsWith('/auth/refresh')) return Promise.resolve(fail(401, 'Session is invalid or has expired'));
      return Promise.resolve(signedIn ? json({ success: true, data: SESSION, meta: {} }) : fail(401, 'Authentication is required'));
    });
    const user = userEvent.setup();
    render(<Providers><Probe /></Providers>);
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('signed-out'), { timeout: 3000 });

    await user.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('signed-in:Demo User'));
    await waitFor(() => expect(screen.getByTestId('projects')).toHaveTextContent('p1'));

    await act(async () => { await user.click(screen.getByText('logout')); });
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('signed-out'));
    expect(screen.getByTestId('cached')).toHaveTextContent('empty');
    // The app knows this was on purpose, so it can send the person to a clean sign-in page.
    expect(screen.getByTestId('signedOut')).toHaveTextContent('true');
    await user.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByTestId('signedOut')).toHaveTextContent('false'));
  });
});

describe('SessionProvider: sign-in that does not stick', () => {
  it('reports a session problem, not a wrong password, when the login works but no session follows', async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/login')) return Promise.resolve(json({ success: true, data: { user: SESSION.user }, meta: {} }));
      if (url.endsWith('/auth/refresh')) return Promise.resolve(fail(401, 'Session is invalid or has expired'));
      return Promise.resolve(fail(401, 'Authentication is required'));
    });
    let caught: unknown;
    function Trigger() {
      const { login, isLoading } = useSession();
      return <button disabled={isLoading} onClick={() => void login('a@b.test', 'pw').catch((e: unknown) => { caught = e; })}>go</button>;
    }
    const user = userEvent.setup();
    render(<Providers><Trigger /></Providers>);
    await waitFor(() => expect(screen.getByText('go')).toBeEnabled());
    await user.click(screen.getByText('go'));
    await waitFor(() => expect(caught).toBeDefined());
    expect((caught as { code: string }).code).toBe('SESSION_NOT_STARTED');
  });
});
