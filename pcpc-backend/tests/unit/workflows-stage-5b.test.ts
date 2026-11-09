import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS } from '../../src/database/seeds/config/permissions.catalog.js';
import { MEETING_STATUSES, REVISION_STATUSES } from '../../src/shared/constants/database.js';
import { REVISION_WORKFLOW } from '../../src/features/documents/documents.workflow.js';
import { MEETING_WORKFLOW } from '../../src/features/meetings/meetings.workflow.js';
import { allowedTransitions, requiredPermission } from '../../src/shared/workflow/state-machine.js';

const catalog = new Set<string>(ALL_PERMISSIONS.map((permission) => permission.key));

describe('document revision workflow', () => {
  it('only uses real statuses and permissions, and starts under review', () => {
    expect(REVISION_WORKFLOW.initial).toBe('for_review');
    for (const to of allowedTransitions(REVISION_WORKFLOW, 'for_review')) {
      expect(REVISION_STATUSES).toContain(to);
      expect(catalog.has(requiredPermission(REVISION_WORKFLOW, 'for_review', to) ?? '')).toBe(true);
    }
  });

  it('cannot be decided twice and never un-approves by hand', () => {
    expect(allowedTransitions(REVISION_WORKFLOW, 'approved')).toEqual([]);
    expect(allowedTransitions(REVISION_WORKFLOW, 'rejected')).toEqual([]);
    expect(requiredPermission(REVISION_WORKFLOW, 'for_review', 'approved')).toBe('document:manage');
  });
});

describe('meeting workflow', () => {
  it('only uses real statuses and permissions', () => {
    for (const from of Object.keys(MEETING_WORKFLOW.transitions) as (typeof MEETING_STATUSES)[number][]) {
      for (const to of allowedTransitions(MEETING_WORKFLOW, from)) {
        expect(MEETING_STATUSES).toContain(to);
        expect(catalog.has(requiredPermission(MEETING_WORKFLOW, from, to) ?? '')).toBe(true);
      }
    }
  });

  it('must be held before minutes can be issued, and issued minutes are final', () => {
    expect(requiredPermission(MEETING_WORKFLOW, 'scheduled', 'minutes_issued')).toBeNull();
    expect(requiredPermission(MEETING_WORKFLOW, 'held', 'minutes_issued')).toBe('meeting:record');
    expect(allowedTransitions(MEETING_WORKFLOW, 'minutes_issued')).toEqual([]);
  });
});
