import { describe, expect, it } from 'vitest';

import { auditCsv, changesOf, humanizeAction, humanizeKind } from '@/lib/audit';
import type { ApiAuditEntry } from '@/types/api';

const entry = (over: Partial<ApiAuditEntry> = {}): ApiAuditEntry => ({
  id: 'a', occurredAt: '2026-11-16T10:00:00Z', actorUserId: 'u', actorName: 'Ann', action: 'user.updated', entityType: 'user', entityId: 'e',
  projectId: null, projectReference: null, projectName: null, previousValue: null, newValue: null, reason: null, requestId: 'r1', ...over,
});

describe('reading the audit trail', () => {
  it('turns action and record names into plain words', () => {
    expect(humanizeAction('user.system_role_granted')).toBe('User system role granted');
    expect(humanizeKind('site_visit')).toBe('site visit');
  });

  it('shows only the fields that changed', () => {
    expect(changesOf({ name: 'A', phone: '1' }, { name: 'B', phone: '1' })).toEqual([{ field: 'name', before: 'A', after: 'B' }]);
    expect(changesOf(null, { status: 'invited' })).toEqual([{ field: 'status', before: '', after: 'invited' }]);
    expect(changesOf({ role: 'x' }, null)).toEqual([{ field: 'role', before: 'x', after: '' }]);
    expect(changesOf(null, null)).toEqual([]);
    expect(changesOf('a', 'b')).toEqual([{ field: 'value', before: 'a', after: 'b' }]);
  });
});

describe('the CSV export', () => {
  it('has a header and one line per entry, with quotes and commas protected', () => {
    const csv = auditCsv([entry({ reason: 'He said "yes", then left', newValue: { a: 1 } })]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^When,Person,Action/);
    expect(lines[1]).toContain('"He said ""yes"", then left"');
    expect(lines[1]).toContain('"{""a"":1}"');
  });

  it('cannot run as a formula when opened in a spreadsheet', () => {
    const csv = auditCsv([entry({ actorName: '=HYPERLINK("http://evil")', reason: '+1+1' })]);
    expect(csv).not.toMatch(/,=HYPERLINK/);
    expect(csv).toContain(`'=HYPERLINK`);
    expect(csv).toContain(`'+1+1`);
  });

  it('says System when nobody did it', () => {
    expect(auditCsv([entry({ actorName: null })])).toContain(',System,');
  });
});
