// The words of the email for a notification. Plain functions, so they are easy to test and to change.

const escapeHtml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export interface EmailParts {
  recipientName: string;
  projectName: string;
  /** PRJ-0012: shown beside the name, so two projects with similar names are never confused. */
  projectReference?: string;
  title: string;
  body: string | null;
  link: string;
  /** Where the person changes what they receive. Left out for a person who has no account: they have nowhere to change it. */
  settingsLink?: string;
  /** The person reads by email alone: the link opens the record without signing in. */
  emailOnly?: boolean;
  /** Replaces the usual subject, so every email of a conversation carries the same one. */
  subject?: string;
}

export function buildEmail(parts: EmailParts): { subject: string; text: string; html: string } {
  const label = parts.projectReference ? `${parts.projectReference} ${parts.projectName}` : parts.projectName;
  const subject = parts.subject ?? `[${label}] ${parts.title}`;
  const first = parts.recipientName.trim().split(/\s+/)[0] ?? '';
  const text = [
    first ? `Hello ${first},` : 'Hello,',
    '',
    parts.title,
    ...(parts.body ? [parts.body] : []),
    '',
    `Project: ${label}`,
    `${parts.emailOnly ? 'Open the instruction (no sign-in needed)' : 'Open it'}: ${parts.link}`,
    '',
    '--',
    'Pleng Project Control',
    parts.settingsLink
      ? `You get this because you are on ${parts.projectName}. Change what you receive: ${parts.settingsLink}`
      : `You get this because you are on ${parts.projectName}. The link is for you only, so please do not forward this email.`,
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px">
<tr><td style="padding:20px 24px;background:#0e1438;color:#ffffff;border-radius:8px 8px 0 0;font-weight:bold">Pleng Project Control</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 12px">${first ? `Hello ${escapeHtml(first)},` : 'Hello,'}</p>
<p style="margin:0 0 6px;font-size:18px;font-weight:bold">${escapeHtml(parts.title)}</p>
${parts.body ? `<p style="margin:0 0 12px;color:#374151;white-space:pre-line">${escapeHtml(parts.body)}</p>` : ''}
<p style="margin:0 0 20px;color:#6b7280;font-size:14px">Project: ${escapeHtml(label)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(parts.link)}" style="background:#0e1438;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block">${parts.emailOnly ? 'Open the instruction' : 'Open in Pleng Project Control'}</a></p>
<p style="margin:0;color:#6b7280;font-size:12px">You get this because you are on ${escapeHtml(parts.projectName)}. ${parts.settingsLink ? `<a href="${escapeHtml(parts.settingsLink)}" style="color:#6b7280">Change what you receive</a>.` : 'The link is for you only, so please do not forward this email.'}</p>
</td></tr></table></body></html>`;
  return { subject, text, html };
}

// The people who work through instructions do so under Progress; the consultants under Site inspection (as in the app's menu).
const WORKS_UNDER_PROGRESS = new Set(['contractor_representative', 'clerk_of_works', 'project_manager']);

/** The link opens the project by its name (kilimani-primary-school); the id still works for links written before names were used. */
export function linkFor(baseUrl: string, row: { entityType: string; entityId: string; projectId: string; projectSlug?: string; roleKey: string | null }): string {
  const project = `${baseUrl}/projects/${row.projectSlug ?? row.projectId}`;
  if (row.entityType === 'suggestion') return `${project}/suggestions?open=${row.entityId}`;
  if (row.entityType === 'site_visit') return `${project}/sim/${row.entityId}`;
  if (row.entityType !== 'instruction') return project;
  return `${project}${row.roleKey && WORKS_UNDER_PROGRESS.has(row.roleKey) ? '/progress/instructions' : '/instructions'}?open=${row.entityId}`;
}
