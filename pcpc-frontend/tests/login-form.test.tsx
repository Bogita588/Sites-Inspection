import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LoginForm from '@/app/login/LoginForm';
import { passwordProblem } from '@/components/SetPasswordForm';
import { ApiError } from '@/lib/api';

const replace = vi.fn();
let nextParam: string | null = null;
const login = vi.fn();
let passwordChangedParam: string | null = null;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => ({ get: (key: string) => (key === 'next' ? nextParam : key === 'passwordChanged' ? passwordChangedParam : null) }),
}));
vi.mock('@/lib/session', () => ({
  useSession: () => ({ session: null, isLoading: false, login, logout: vi.fn() }),
}));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: { alt: string; src: string }) => <img alt={props.alt} src={props.src} />,
}));

async function fillAndSubmit() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), 'pm@demo.test');
  await user.type(screen.getByLabelText('Password'), 'a-long-password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

beforeEach(() => {
  replace.mockReset();
  login.mockReset();
  nextParam = null;
});

describe('LoginForm', () => {
  it('keeps the button off until both fields are filled', async () => {
    render(<LoginForm />);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
    await userEvent.setup().type(screen.getByLabelText('Email'), 'a@b.test');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
  });

  it('signs in and goes to the projects list', async () => {
    login.mockResolvedValueOnce({});
    render(<LoginForm />);
    await fillAndSubmit();
    expect(login).toHaveBeenCalledWith('pm@demo.test', 'a-long-password');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/projects'));
  });

  it('returns people to the page they were on, but never off-site', async () => {
    login.mockResolvedValue({});
    nextParam = '/projects/abc/team';
    const first = render(<LoginForm />);
    await fillAndSubmit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/projects/abc/team'));
    first.unmount();

    replace.mockReset();
    nextParam = 'https://evil.example';
    render(<LoginForm />);
    await fillAndSubmit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/projects'));
  });

  it('explains a wrong password plainly, and lets people try again', async () => {
    login.mockRejectedValueOnce(new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'Invalid email or password' }));
    render(<LoginForm />);
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
    expect(replace).not.toHaveBeenCalled();
  });

  it('does not blame the password when the browser failed to keep the session', async () => {
    login.mockRejectedValueOnce(new ApiError({ status: 401, code: 'SESSION_NOT_STARTED', message: 'You signed in, but this browser did not keep the session. Check that cookies are allowed for this site, then try again.' }));
    render(<LoginForm />);
    await fillAndSubmit();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('did not keep the session');
    expect(alert).not.toHaveTextContent('Incorrect email or password');
  });

  it('says so when the server cannot be reached', async () => {
    login.mockRejectedValueOnce(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Cannot reach the server. Check your connection and try again.' }));
    render(<LoginForm />);
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
  });
});

describe('LoginForm before the page has finished loading', () => {
  it('is rendered disabled by the server, so nothing can be typed or submitted too early', () => {
    const html = renderToString(<LoginForm />);
    expect(html).toMatch(/<fieldset[^>]*disabled/);
    expect(html).toMatch(/aria-busy="true"/);
  });
});

describe('passwordProblem', () => {
  it('requires 6 characters and a matching confirmation', () => {
    expect(passwordProblem('short', 'short')).toMatch(/at least 6/);
    expect(passwordProblem('abc123', 'abc123')).toBeNull();
    expect(passwordProblem('a-long-enough-password', 'different-password-here')).toMatch(/do not match/);
    expect(passwordProblem('a-long-enough-password', 'a-long-enough-password')).toBeNull();
  });
});

describe('LoginForm after a password change', () => {
  it('tells the person their password was changed, so being signed out is not a surprise', async () => {
    passwordChangedParam = '1';
    try {
      render(<LoginForm />);
      expect(await screen.findByRole('status')).toHaveTextContent(/password was changed/i);
    } finally {
      passwordChangedParam = null;
    }
  });
});
