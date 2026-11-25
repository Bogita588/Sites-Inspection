import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import type { EmailSender, OutgoingEmail } from './email.types.js';
import { createGoogleSender } from './google.js';
import { createMailgunSender } from './mailgun.js';

export type { EmailSender, OutgoingEmail, SendResult } from './email.types.js';
export { createMailgunSender } from './mailgun.js';
export type { MailgunConfig } from './mailgun.js';
export { createGoogleSender } from './google.js';
export type { GoogleConfig } from './google.js';

/** Used when no mail service is configured (development and tests): says what would have been sent, sends nothing. */
export const logOnlySender: EmailSender = {
  mode: 'log',
  async send(email) {
    logger.info({ to: email.to, subject: email.subject }, 'Email not sent: no mail service is configured');
    return { kind: 'skipped', reason: 'No mail service is configured' };
  },
};

let cachedAccount: EmailSender | undefined;

/** PLENG's own Mailgun account for invitations and password resets. When it is not configured nothing is sent and the administrator passes the link on. */
export function getAccountEmailSender(): EmailSender {
  cachedAccount ??=
    env.ACCOUNT_MAILGUN_API_KEY && env.ACCOUNT_MAILGUN_DOMAIN && env.ACCOUNT_MAILGUN_FROM
      ? createMailgunSender({ apiKey: env.ACCOUNT_MAILGUN_API_KEY, domain: env.ACCOUNT_MAILGUN_DOMAIN, from: env.ACCOUNT_MAILGUN_FROM, apiUrl: env.ACCOUNT_MAILGUN_API_URL })
      : logOnlySender;
  return cachedAccount;
}

export type EmailProvider = 'google' | 'mailgun';

/** What the administrator chose in Settings. */
export interface EmailChoice {
  provider: EmailProvider | null;
  /** The sender's display name, for example "PCPC (PLENG)". Empty keeps the name in the mail service's own setting. */
  fromName: string;
  /** Who a reply goes to when an email names nobody (for example the ICT team's address). */
  replyToFallback: string;
}

export const NO_CHOICE: EmailChoice = { provider: null, fromName: '', replyToFallback: '' };

const google = () => (env.SMTP_USER && env.SMTP_PASSWORD ? createGoogleSender({ host: env.SMTP_HOST, port: env.SMTP_PORT, user: env.SMTP_USER, password: env.SMTP_PASSWORD, from: env.SMTP_FROM ?? env.SMTP_USER }) : null);
const mailgun = () => (env.MAILGUN_API_KEY && env.MAILGUN_DOMAIN && env.MAILGUN_FROM ? createMailgunSender({ apiKey: env.MAILGUN_API_KEY, domain: env.MAILGUN_DOMAIN, from: env.MAILGUN_FROM, apiUrl: env.MAILGUN_API_URL }) : null);

/** Which mail services are set up on this server (the secrets live in the server's settings, never in the database). */
export function availableProviders(): Record<EmailProvider, boolean> {
  return { google: Boolean(env.SMTP_USER && env.SMTP_PASSWORD), mailgun: Boolean(env.MAILGUN_API_KEY && env.MAILGUN_DOMAIN && env.MAILGUN_FROM) };
}

/** The service in use: the administrator's choice when it is set up here, otherwise whichever is set up (Google first), otherwise none. */
export function activeProvider(choice: EmailChoice): EmailProvider | null {
  const available = availableProviders();
  if (choice.provider && available[choice.provider]) return choice.provider;
  return available.google ? 'google' : available.mailgun ? 'mailgun' : null;
}

/** Reads the administrator's choice. The settings feature registers it, so this layer knows nothing about the database. */
let readChoice: () => Promise<EmailChoice> = async () => NO_CHOICE;
export function registerEmailChoice(read: () => Promise<EmailChoice>): void {
  readChoice = read;
}

/** Applies the administrator's choice to one email: the sender's name, and where replies go when the email names nobody. */
export async function chosenSender(): Promise<{ sender: EmailSender; choice: EmailChoice }> {
  const choice = await readChoice().catch(() => NO_CHOICE);
  const provider = activeProvider(choice);
  return { sender: (provider === 'google' ? google() : provider === 'mailgun' ? mailgun() : null) ?? logOnlySender, choice };
}

/**
 * The sender for project email: Google Workspace or Mailgun, as the administrator chose in Settings, picked at the moment of sending so
 * a change takes effect at once. `mode` says which service the last send used.
 */
export function getEmailSender(): EmailSender {
  const self: { mode: EmailSender['mode']; send: EmailSender['send'] } = {
    mode: 'log',
    async send(email: OutgoingEmail) {
      const { sender, choice } = await chosenSender();
      self.mode = sender.mode;
      return sender.send({ ...email, fromName: email.fromName ?? (choice.fromName || undefined), replyTo: email.replyTo ?? (choice.replyToFallback || undefined) });
    },
  };
  return self;
}
