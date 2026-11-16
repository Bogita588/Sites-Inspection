import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS } from '../../src/database/seeds/config/permissions.catalog.js';
import { REVISION_STATUSES } from '../../src/shared/constants/database.js';
import { REVISION_WORKFLOW } from '../../src/features/documents/documents.workflow.js';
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
