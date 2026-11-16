import type { EmailSender, OutgoingEmail, SendResult } from './email.types.js';

export interface MailgunConfig {
  apiKey: string;
  domain: string;
  /** For example: Pleng Site Inspection Notifications <notifications@email.pleng.net> */
  from: string;
  /** https://api.mailgun.net (US) or https://api.eu.mailgun.net (EU). */
  apiUrl: string;
}

const TIMEOUT_MS = 15_000;
// A request Mailgun rejects as wrong cannot be put right by sending it again.
const PERMANENT = new Set([400, 404, 413, 422]);

const cleanName = (name: string) => name.replace(/["<>\r\n]/g, '').trim();

/** Sends through Mailgun's HTTP API. `fetchImpl` is only for tests. */
export function createMailgunSender(config: MailgunConfig, fetchImpl: typeof fetch = fetch): EmailSender {
  const url = `${config.apiUrl.replace(/\/+$/, '')}/v3/${encodeURIComponent(config.domain)}/messages`;
  const authorization = `Basic ${Buffer.from(`api:${config.apiKey}`).toString('base64')}`;

  return {
    mode: 'mailgun',
    async send(email: OutgoingEmail): Promise<SendResult> {
      const name = cleanName(email.toName);
      const body = new URLSearchParams({
        from: config.from,
        to: name ? `${name} <${email.to}>` : email.to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
      try {
        const response = await fetchImpl(url, {
          method: 'POST',
          headers: { Authorization: authorization, 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.ok) {
          const json = (await response.json().catch(() => null)) as { id?: unknown } | null;
          return { kind: 'sent', messageId: typeof json?.id === 'string' ? json.id : null };
        }
        // The key is never part of the reason, and the reply is cut short: it is stored and may be shown to an administrator.
        const snippet = (await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 200);
        return { kind: 'failed', retry: !PERMANENT.has(response.status), reason: `Mailgun answered ${response.status}${snippet ? `: ${snippet}` : ''}` };
      } catch (error) {
        return { kind: 'failed', retry: true, reason: `Could not reach Mailgun: ${error instanceof Error ? error.message : 'unknown error'}` };
      }
    },
  };
}
