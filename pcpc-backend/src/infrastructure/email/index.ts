import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import type { EmailSender } from './email.types.js';
import { createMailgunSender } from './mailgun.js';

export type { EmailSender, OutgoingEmail, SendResult } from './email.types.js';
export { createMailgunSender } from './mailgun.js';
export type { MailgunConfig } from './mailgun.js';

/** Used when no mail service is configured (development and tests): says what would have been sent, sends nothing. */
export const logOnlySender: EmailSender = {
  mode: 'log',
  async send(email) {
    logger.info({ to: email.to, subject: email.subject }, 'Email not sent: no mail service is configured');
    return { kind: 'skipped', reason: 'No mail service is configured' };
  },
};

let cached: EmailSender | undefined;
let cachedAccount: EmailSender | undefined;

/** PLENG's own Mailgun account for invitations and password resets. When it is not configured nothing is sent and the administrator passes the link on. */
export function getAccountEmailSender(): EmailSender {
  cachedAccount ??=
    env.ACCOUNT_MAILGUN_API_KEY && env.ACCOUNT_MAILGUN_DOMAIN && env.ACCOUNT_MAILGUN_FROM
      ? createMailgunSender({ apiKey: env.ACCOUNT_MAILGUN_API_KEY, domain: env.ACCOUNT_MAILGUN_DOMAIN, from: env.ACCOUNT_MAILGUN_FROM, apiUrl: env.ACCOUNT_MAILGUN_API_URL })
      : logOnlySender;
  return cachedAccount;
}

/** Mailgun when it is configured, otherwise the log-only sender. */
export function getEmailSender(): EmailSender {
  cached ??=
    env.MAILGUN_API_KEY && env.MAILGUN_DOMAIN && env.MAILGUN_FROM
      ? createMailgunSender({ apiKey: env.MAILGUN_API_KEY, domain: env.MAILGUN_DOMAIN, from: env.MAILGUN_FROM, apiUrl: env.MAILGUN_API_URL })
      : logOnlySender;
  return cached;
}
