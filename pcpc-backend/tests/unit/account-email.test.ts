import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildAccountEmail, sendAccountEmail, setAccountEmailSenderForTests } from '../../src/features/auth/account-email.js';
import { parseEnv } from '../../src/config/env.js';
import type { EmailSender } from '../../src/infrastructure/email/index.js';

const expiresAt = new Date('2026-11-25T09:00:00Z');
afterEach(() => setAccountEmailSenderForTests());

describe('account emails', () => {
  it('words an invitation with a link to accept it, and a reset with a link to choose a new password', () => {
    const invite = buildAccountEmail({ kind: 'invite', fullName: 'Jane Doe', token: 'a+b/c', expiresAt, baseUrl: 'https://pcpc.example.net' });
    expect(invite.link).toBe('https://pcpc.example.net/accept-invite?token=a%2Bb%2Fc');
    expect(invite.subject).toMatch(/invited/i);
    expect(invite.text).toContain('Hello Jane,');
    expect(invite.html).toContain('Accept invitation');
    const reset = buildAccountEmail({ kind: 'password_reset', fullName: 'Jane Doe', token: 't', expiresAt, baseUrl: 'https://pcpc.example.net' });
    expect(reset.link).toBe('https://pcpc.example.net/reset-password?token=t');
    expect(reset.subject).toMatch(/reset/i);
    expect(reset.text).toMatch(/password has not changed/i);
  });

  it('says whether the email was accepted, and never throws', async () => {
    const input = { kind: 'invite' as const, email: 'j@x.net', fullName: 'Jane', token: 't', expiresAt };
    const make = (send: EmailSender['send']): EmailSender => ({ mode: 'mailgun', send });
    setAccountEmailSenderForTests(make(vi.fn(async () => ({ kind: 'sent' as const, messageId: 'm' }))));
    expect(await sendAccountEmail(input)).toBe(true);
    setAccountEmailSenderForTests(make(vi.fn(async () => ({ kind: 'failed' as const, retry: true, reason: 'down' }))));
    expect(await sendAccountEmail(input)).toBe(false);
    setAccountEmailSenderForTests(make(vi.fn(async () => ({ kind: 'skipped' as const, reason: 'none' }))));
    expect(await sendAccountEmail(input)).toBe(false);
    setAccountEmailSenderForTests(make(vi.fn(async () => { throw new Error('boom'); })));
    expect(await sendAccountEmail(input)).toBe(false);
  });

  it('has its own all-or-nothing Mailgun settings, apart from the workflow email', () => {
    const base = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@localhost:5433/db' };
    expect(parseEnv(base).ACCOUNT_MAILGUN_API_KEY).toBeUndefined();
    expect(() => parseEnv({ ...base, ACCOUNT_MAILGUN_API_KEY: 'k' })).toThrow(/ACCOUNT_MAILGUN_API_KEY.*must be set together/);
    expect(parseEnv({ ...base, ACCOUNT_MAILGUN_API_KEY: 'k', ACCOUNT_MAILGUN_DOMAIN: 'd.net', ACCOUNT_MAILGUN_FROM: 'A <a@d.net>' }).ACCOUNT_MAILGUN_DOMAIN).toBe('d.net');
    expect(parseEnv({ ...base, MAILGUN_API_KEY: 'k', MAILGUN_DOMAIN: 'd.net', MAILGUN_FROM: 'A <a@d.net>' }).ACCOUNT_MAILGUN_API_KEY).toBeUndefined();
  });
});
