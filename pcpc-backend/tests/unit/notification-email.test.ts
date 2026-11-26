import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { buildEmail, linkFor } from '../../src/features/notifications/notifications.email.js';

const parts = { recipientName: 'Wanjiru Kamau', projectName: 'Karen Villas', title: 'INS-0012 issued', body: 'Replace cracked lintel', link: 'https://app.example.net/projects/p1/instructions?open=i1', settingsLink: 'https://app.example.net/account' };

describe('the email for a notification', () => {
  it('names the project in the subject and the person by first name', () => {
    const email = buildEmail(parts);
    expect(email.subject).toBe('[Karen Villas] INS-0012 issued');
    expect(email.text).toContain('Hello Wanjiru,');
    expect(email.text).toContain('Replace cracked lintel');
    expect(email.text).toContain(`Open it: ${parts.link}`);
    expect(email.text).toContain(`Change what you receive: ${parts.settingsLink}`);
    expect(email.html).toContain(`href="${parts.link}"`);
  });

  it('puts the project reference beside the name, in the subject and the project line', () => {
    const email = buildEmail({ ...parts, projectReference: 'PRJ-0012' });
    expect(email.subject).toBe('[PRJ-0012 Karen Villas] INS-0012 issued');
    expect(email.text).toContain('Project: PRJ-0012 Karen Villas');
    expect(email.html).toContain('Project: PRJ-0012 Karen Villas');
  });

  it('leaves out the line of detail when there is none', () => {
    expect(buildEmail({ ...parts, body: null }).html).not.toContain('color:#374151');
  });

  it('escapes anything a person typed, so it cannot change the page', () => {
    const email = buildEmail({ ...parts, title: 'INS-1 <script>alert(1)</script>', body: 'a & "b"', projectName: 'A<B', recipientName: '<b>Eve</b>' });
    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<b>Eve');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('a &amp; &quot;b&quot;');
  });
});

describe('where the link opens', () => {
  const row = { entityType: 'instruction', entityId: 'i1', projectId: 'p1' };
  it('sends everyone to Follow-up with the entry open, whatever their role', () => {
    for (const roleKey of ['contractor_representative', 'clerk_of_works', 'project_manager', 'consultant', 'client_representative', null]) expect(linkFor('https://x.net', { ...row, roleKey })).toBe('https://x.net/projects/p1/sim/follow-up?open=i1');
    expect(linkFor('https://x.net', { entityType: 'suggestion', entityId: 's1', projectId: 'p1', roleKey: 'project_manager' })).toBe('https://x.net/projects/p1/sim/follow-up?open=s1');
  });
  it("opens the project by its name when it has one, so the link reads like the address bar", () => {
    expect(linkFor('https://x.net', { ...row, projectSlug: 'karen-villas', roleKey: 'consultant' })).toBe('https://x.net/projects/karen-villas/sim/follow-up?open=i1');
    expect(linkFor('https://x.net', { entityType: 'report', entityId: 'r1', projectId: 'p1', projectSlug: 'karen-villas', roleKey: null })).toBe('https://x.net/projects/karen-villas');
  });
  it('opens the project for anything that is not an instruction', () => {
    expect(linkFor('https://x.net', { entityType: 'report', entityId: 'r1', projectId: 'p1', roleKey: 'consultant' })).toBe('https://x.net/projects/p1');
  });
});

describe('the mail settings', () => {
  const base = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@localhost:5433/db' };
  it('may be left out altogether', () => {
    const env = parseEnv(base);
    expect(env.MAILGUN_API_KEY).toBeUndefined();
    expect(env.MAILGUN_API_URL).toBe('https://api.mailgun.net');
  });
  it('must be set together, so a half-set configuration cannot silently send nothing', () => {
    expect(() => parseEnv({ ...base, MAILGUN_API_KEY: 'k' })).toThrow(/must be set together/);
    expect(() => parseEnv({ ...base, MAILGUN_API_KEY: 'k', MAILGUN_DOMAIN: 'd.net' })).toThrow(/must be set together/);
    expect(parseEnv({ ...base, MAILGUN_API_KEY: 'k', MAILGUN_DOMAIN: 'd.net', MAILGUN_FROM: 'A <a@d.net>' }).MAILGUN_DOMAIN).toBe('d.net');
  });
  it('treats empty values as not set', () => {
    expect(parseEnv({ ...base, MAILGUN_API_KEY: '', MAILGUN_DOMAIN: ' ', MAILGUN_FROM: '' }).MAILGUN_FROM).toBeUndefined();
  });
});
