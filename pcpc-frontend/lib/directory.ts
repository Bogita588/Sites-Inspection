/**
 * Lookups that turn the IDs the API sends into the names the screens show.
 *
 * Records carry plain IDs ("requestedBy": "01a1…"). Names live on the project's member list and
 * organisation list, which the app already loads. Nothing here calls the network.
 */

import { roleLabel } from '@/lib/format';
import type { OrganisationRole, ProjectDetail, ProjectMember, SessionUser } from '@/types/api';

export interface Person {
  userId: string;
  fullName: string;
  /** Human label, for example "Clerk of Works". */
  role: string;
  organisationRole: OrganisationRole;
  organisationName: string;
}

export interface Directory {
  members: ProjectMember[];
  /** Always returns someone, so a missing user can never break a screen. */
  person: (userId: string | null | undefined) => Person;
  organisationName: (projectOrganisationId: string | null | undefined) => string | undefined;
}

const UNKNOWN: Person = { userId: '', fullName: 'Unknown user', role: '', organisationRole: 'consultant', organisationName: '' };

export function buildDirectory(
  members: ProjectMember[],
  project: Pick<ProjectDetail, 'organisations'> | undefined,
  me?: SessionUser,
): Directory {
  const byUser = new Map<string, ProjectMember>();
  // A person can hold several roles. Keep their first active one, else any.
  for (const member of members) {
    const known = byUser.get(member.userId);
    if (!known || (known.status !== 'active' && member.status === 'active')) byUser.set(member.userId, member);
  }
  const orgById = new Map((project?.organisations ?? []).map((organisation) => [organisation.id, organisation.organisationName]));

  return {
    members,
    organisationName: (id) => (id ? orgById.get(id) : undefined),
    person(userId) {
      if (!userId) return UNKNOWN;
      const member = byUser.get(userId);
      if (member) {
        return {
          userId,
          fullName: member.fullName,
          role: roleLabel(member.role),
          organisationRole: member.organisationRole,
          organisationName: member.organisationName,
        };
      }
      // Someone who is not on the member list (for example an administrator) but is signed in.
      if (me && me.userId === userId) return { ...UNKNOWN, userId, fullName: me.fullName };
      return { ...UNKNOWN, userId };
    },
  };
}
