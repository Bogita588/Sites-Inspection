import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS } from '../../src/database/seeds/config/permissions.catalog.js';
import { INSTRUCTION_STATUSES, SITE_VISIT_STATUSES } from '../../src/shared/constants/database.js';
import { INSTRUCTION_WORKFLOW } from '../../src/features/site-instructions/site-instructions.workflow.js';
import { SITE_VISIT_WORKFLOW } from '../../src/features/site-visits/site-visits.workflow.js';
import { allowedTransitions, requiredPermission } from '../../src/shared/workflow/state-machine.js';

const catalog = new Set<string>(ALL_PERMISSIONS.map((permission) => permission.key));

describe('instruction workflow', () => {
  it('only uses real statuses and real permissions', () => {
    for (const from of Object.keys(INSTRUCTION_WORKFLOW.transitions)) {
      expect(INSTRUCTION_STATUSES).toContain(from);
      for (const to of allowedTransitions(INSTRUCTION_WORKFLOW, from as (typeof INSTRUCTION_STATUSES)[number])) {
        expect(INSTRUCTION_STATUSES).toContain(to);
        const permission = requiredPermission(INSTRUCTION_WORKFLOW, from as (typeof INSTRUCTION_STATUSES)[number], to);
        expect(permission && catalog.has(permission), `${from} -> ${to}`).toBe(true);
      }
    }
  });

  it('starts as a draft and cannot leave withdrawn', () => {
    expect(INSTRUCTION_WORKFLOW.initial).toBe('draft');
    expect(allowedTransitions(INSTRUCTION_WORKFLOW, 'withdrawn')).toEqual([]);
  });

  it('never lets evidence submission complete an instruction', () => {
    expect(requiredPermission(INSTRUCTION_WORKFLOW, 'in_progress', 'completed')).toBeNull();
    expect(requiredPermission(INSTRUCTION_WORKFLOW, 'submitted_for_verification', 'completed')).toBe('instruction:verify');
  });

  it('keeps issuing a consultant action and responding a contractor action', () => {
    expect(requiredPermission(INSTRUCTION_WORKFLOW, 'draft', 'issued')).toBe('instruction:issue');
    expect(requiredPermission(INSTRUCTION_WORKFLOW, 'issued', 'acknowledged')).toBe('instruction:acknowledge');
    expect(requiredPermission(INSTRUCTION_WORKFLOW, 'acknowledged', 'in_progress')).toBe('instruction:respond');
  });

  it('does not treat acknowledgement as completion', () => {
    expect(requiredPermission(INSTRUCTION_WORKFLOW, 'acknowledged', 'completed')).toBeNull();
  });
});

describe('site visit workflow', () => {
  it('only uses real statuses and real permissions', () => {
    for (const from of Object.keys(SITE_VISIT_WORKFLOW.transitions)) {
      for (const to of allowedTransitions(SITE_VISIT_WORKFLOW, from as (typeof SITE_VISIT_STATUSES)[number])) {
        expect(SITE_VISIT_STATUSES).toContain(to);
        const permission = requiredPermission(SITE_VISIT_WORKFLOW, from as (typeof SITE_VISIT_STATUSES)[number], to);
        expect(permission && catalog.has(permission)).toBe(true);
      }
    }
  });

  it('lets only the project manager close an open inspection, and nothing can be requested, approved or reopened', () => {
    expect(requiredPermission(SITE_VISIT_WORKFLOW, 'open', 'closed')).toBe('sim_page:close');
    expect(requiredPermission(SITE_VISIT_WORKFLOW, 'closed', 'open')).toBeNull();
    expect(requiredPermission(SITE_VISIT_WORKFLOW, 'requested', 'approved')).toBeNull();
    expect(requiredPermission(SITE_VISIT_WORKFLOW, 'open', 'cancelled')).toBeNull();
  });
});
