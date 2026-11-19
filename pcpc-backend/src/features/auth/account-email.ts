import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { getAccountEmailSender, type EmailSender } from '../../infrastructure/email/index.js';

const escapeHtml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export type AccountEmailKind = 'invite' | 'password_reset';

const baseUrl = (): string => (env.APP_BASE_URL ?? env.CORS_ORIGINS[0] ?? 'http://localhost:3000').replace(/\/+$/, '');

/** The words of an invitation or a password-reset email. A plain function, so it is easy to test and to change. */
export function buildAccountEmail(parts: { kind: AccountEmailKind; fullName: string; token: string; expiresAt: Date; baseUrl: string }) {
  const invite = parts.kind === 'invite';
  const link = `${parts.baseUrl}/${invite ? 'accept-invite' : 'reset-password'}?token=${encodeURIComponent(parts.token)}`;
  const first = parts.fullName.trim().split(/\s+/)[0] ?? '';
  const subject = invite ? 'You are invited to Pleng Project Control' : 'Reset your Pleng Project Control password';
  const lead = invite ? 'You have been invited to Pleng Project Control. Open the link to choose a password and sign in.' : 'A password reset was requested for your Pleng Project Control account. Open the link to choose a new password.';
  const button = invite ? 'Accept invitation' : 'Choose a new password';
  const until = parts.expiresAt.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' });
  const text = [
    first ? `Hello ${first},` : 'Hello,',
    '',
    lead,
    link,
    '',
    `The link works once and expires on ${until} (Nairobi time).`,
    invite ? 'If you were not expecting this, you can ignore the email.' : 'If you did not expect this, tell your administrator. Your password has not changed.',
    '',
    '--',
    'Pleng Project Control',
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px">
<tr><td style="padding:20px 24px;background:#0e1438;color:#ffffff;border-radius:8px 8px 0 0;font-weight:bold">Pleng Project Control</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 12px">${first ? `Hello ${escapeHtml(first)},` : 'Hello,'}</p>
<p style="margin:0 0 20px">${escapeHtml(lead)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="background:#0e1438;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block">${button}</a></p>
<p style="margin:0 0 8px;color:#6b7280;font-size:12px">The link works once and expires on ${escapeHtml(until)} (Nairobi time).</p>
<p style="margin:0;color:#6b7280;font-size:12px">${invite ? 'If you were not expecting this, you can ignore the email.' : 'If you did not expect this, tell your administrator. Your password has not changed.'}</p>
</td></tr></table></body></html>`;
  return { subject, text, html, link };
}

let override: EmailSender | undefined;
/** Tests only: a sender that records what would have been sent. Pass nothing to go back to the real one. */
export function setAccountEmailSenderForTests(sender?: EmailSender): void {
  override = sender;
}

/**
 * Emails the person their invitation or reset link from PLENG's own Mailgun account. Not affected by the administrator's email switch, and it
 * never throws: the answer says whether the email was accepted, and the administrator can always pass the link on by hand.
 */
export async function sendAccountEmail(input: { kind: AccountEmailKind; email: string; fullName: string; token: string; expiresAt: Date }): Promise<boolean> {
  try {
    const sender = override ?? getAccountEmailSender();
    const { subject, text, html } = buildAccountEmail({ kind: input.kind, fullName: input.fullName, token: input.token, expiresAt: input.expiresAt, baseUrl: baseUrl() });
    const result = await sender.send({ to: input.email, toName: input.fullName, subject, text, html });
    if (result.kind === 'failed') logger.warn({ kind: input.kind, reason: result.reason }, 'Account email was not sent');
    return result.kind === 'sent';
  } catch (error) {
    logger.error({ err: error, kind: input.kind }, 'Account email failed unexpectedly');
    return false;
  }
}
