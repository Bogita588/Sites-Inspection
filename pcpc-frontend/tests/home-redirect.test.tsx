import { beforeEach, describe, expect, it, vi } from 'vitest';

import Home from '@/app/page';

const redirect = vi.fn((path: string): never => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
let cookieNames: string[] = [];

vi.mock('next/navigation', () => ({ redirect: (path: string) => redirect(path) }));
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve({ has: (name: string) => cookieNames.includes(name) }) }));

beforeEach(() => {
  redirect.mockClear();
  cookieNames = [];
});

describe('the root page (server-side redirect)', () => {
  it('sends a visitor with no session cookie to sign in, without any loading screen', async () => {
    await expect(Home()).rejects.toThrow('NEXT_REDIRECT:/login');
    expect(redirect).toHaveBeenCalledWith('/login');
  });

  it('sends a visitor with a session cookie to their projects', async () => {
    cookieNames = ['pcpc_at'];
    await expect(Home()).rejects.toThrow('NEXT_REDIRECT:/projects');
  });

  it('ignores the long-lived refresh cookie: the sign-in page restores that session itself', async () => {
    cookieNames = ['pcpc_rt'];
    await expect(Home()).rejects.toThrow('NEXT_REDIRECT:/login');
  });
});
