import { describe, expect, it } from 'vitest';

import { toAuditEntry, toInstructionResponse } from '@/lib/adapters';
import { NEEDS_WORDS, recordedText } from '@/lib/instruction-records';

describe('the words that say who wrote something down', () => {
  it('names the person, how it was said and when', () => {
    expect(recordedText({ byName: 'Eng. Kariuki', method: 'phone_call', happenedAt: '2026-11-23T10:15:00Z' })).toMatch(/^Recorded by Eng\. Kariuki after a phone call, /);
    expect(recordedText({ byName: 'A', method: 'in_person', happenedAt: '2026-11-23T10:15:00Z' })).toContain('after a talk on site');
    expect(recordedText({ byName: 'A', method: 'something_new', happenedAt: '2026-11-23T10:15:00Z' })).toContain('after a conversation');
  });

  it('asks for words for a question, a note and finished work, and not for an acknowledgement or starting work', () => {
    expect([...NEEDS_WORDS].sort()).toEqual(['ask_question', 'decline', 'progress', 'submit_work']);
  });
});

describe('what the screens get from the server', () => {
  const lookups = { directory: { person: () => ({ fullName: 'Collins Ogola', role: 'contractor_representative', organisationRole: 'contractor' }) } } as never;

  it('carries "recorded by" on a response, and nothing on an ordinary one', () => {
    const base = { id: 'r1', instructionId: 'i', projectId: 'p', kind: 'response' as const, body: 'Half done.', authorUserId: 'u', createdAt: '2026-11-23T11:00:00Z' };
    expect(toInstructionResponse(base, lookups).recorded).toBeUndefined();
    expect(toInstructionResponse({ ...base, recordedByName: 'Eng. Kariuki', recordedMethod: 'whatsapp', happenedAt: '2026-11-23T10:55:00Z' }, lookups).recorded).toEqual({ byName: 'Eng. Kariuki', method: 'whatsapp', happenedAt: '2026-11-23T10:55:00Z' });
  });

  it('carries "recorded by" on a history entry', () => {
    const entry = toAuditEntry({ at: '2026-11-23T10:20:00Z', action: 'instruction.acknowledged', actorUserId: 'u', from: 'issued', to: 'acknowledged', comment: null, via: 'recorded', recorded: { byName: 'Eng. Kariuki', method: 'phone_call', happenedAt: '2026-11-23T10:15:00Z' } }, 0, lookups);
    expect(entry.recorded).toEqual({ byName: 'Eng. Kariuki', method: 'phone_call', happenedAt: '2026-11-23T10:15:00Z' });
  });
});
