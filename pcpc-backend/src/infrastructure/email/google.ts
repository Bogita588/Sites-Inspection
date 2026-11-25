import nodemailer from 'nodemailer';
import type { EmailSender, OutgoingEmail, SendResult } from './email.types.js';
import { withDisplayName } from './mailgun.js';

export interface GoogleConfig {
  host: string;
  port: number;
  /** The Google Workspace mailbox PCPC signs in as. */
  user: string;
  /** An app password for that mailbox, never the account password. */
  password: string;
  /** The address shown as the sender; defaults to the mailbox itself. */
  from: string;
}

/** What the sender needs from nodemailer, so tests can stand in for the network. */
export interface SmtpTransport {
  sendMail(message: Record<string, unknown>): Promise<{ messageId?: string }>;
}

const TIMEOUT_MS = 15_000;
// 5xx answers from the server are the mail service saying no; trying again cannot help. Everything else (network, 4xx) may pass.
const permanent = (error: unknown) => typeof error === 'object' && error !== null && 'responseCode' in error && Number((error as { responseCode: unknown }).responseCode) >= 500;

/** Sends through Google Workspace over SMTP with an app password. `transport` is only for tests. */
export function createGoogleSender(config: GoogleConfig, transport?: SmtpTransport): EmailSender {
  const smtp: SmtpTransport =
    transport ??
    nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: { user: config.user, pass: config.password },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });

  return {
    mode: 'google',
    async send(email: OutgoingEmail): Promise<SendResult> {
      try {
        const info = await smtp.sendMail({
          from: withDisplayName(config.from, email.fromName),
          to: email.toName ? { name: email.toName.replace(/["<>\r\n]/g, '').trim(), address: email.to } : email.to,
          subject: email.subject,
          text: email.text,
          html: email.html,
          ...(email.replyTo ? { replyTo: email.replyTo } : {}),
          ...(email.messageId ? { messageId: email.messageId } : {}),
          ...(email.inReplyTo ? { inReplyTo: email.inReplyTo } : {}),
          ...(email.references?.length ? { references: email.references } : {}),
        });
        return { kind: 'sent', messageId: typeof info.messageId === 'string' ? info.messageId : null };
      } catch (error) {
        // The password is never part of the reason: it is stored and may be shown to an administrator.
        const reason = error instanceof Error ? error.message.replace(config.password, '***').slice(0, 200) : 'unknown error';
        return { kind: 'failed', retry: !permanent(error), reason: `Google Workspace did not accept the email: ${reason}` };
      }
    },
  };
}
