import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS } from '../../src/database/seeds/config/permissions.catalog.js';
import { DEFECT_STATUSES } from '../../src/shared/constants/database.js';
import { DEFECT_WORKFLOW } from '../../src/features/defects/defects.workflow.js';
import { allowedTransitions, requiredPermission } from '../../src/shared/workflow/state-machine.js';

const catalog = new Set<string>(ALL_PERMISSIONS.map((permission) => permission.key));
type Status = (typeof DEFECT_STATUSES)[number];

describe('defect workflow', () => {
  it('only uses real statuses and real permissions', () => {
    for (const from of Object.keys(DEFECT_WORKFLOW.transitions) as Status[]) {
      expect(DEFECT_STATUSES).toContain(from);
      for (const to of allowedTransitions(DEFECT_WORKFLOW, from)) {
        expect(DEFECT_STATUSES).toContain(to);
        const permission = requiredPermission(DEFECT_WORKFLOW, from, to);
        expect(permission && catalog.has(permission), `${from} -> ${to}`).toBe(true);
      }
    }
  });

  it('starts open and follows open -> assigned -> in progress -> submitted -> closed', () => {
    expect(DEFECT_WORKFLOW.initial).toBe('open');
    expect(requiredPermission(DEFECT_WORKFLOW, 'open', 'assigned')).toBe('defect:assign');
    expect(requiredPermission(DEFECT_WORKFLOW, 'assigned', 'in_progress')).toBe('defect:respond');
    expect(requiredPermission(DEFECT_WORKFLOW, 'in_progress', 'submitted_for_verification')).toBe('defect:respond');
    expect(requiredPermission(DEFECT_WORKFLOW, 'submitted_for_verification', 'closed')).toBe('defect:verify');
  });

  it('never lets evidence submission or work in progress close a defect', () => {
    expect(requiredPermission(DEFECT_WORKFLOW, 'in_progress', 'closed')).toBeNull();
    expect(requiredPermission(DEFECT_WORKFLOW, 'assigned', 'closed')).toBeNull();
    expect(requiredPermission(DEFECT_WORKFLOW, 'open', 'closed')).toBeNull();
  });

  it('reopens only from closed, and only a verifier can do it', () => {
    expect(requiredPermission(DEFECT_WORKFLOW, 'closed', 'reopened')).toBe('defect:verify');
    expect(requiredPermission(DEFECT_WORKFLOW, 'in_progress', 'reopened')).toBeNull();
  });
});
