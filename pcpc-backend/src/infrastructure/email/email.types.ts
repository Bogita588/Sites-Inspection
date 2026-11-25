export interface OutgoingEmail {
  to: string;
  toName: string;
  subject: string;
  text: string;
  html: string;
  /** Where a reply goes (for example the project's project manager). Falls back to the administrator's setting. */
  replyTo?: string;
  /** Thread headers: with the same subject they make mail apps show related emails as one conversation. */
  messageId?: string;
  inReplyTo?: string;
  references?: string[];
  /** The sender's display name, when the administrator has set one. */
  fromName?: string;
}

/**
 * What came of one send. A sender never throws: the worker decides what to do from this.
 *  - sent: the mail service accepted it.
 *  - skipped: nothing was sent, on purpose (no mail service is configured).
 *  - failed: it was not accepted; `retry` says whether trying again can help.
 */
export type SendResult =
  | { kind: 'sent'; messageId: string | null }
  | { kind: 'skipped'; reason: string }
  | { kind: 'failed'; retry: boolean; reason: string };

export interface EmailSender {
  readonly mode: 'mailgun' | 'google' | 'log';
  send(email: OutgoingEmail): Promise<SendResult>;
}
