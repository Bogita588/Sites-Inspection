// The words of the email a person sends about an issued instruction. Plain text with one personal link: a mail app cannot attach files
// from a link, so the page the link opens carries the sketches, photos, files and the printed sheet.
import { env } from '../../config/env.js';

export const appBaseUrl = (): string => (env.APP_BASE_URL ?? env.CORS_ORIGINS[0] ?? 'http://localhost:3000').replace(/\/+$/, '');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2027-01-15 -> 15 Jan 2027 */
export function dayText(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return year && month && day ? `${day} ${MONTHS[month - 1]} ${year}` : value;
}

export interface DraftParts {
  contactName: string;
  projectName: string;
  projectReference: string;
  reference: string;
  title: string;
  dueDate: string | null;
  link: string;
  issuerName: string;
  issuerTitle: string | null;
  followUp: boolean;
  /** A nudge about an instruction already sent: same link, different opening. */
  reminder?: boolean;
  /** The names of the other people this instruction is being emailed to, so no one wonders who else has been told. Names only. */
  alsoSentTo?: string[];
}

export function buildDraft(parts: DraftParts): { subject: string; body: string } {
  const first = parts.contactName.trim().split(/\s+/)[0] ?? '';
  const subject = parts.reminder
    ? `Reminder: [${parts.projectReference} ${parts.projectName}] ${parts.reference}: ${parts.title}`
    : `[${parts.projectReference} ${parts.projectName}] ${parts.reference} ${parts.followUp ? 'issued as a follow-up' : 'issued'}: ${parts.title}`;
  const body = [
    first ? `Dear ${first},` : 'Dear colleague,',
    '',
    parts.reminder ? `A reminder about ${parts.reference} on ${parts.projectReference} ${parts.projectName}, which still needs your attention.` : `${parts.reference} has been issued on ${parts.projectReference} ${parts.projectName}.`,
    '',
    parts.title,
    ...(parts.dueDate ? [`To be done by: ${dayText(parts.dueDate)}`] : []),
    '',
    'Open the instruction here (no sign-in needed). It has the full text, any sketches, photos and files, and the printed sheet to download. You can also acknowledge it and reply from the same page:',
    parts.link,
    '',
    'The link is for you only, so please do not forward this email.',
    ...(parts.alsoSentTo && parts.alsoSentTo.length > 0 ? ['', `Also sent to: ${parts.alsoSentTo.join(', ')}.`] : []),
    '',
    'Regards,',
    parts.issuerName,
    ...(parts.issuerTitle ? [parts.issuerTitle] : []),
    'PLENG Limited',
  ].join('\n');
  return { subject, body };
}

const escapeHtml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** The same text for a mail service that wants HTML: line breaks kept, the link clickable. */
export function draftHtml(body: string): string {
  const linked = escapeHtml(body).replace(/(https?:\/\/[^\s<]+)/g, (url) => `<a href="${url}">${url}</a>`);
  return `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111827;line-height:1.5">${linked.replaceAll('\n', '<br>')}</body></html>`;
}
