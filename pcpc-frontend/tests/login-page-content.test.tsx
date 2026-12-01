import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import LoginForm from '@/app/login/LoginForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => ({ get: () => null }) }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session: null, isLoading: false, login: vi.fn(), logout: vi.fn() }) }));

describe('the sign-in page', () => {
  it('tells what the app is for, in a site inspector\'s three steps', () => {
    render(<LoginForm />);
    expect(screen.getByRole('heading', { name: /From the first site visit to handover/ })).toBeInTheDocument();
    for (const step of ['Inspect', 'Instruct', 'Verify']) expect(screen.getByText(step)).toBeInTheDocument();
  });

  it('tells contractors, clients and beneficiaries they need no account, only the link they were sent', () => {
    render(<LoginForm />);
    expect(screen.getByText(/Contractor, client or beneficiary\?/)).toBeInTheDocument();
    expect(screen.getByText(/You do not need an account/)).toBeInTheDocument();
  });

  it('draws the site picture itself, hides it from screen readers, and loads no image from outside the app', () => {
    const { container } = render(<LoginForm />);
    const pictures = container.querySelectorAll('svg');
    expect(pictures.length).toBeGreaterThan(0);
    pictures.forEach((picture) => expect(picture).toHaveAttribute('aria-hidden', 'true'));
    // The only image is PLENG's own logo, served by the app itself: nothing is fetched from anywhere else.
    container.querySelectorAll('img').forEach((image) => expect(image.getAttribute('src') ?? '').not.toMatch(/^https?:/));
  });

  it('still has one sign-in button, one email and one password field', () => {
    render(<LoginForm />);
    expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(1);
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });

  it('offers a self-service way to reset a forgotten password, with the administrator as a fallback', () => {
    render(<LoginForm />);
    expect(screen.getByRole('link', { name: 'Forgotten your password?' })).toHaveAttribute('href', '/forgot-password');
    expect(screen.getByText(/ask your administrator for a reset link instead/i)).toBeInTheDocument();
  });
});
