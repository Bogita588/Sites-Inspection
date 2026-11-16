import { describe, expect, it, vi } from 'vitest';
import { createMailgunSender } from '../../src/infrastructure/email/mailgun.js';

const config = { apiKey: 'key-secret-123', domain: 'email.example.net', from: 'PCPC <notifications@email.example.net>', apiUrl: 'https://api.mailgun.net/' };
const email = { to: 'jane@example.com', toName: 'Jane "J" <Doe>', subject: '[Karen Villas] INS-0001 issued', text: 'plain', html: '<p>html</p>' };
const reply = (status: number, body: unknown = {}) => vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

describe('the Mailgun sender', () => {
  it('posts the message to the domain with the key as basic auth, and returns the message id', async () => {
    const fetchImpl = reply(200, { id: '<2026.abc@email.example.net>', message: 'Queued. Thank you.' });
    const result = await createMailgunSender(config, fetchImpl as unknown as typeof fetch).send(email);
    expect(result).toEqual({ kind: 'sent', messageId: '<2026.abc@email.example.net>' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.mailgun.net/v3/email.example.net/messages');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe(`Basic ${Buffer.from('api:key-secret-123').toString('base64')}`);
    const form = new URLSearchParams(String(init.body));
    expect(form.get('from')).toBe(config.from);
    expect(form.get('subject')).toBe(email.subject);
    expect(form.get('text')).toBe('plain');
    expect(form.get('html')).toBe('<p>html</p>');
  });

  it('puts the person\'s name on the address without letting it break the header', async () => {
    const fetchImpl = reply(200, { id: 'x' });
    await createMailgunSender(config, fetchImpl as unknown as typeof fetch).send(email);
    expect(new URLSearchParams(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body)).get('to')).toBe('Jane J Doe <jane@example.com>');
  });

  it('copes with an answer that has no id', async () => {
    expect(await createMailgunSender(config, reply(200, 'ok') as unknown as typeof fetch).send(email)).toEqual({ kind: 'sent', messageId: null });
  });

  it('does not retry what Mailgun says is wrong with the request', async () => {
    for (const status of [400, 404, 413, 422]) {
      const result = await createMailgunSender(config, reply(status, { message: 'bad' }) as unknown as typeof fetch).send(email);
      expect(result).toMatchObject({ kind: 'failed', retry: false });
    }
  });

  it('retries a rate limit, a server error and a rejected key (which can be put right)', async () => {
    for (const status of [401, 403, 429, 500, 503]) {
      const result = await createMailgunSender(config, reply(status, 'try later') as unknown as typeof fetch).send(email);
      expect(result).toMatchObject({ kind: 'failed', retry: true });
    }
  });

  it('retries when Mailgun cannot be reached', async () => {
    const result = await createMailgunSender(config, vi.fn(async () => Promise.reject(new Error('socket hang up'))) as unknown as typeof fetch).send(email);
    expect(result).toEqual({ kind: 'failed', retry: true, reason: 'Could not reach Mailgun: socket hang up' });
  });

  it('never puts the key in the reason, and cuts a long answer short', async () => {
    const long = `key-secret-123 ${'x'.repeat(500)}`;
    const result = await createMailgunSender({ ...config, apiKey: 'other' }, reply(500, long) as unknown as typeof fetch).send(email);
    expect(result.kind === 'failed' && result.reason.length).toBeLessThan(260);
    const mine = await createMailgunSender(config, reply(500, { message: 'Forbidden' }) as unknown as typeof fetch).send(email);
    expect(JSON.stringify(mine)).not.toContain('key-secret-123');
  });

  it('uses the EU address when it is given', async () => {
    const fetchImpl = reply(200, { id: 'x' });
    await createMailgunSender({ ...config, apiUrl: 'https://api.eu.mailgun.net' }, fetchImpl as unknown as typeof fetch).send(email);
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe('https://api.eu.mailgun.net/v3/email.example.net/messages');
  });
});
