'use client';

/**
 * The signed-in person, in the shape the inspection screens expect.
 *
 * The AI Studio prototype let you switch between made-up users. Here there is exactly one
 * person: whoever is signed in. Permissions come from their real session, role on this project.
 */

import { useMemo } from 'react';

import { roleLabel } from '@/lib/format';
import { membershipsFor, portalForProject, type Portal } from '@/lib/portal';
import { useSession } from '@/lib/session';
import type { Session } from '@/types/api';

export interface Persona {
  session: Session;
  portal: Portal;
  /** Full name. */
  name: string;
  /** For example "Clerk of Works". */
  roleTitle: string;
}

export function buildPersona(session: Session, projectId: string | undefined): Persona {
  const membership = membershipsFor(session, projectId)[0];
  const admin = session.access.systemRoles.length > 0;
  return {
    session,
    portal: portalForProject(session, projectId),
    name: session.user.fullName,
    roleTitle: membership ? roleLabel(membership.role) : admin ? 'Administrator' : '',
  };
}

/** `null` until someone is signed in (screens are only rendered inside the signed-in area). */
export function usePersona(projectId: string | undefined): Persona | null {
  const { session } = useSession();
  return useMemo(() => (session ? buildPersona(session, projectId) : null), [session, projectId]);
}
