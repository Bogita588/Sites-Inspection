import { describe, expect, it } from 'vitest';
import {
  visibleVisibilities,
  type AccessProfile,
  type MembershipAccess,
} from '../../src/features/authorization/authorization.policy.js';

const member = (over: Partial<MembershipAccess>): MembershipAccess => ({
  projectId: 'A',
  roleKey: 'x',
  orgRole: 'consultant',
  permissions: new Set(['instruction:view']),
  ...over,
});
const profile = (memberships: MembershipAccess[], systemPermissions: string[] = []): AccessProfile => ({
  systemRoleKeys: [],
  systemPermissions: new Set(systemPermissions),
  memberships,
});

describe('visibleVisibilities', () => {
  it('lets consultants see everything, and the contractor and the client only their own audience plus "all parties"', () => {
    expect(visibleVisibilities(profile([member({ orgRole: 'consultant' })]), 'instruction:view', 'A').sort()).toEqual(['all_parties', 'client', 'contractor', 'internal']);
    expect(visibleVisibilities(profile([member({ orgRole: 'contractor' })]), 'instruction:view', 'A').sort()).toEqual(['all_parties', 'contractor']);
    expect(visibleVisibilities(profile([member({ orgRole: 'client' })]), 'instruction:view', 'A').sort()).toEqual(['all_parties', 'client']);
  });

  it('never shows the contractor a client-only record, or the client a contractor-only one', () => {
    expect(visibleVisibilities(profile([member({ orgRole: 'contractor' })]), 'instruction:view', 'A')).not.toContain('client');
    expect(visibleVisibilities(profile([member({ orgRole: 'client' })]), 'instruction:view', 'A')).not.toContain('contractor');
    for (const orgRole of ['contractor', 'client'] as const) {
      expect(visibleVisibilities(profile([member({ orgRole })]), 'instruction:view', 'A')).not.toContain('internal');
    }
  });

  it('returns nothing for another project or a permission the role lacks', () => {
    expect(visibleVisibilities(profile([member({})]), 'instruction:view', 'B')).toEqual([]);
    expect(visibleVisibilities(profile([member({})]), 'instruction:issue', 'A')).toEqual([]);
  });

  it('gives a system permission holder everything', () => {
    expect(visibleVisibilities(profile([], ['instruction:view']), 'instruction:view', 'A')).toHaveLength(4);
  });
});
