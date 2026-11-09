/** Shapes returned by the PCPC API (`/api/v1`). Kept in step with the backend by hand. */

export interface ApiErrorDetail {
  field?: string;
  message?: string;
}

export interface SessionUser {
  userId: string;
  organisationId: string;
  email: string;
  fullName: string;
}

export type OrganisationRole = 'consultant' | 'contractor' | 'client';

export interface Membership {
  projectId: string;
  /** Role key, for example `consultant` or `clerk_of_works`. */
  role: string;
  organisationRole: OrganisationRole;
  permissions: string[];
}

export interface AccessSummary {
  systemRoles: string[];
  systemPermissions: string[];
  memberships: Membership[];
}

/** `GET /auth/me` */
export interface Session {
  user: SessionUser;
  access: AccessSummary;
}

export type ProjectPhase = 'scoping' | 'design' | 'tendering' | 'implementation' | 'completion';
export type ProjectStatus = 'active' | 'on_hold' | 'completed' | 'archived';

export interface Project {
  id: string;
  reference: string;
  name: string;
  description: string | null;
  locationText: string | null;
  lifecyclePhase: ProjectPhase;
  status: ProjectStatus;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  createdAt: string;
  version: number;
}

export interface ProjectOrganisation {
  id: string;
  organisationId: string;
  organisationName: string;
  projectRole: OrganisationRole;
}

export interface ProjectDetail extends Project {
  organisations: ProjectOrganisation[];
}

export interface ProjectMember {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  role: string;
  organisationName: string;
  organisationRole: OrganisationRole;
  status: 'active' | 'ended';
}
