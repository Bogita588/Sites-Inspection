import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ForgotPasswordForm from '@/components/ForgotPasswordForm';

const apiMock = vi.fn();

class FakeApiError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;
  constructor(opts: { status: number; message: string; isNetworkError?: boolean }) {
    super(opts.message);
    this.status = opts.status;
    this.isNetworkError = opts.isNetworkError ?? false;
  }
}

vi.mock('@/lib/api', () => ({
  api: (...args: unknown[]) => apiMock(...args),
  isApiError: (error: unknown): error is FakeApiError => error instanceof FakeApiError,
}));

beforeEach(() => {
  apiMock.mockReset();
});

async function submit(email = 'someone@pleng.net') {
  const user = userEvent.setup();
  render(<ForgotPasswordForm />);
  await user.type(screen.getByLabelText('Email'), email);
  await user.click(screen.getByRole('button', { name: 'Send me a link' }));
  return user;
}

describe('ForgotPasswordForm', () => {
  it('keeps the button off until an email is typed', () => {
    render(<ForgotPasswordForm />);
    expect(screen.getByRole('button', { name: 'Send me a link' })).toBeDisabled();
  });

  it('shows the same generic message on success, never saying whether the account exists', async () => {
    apiMock.mockResolvedValueOnce({});
    await submit('whoever@pleng.net');
    expect(apiMock).toHaveBeenCalledWith('/auth/forgot-password', { method: 'POST', body: { email: 'whoever@pleng.net' } });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(/If that address has an account/);
    expect(status).not.toHaveTextContent(/does not exist|not found|no account/i);
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login');
  });

  it('explains a rate limit plainly and lets the person try again', async () => {
    apiMock.mockRejectedValueOnce(new FakeApiError({ status: 429, message: 'Too many requests' }));
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Wait a few minutes and try again.');
    expect(screen.getByRole('button', { name: 'Send me a link' })).toBeEnabled();
  });

  it('says so when the server cannot be reached', async () => {
    apiMock.mockRejectedValueOnce(new FakeApiError({ status: 0, message: 'Cannot reach the server. Check your connection.', isNetworkError: true }));
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server. Check your connection.');
  });

  it('is not left stuck disabled after an unexpected error', async () => {
    apiMock.mockRejectedValueOnce(new Error('boom'));
    await submit();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send me a link' })).toBeEnabled());
  });
});
