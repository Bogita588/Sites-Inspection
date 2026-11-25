// How a project email is grouped in the reader's mail app. Mail apps join messages into one conversation when they share a subject and
// point to a common first message through the In-Reply-To and References headers. That first message need never exist: every email names
// the same fixed "root" id, so grouping needs nothing from the reader's inbox. Gmail also needs the same subject, so a thread's subject is fixed.

export type ThreadMode = 'inspection' | 'project' | 'separate';

export interface ThreadInput {
  mode: ThreadMode;
  deliveryId: string;
  projectId: string;
  /** The project as people see it, for example "MF-55-25 Kilimani Primary School". */
  projectLabel: string;
  /** The inspection the email is about, if any. */
  inspection: { id: string; reference: string } | null;
  /** The address the app is served from; ids end with its host. */
  baseUrl: string;
}

export interface ThreadHeaders {
  /** Replaces the email's own subject, so every email of the thread has the same one. Absent when the email stands alone. */
  subject?: string;
  messageId: string;
  inReplyTo?: string;
  references?: string[];
}

const hostOf = (baseUrl: string): string => {
  try {
    return new URL(baseUrl).hostname || 'pleng.net';
  } catch {
    return 'pleng.net';
  }
};

export function threadHeaders(input: ThreadInput): ThreadHeaders {
  const host = hostOf(input.baseUrl);
  const messageId = `<pcpc-d-${input.deliveryId}@${host}>`;
  if (input.mode === 'separate') return { messageId };
  // Per inspection: the emails of one inspection together. What belongs to no inspection joins the project's thread.
  if (input.mode === 'inspection' && input.inspection) {
    const root = `<pcpc-v-${input.inspection.id}@${host}>`;
    return { subject: `[${input.projectLabel}] Inspection ${input.inspection.reference}`, messageId, inReplyTo: root, references: [root] };
  }
  const root = `<pcpc-p-${input.projectId}@${host}>`;
  return { subject: `[${input.projectLabel}] Site Instruction Book`, messageId, inReplyTo: root, references: [root] };
}
