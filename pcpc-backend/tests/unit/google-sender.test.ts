import { describe, expect, it, vi } from 'vitest';
import { createGoogleSender } from '../../src/infrastructure/email/google.js';
import { createMailgunSender, withDisplayName } from '../../src/infrastructure/email/mailgun.js';

const config = { host: 'smtp.gmail.com', port: 465, user: 'ict@pleng.net', password: 'app-secret-pass', from: 'ict@pleng.net' };
const email = { to: 'jane@example.com', toName: 'Jane "J" Doe', subject: 'Closing report', text: 'plain', html: '<p>html</p>' };

describe('the Google Workspace sender', () => {
  it('sends with the sender name, reply-to and thread headers, and returns the message id', async () => {
    const sendMail = vi.fn(async () => ({ messageId: '<abc@pleng.net>' }));
    const result = await createGoogleSender(config, { sendMail }).send({ ...email, fromName: 'PCPC (PLENG)', replyTo: 'pm@pleng.net', messageId: '<m2@pleng.net>', inReplyTo: '<m1@pleng.net>', references: ['<m0@pleng.net>', '<m1@pleng.net>'] });
    expect(result).toEqual({ kind: 'sent', messageId: '<abc@pleng.net>' });
    expect(sendMail).toHaveBeenCalledWith({
      from: 'PCPC (PLENG) <ict@pleng.net>',
      to: { name: 'Jane J Doe', address: 'jane@example.com' },
      subject: 'Closing report',
      text: 'plain',
      html: '<p>html</p>',
      replyTo: 'pm@pleng.net',
      messageId: '<m2@pleng.net>',
      inReplyTo: '<m1@pleng.net>',
      references: ['<m0@pleng.net>', '<m1@pleng.net>'],
    });
  });

  it('leaves the optional headers out when they are not given', async () => {
    const sendMail = vi.fn(async () => ({}));
    expect(await createGoogleSender(config, { sendMail }).send(email)).toEqual({ kind: 'sent', messageId: null });
    const sent = (sendMail.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(sent).not.toHaveProperty('replyTo');
    expect(sent).not.toHaveProperty('references');
  });

  it('does not retry a refusal from the mail server, retries a network failure, and never shows the password', async () => {
    const refused = await createGoogleSender(config, { sendMail: async () => { throw Object.assign(new Error('550 mailbox unavailable app-secret-pass'), { responseCode: 550 }); } }).send(email);
    expect(refused).toMatchObject({ kind: 'failed', retry: false });
    expect(JSON.stringify(refused)).not.toContain('app-secret-pass');
    expect(await createGoogleSender(config, { sendMail: async () => { throw new Error('connect ETIMEDOUT'); } }).send(email)).toMatchObject({ kind: 'failed', retry: true });
  });
});

describe('the sender name and headers on Mailgun', () => {
  it('swaps the display name and keeps the address', () => {
    expect(withDisplayName('Old Name <a@b.net>', 'PCPC (PLENG)')).toBe('PCPC (PLENG) <a@b.net>');
    expect(withDisplayName('a@b.net', 'PCPC')).toBe('PCPC <a@b.net>');
    expect(withDisplayName('Old <a@b.net>', undefined)).toBe('Old <a@b.net>');
  });

  it('sends reply-to and thread headers when given', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'x' }), { status: 200 }));
    await createMailgunSender({ apiKey: 'k', domain: 'd.net', from: 'PCPC <n@d.net>', apiUrl: 'https://api.mailgun.net' }, fetchImpl as unknown as typeof fetch).send({ ...email, replyTo: 'pm@pleng.net', messageId: '<m2@d.net>', inReplyTo: '<m1@d.net>', references: ['<m0@d.net>', '<m1@d.net>'] });
    const form = new URLSearchParams(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(form.get('h:Reply-To')).toBe('pm@pleng.net');
    expect(form.get('h:Message-Id')).toBe('<m2@d.net>');
    expect(form.get('h:In-Reply-To')).toBe('<m1@d.net>');
    expect(form.get('h:References')).toBe('<m0@d.net> <m1@d.net>');
  });
});
