import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AppLayout from '@/app/(app)/layout';

const replace = vi.fn();
let pathname = '/projects/abc';
let sessionState: { session: object | null; isLoading: boolean; signedOut: boolean } = { session: null, isLoading: false, signedOut: false };

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }), usePathname: () => pathname }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ ...sessionState, login: vi.fn(), logout: vi.fn() }) }));
vi.mock('@/components/shell/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div> }));

beforeEach(() => {
  replace.mockReset();
  pathname = '/projects/abc';
  sessionState = { session: null, isLoading: false, signedOut: false };
});

describe('the signed-in area guard', () => {
  it('sends someone whose session ran out to sign in, and back to the same page afterwards', () => {
    render(<AppLayout>content</AppLayout>);
    expect(replace).toHaveBeenCalledWith('/login?next=%2Fprojects%2Fabc');
  });

  it('sends someone who pressed Sign out to a clean sign-in page', () => {
    sessionState = { session: null, isLoading: false, signedOut: true };
    render(<AppLayout>content</AppLayout>);
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('waits for the first session check before redirecting anyone', () => {
    sessionState = { session: null, isLoading: true, signedOut: false };
    render(<AppLayout>content</AppLayout>);
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the page to a signed-in user', () => {
    sessionState = { session: { user: {} }, isLoading: false, signedOut: false };
    render(<AppLayout>content</AppLayout>);
    expect(screen.getByTestId('shell')).toHaveTextContent('content');
    expect(replace).not.toHaveBeenCalled();
  });
});
