import { formatDateTime } from '@/lib/format';

/** How a contractor told PLENG something that PLENG then wrote down for them. The values match the server's. */
export const RECORD_METHODS = ['phone_call', 'whatsapp', 'in_person', 'email_reply', 'other'] as const;
export type RecordMethod = (typeof RECORD_METHODS)[number];

export const RECORD_METHOD_LABEL: Record<RecordMethod, string> = {
  phone_call: 'Phone call',
  whatsapp: 'WhatsApp',
  in_person: 'In person on site',
  email_reply: 'Email reply',
  other: 'Other',
};

const AFTER: Record<RecordMethod, string> = {
  phone_call: 'a phone call',
  whatsapp: 'a WhatsApp message',
  in_person: 'a talk on site',
  email_reply: 'an email reply',
  other: 'a conversation',
};

export const RECORD_ACTIONS = ['acknowledge', 'start_work', 'ask_question', 'decline', 'progress', 'submit_work'] as const;
export type RecordAction = (typeof RECORD_ACTIONS)[number];

export const RECORD_ACTION_LABEL: Record<RecordAction, string> = {
  acknowledge: 'Acknowledged the instruction',
  start_work: 'Started the work',
  ask_question: 'Asked a question',
  decline: 'Declined the instruction',
  progress: 'Gave a progress note',
  submit_work: 'Finished the work',
};

/** These need the words that were said; the other two may be recorded with none. */
export const NEEDS_WORDS: readonly RecordAction[] = ['ask_question', 'decline', 'progress', 'submit_work'];

export interface Recorded {
  byName: string;
  method: string;
  happenedAt: string;
}

/** "Recorded by Eng. Kariuki after a phone call, 23 Nov 2026, 10:15". */
export function recordedText(recorded: Recorded): string {
  const after = AFTER[recorded.method as RecordMethod] ?? 'a conversation';
  return `Recorded by ${recorded.byName} after ${after}, ${formatDateTime(recorded.happenedAt)}`;
}
