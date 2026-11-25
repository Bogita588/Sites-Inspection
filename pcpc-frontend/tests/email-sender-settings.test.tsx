import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EmailSenderSettings } from '@/components/admin/EmailSenderSettings';

const setSender = vi.fn();
const sendTest = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
let allowed: string[];
let email: Record<string, unknown>;

vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session: {} }) }));
vi.mock('@/lib/portal', () => ({ canDo: (_s: unknown, action: string) => allowed.includes(action) }));
vi.mock('@/lib/queries', () => ({
  useSettings: () => ({ data: { email } }),
  useSetEmailSender: () => ({ mutateAsync: setSender, isPending: false }),
  useSendTestEmail: () => ({ mutateAsync: sendTest, isPending: false }),
}));
vi.setConfig({ testTimeout: 30_000 });

const user = () => userEvent.setup({ delay: null });

beforeEach(() => {
  vi.clearAllMocks();
  setSender.mockResolvedValue({});
  sendTest.mockResolvedValue({ sentTo: 'a@b.test', mode: 'google' });
  allowed = ['settings:view', 'settings:manage'];
  email = { enabled: true, provider: null, fromName: '', replyToFallback: '', available: { google: true, mailgun: true }, active: 'google' };
});

describe('the email sender in Administration', () => {
  it('shows the service in use and switches to the other one', async () => {
    render(<EmailSenderSettings />);
    expect(screen.getByRole('button', { name: /Google Workspace/ })).toHaveAttribute('aria-pressed', 'true');
    await user().click(screen.getByRole('button', { name: /Mailgun/ }));
    expect(setSender).toHaveBeenCalledWith({ provider: 'mailgun' });
  });

  it('cannot choose a service that is not set up, and says when none is', () => {
    email = { ...email, available: { google: false, mailgun: false }, active: null };
    render(<EmailSenderSettings />);
    expect(screen.getByRole('button', { name: /Google Workspace/ })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(/no mail service is set up/i);
    expect(screen.getByRole('button', { name: 'Send me a test email' })).toBeDisabled();
  });

  it('saves the sender name and the fallback reply address together, only after a change', async () => {
    render(<EmailSenderSettings />);
    const u = user();
    expect(screen.getByRole('button', { name: 'Save sender settings' })).toBeDisabled();
    await u.type(screen.getByLabelText(/Sender name/), 'PCPC (PLENG)');
    await u.type(screen.getByLabelText(/Replies go to/), 'ict_team@pleng.net');
    await u.click(screen.getByRole('button', { name: 'Save sender settings' }));
    expect(setSender).toHaveBeenCalledWith({ fromName: 'PCPC (PLENG)', replyToFallback: 'ict_team@pleng.net' });
  });

  it('sends a test email only while email is on', async () => {
    const view = render(<EmailSenderSettings />);
    await user().click(screen.getByRole('button', { name: 'Send me a test email' }));
    expect(sendTest).toHaveBeenCalledTimes(1);
    view.unmount();
    email = { ...email, enabled: false };
    render(<EmailSenderSettings />);
    expect(screen.getByRole('button', { name: 'Send me a test email' })).toBeDisabled();
  });

  it('is read-only for someone who may only view, and hidden from everyone else', () => {
    allowed = ['settings:view'];
    const view = render(<EmailSenderSettings />);
    expect(screen.getByRole('button', { name: /Mailgun/ })).toBeDisabled();
    expect(screen.getByLabelText(/Sender name/)).toBeDisabled();
    view.unmount();
    allowed = [];
    const hidden = render(<EmailSenderSettings />);
    expect(hidden.container).toBeEmptyDOMElement();
  });
});
