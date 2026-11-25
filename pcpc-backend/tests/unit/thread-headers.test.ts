import { describe, expect, it } from 'vitest';
import { threadHeaders } from '../../src/features/notifications/notifications.thread.js';

const base = { deliveryId: 'd1', projectId: 'p1', projectLabel: 'MF-55-25 Kilimani Primary', baseUrl: 'https://app.pleng.net', inspection: { id: 'v1', reference: 'SV-0007' } };

describe('how project emails are grouped in the reader\'s mail app', () => {
  it('per inspection: one fixed subject and one shared first message for the inspection', () => {
    expect(threadHeaders({ ...base, mode: 'inspection' })).toEqual({ subject: '[MF-55-25 Kilimani Primary] Inspection SV-0007', messageId: '<pcpc-d-d1@app.pleng.net>', inReplyTo: '<pcpc-v-v1@app.pleng.net>', references: ['<pcpc-v-v1@app.pleng.net>'] });
  });

  it('per inspection, an email about no inspection joins the project\'s thread', () => {
    expect(threadHeaders({ ...base, mode: 'inspection', inspection: null })).toMatchObject({ subject: '[MF-55-25 Kilimani Primary] Site Instruction Book', inReplyTo: '<pcpc-p-p1@app.pleng.net>' });
  });

  it('per project: every email of the project shares one subject and one first message, whatever the inspection', () => {
    const a = threadHeaders({ ...base, mode: 'project' });
    const b = threadHeaders({ ...base, mode: 'project', deliveryId: 'd2', inspection: null });
    expect(a.subject).toBe(b.subject);
    expect(a.inReplyTo).toBe(b.inReplyTo);
    expect(a.messageId).not.toBe(b.messageId);
  });

  it('separate: its own message, the usual subject, no thread', () => {
    expect(threadHeaders({ ...base, mode: 'separate' })).toEqual({ messageId: '<pcpc-d-d1@app.pleng.net>' });
  });

  it('copes with an address it cannot read', () => {
    expect(threadHeaders({ ...base, mode: 'project', baseUrl: 'not a url' }).messageId).toBe('<pcpc-d-d1@pleng.net>');
  });
});
