import { withTransaction } from '../../database/transaction.js';
import { RETIRED_PROJECT_ROLE_KEYS } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import { isUniqueViolation } from '../../shared/utils/db-errors.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { diffRecord } from '../../shared/utils/record-changes.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getAccessSummary } from '../authorization/index.js';
import * as repo from './projects.repository.js';
import type { AddMemberInput, AddOrganisationInput, ChangeManagerInput, CreateProjectInput, UpdateProjectInput } from './projects.validation.js';

/**
 * Where a note came from, as a key: the author's discipline when they have one ("architecture"), otherwise their role on the
 * project ("clerk_of_works", "contractor_representative"). Someone who is on no project (the system-wide main consultant) is
 * "main_consultant". It is worked out by the system, so it cannot be mislabelled.
 */
export async function memberSourceKey(projectId: string, userId: string): Promise<string> {
  const member = await repo.findMemberSource(projectId, userId);
  return member ? (member.disciplineKey ?? member.roleKey) : 'main_consultant';
}

/** Whether the project has a clerk of works. Without one, the project manager verifies completed work directly. */
export const projectHasClerkOfWorks = (projectId: string): Promise<boolean> => repo.hasActiveClerkOfWorks(projectId);

export interface RequestMeta {
  requestId: string;
}

export async function createProject(actor: AuthContext, input: CreateProjectInput, meta: RequestMeta) {
  // An administrator creates an empty workspace and adds people afterwards. A project manager (who holds the
  // permission through a project role) is placed on the project they create, with their own organisation as consultant,
  // so they can see and run it straight away.
  const bySystemRole = (await getAccessSummary(actor.userId)).systemPermissions.includes('project:create');
  const creator = bySystemRole ? null : await repo.findUserOrganisation(actor.userId);
  const managerRole = bySystemRole ? null : await repo.findProjectRoleByKey('project_manager');
  if (!bySystemRole && (!creator || !managerRole)) throw new ValidationError('Your account has no organisation or the project manager role is not set up');

  try {
    return await withTransaction(async (tx) => {
      // The reference is generated, never typed. The sequence only ever moves forward, so two people can never get the same one.
      const project = await repo.insertProject({ ...input, reference: await repo.nextProjectReference(tx) }, tx);
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: 'project.created',
        entityType: 'project',
        entityId: project.id,
        projectId: project.id,
        newValue: { reference: project.reference, name: project.name },
        requestId: meta.requestId,
      });
      if (creator && managerRole) {
        const projectOrganisation = await repo.insertProjectOrganisation({ projectId: project.id, organisationId: creator.organisationId, projectRole: 'consultant' }, tx);
        if (!projectOrganisation) throw new ConflictError('Could not attach your organisation to the new project');
        await repo.insertMember({ projectId: project.id, userId: actor.userId, roleId: managerRole.id, projectOrganisationId: projectOrganisation.id, disciplineId: null }, tx);
        await recordAudit(tx, {
          actorUserId: actor.userId,
          action: 'project.member_added',
          entityType: 'project',
          entityId: project.id,
          projectId: project.id,
          newValue: { userId: actor.userId, role: 'project_manager', reason: 'creator of the project' },
          requestId: meta.requestId,
        });
      }
      return publicRecord(project);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('The project could not be created because its reference is already in use. Try again.');
    throw error;
  }
}

/** Anyone holding project:view as a SYSTEM permission (administrator, main consultant) sees every project; everyone else sees the projects they belong to. */
export async function listProjects(actor: AuthContext) {
  const rows = (await can(actor.userId, 'project:view'))
    ? await repo.listAllProjects()
    : await repo.listProjectsForMember(actor.userId);
  return rows.map(publicRecord);
}

export async function getProject(projectId: string) {
  const project = await repo.findProjectById(projectId);
  if (!project) throw new NotFoundError('Project not found');
  return {
    ...publicRecord(project),
    organisations: await repo.listProjectOrganisations(projectId),
  };
}

export async function addOrganisation(
  actor: AuthContext,
  projectId: string,
  input: AddOrganisationInput,
  meta: RequestMeta,
) {
  if (!(await repo.findProjectById(projectId))) throw new NotFoundError('Project not found');
  if (!(await repo.findOrganisation(input.organisationId))) throw new NotFoundError('Organisation not found');

  return withTransaction(async (tx) => {
    const row = await repo.insertProjectOrganisation({ projectId, ...input }, tx);
    if (!row) throw new ConflictError('This organisation already has that role on the project');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'project.organisation_added',
      entityType: 'project',
      entityId: projectId,
      projectId,
      newValue: { organisationId: input.organisationId, projectRole: input.projectRole },
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}

export async function addMember(actor: AuthContext, projectId: string, input: AddMemberInput, meta: RequestMeta) {
  if (!(await repo.findProjectById(projectId))) throw new NotFoundError('Project not found');
  // The per-project main consultant no longer exists: the main consultant is one system-wide role.
  if ((RETIRED_PROJECT_ROLE_KEYS as readonly string[]).includes(input.roleKey)) throw new ValidationError('This role is no longer used');

  const projectOrganisation = await repo.findProjectOrganisation(input.projectOrganisationId);
  if (projectOrganisation?.projectId !== projectId) {
    throw new ValidationError('projectOrganisationId does not belong to this project');
  }
  const user = await repo.findUserOrganisation(input.userId);
  if (!user) throw new NotFoundError('User not found');
  // The clerk of works is PLENG's person on the client's side: they work for PLENG, and are placed under the CLIENT's organisation on
  // the project so they see what the client sees. Every other member belongs to the organisation they represent.
  if (input.roleKey === 'clerk_of_works') {
    if (projectOrganisation.projectRole !== 'client') throw new ValidationError('The clerk of works is placed under the client\'s organisation on the project');
    if (user.organisationId !== projectOrganisation.organisationId && user.organisationType !== 'pleng') {
      throw new ValidationError('The clerk of works works for PLENG or for the client');
    }
  } else if (user.organisationId !== projectOrganisation.organisationId) {
    throw new ValidationError('The user does not belong to that project organisation');
  }
  const role = await repo.findProjectRoleByKey(input.roleKey);
  if (!role) throw new ValidationError(`Unknown project role "${input.roleKey}"`);
  const discipline = input.disciplineKey ? await repo.findDisciplineByKey(input.disciplineKey) : null;
  if (input.disciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.disciplineKey}"`);
  if (discipline && !discipline.isActive) throw new ValidationError('This discipline is no longer used');

  return withTransaction(async (tx) => {
    const member = await repo.insertMember(
      {
        projectId,
        userId: input.userId,
        roleId: role.id,
        projectOrganisationId: input.projectOrganisationId,
        disciplineId: discipline?.id ?? null,
      },
      tx,
    );
    if (!member) throw new ConflictError('The user already has that role on this project');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'project.member_added',
      entityType: 'project',
      entityId: projectId,
      projectId,
      newValue: { userId: input.userId, role: input.roleKey },
      requestId: meta.requestId,
    });
    return publicRecord(member);
  });
}

export function listMembers(projectId: string) {
  return repo.listMembers(projectId);
}

/** Ends a membership. The person immediately loses access to the project; the record stays as history. */
export async function endMember(actor: AuthContext, projectId: string, memberId: string, meta: RequestMeta) {
  const member = await repo.findMember(projectId, memberId);
  if (!member) throw new NotFoundError('Member not found');
  if (member.status !== 'active') throw new ConflictError('This membership has already ended');
  // Only the project manager (or an administrator) edits the parties, so a project with nobody in that seat could not be set up
  // or corrected by anyone but an administrator. It always keeps at least one.
  const managers = await repo.activeManagerMemberIds(projectId);
  if (managers.length === 1 && managers[0] === memberId) {
    throw new ConflictError('A project must keep at least one project manager. Add another project manager before removing this one.');
  }
  return withTransaction(async (tx) => {
    const ended = await repo.endMember(projectId, memberId, tx);
    if (!ended) throw new ConflictError('This membership has already ended');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'project.member_removed',
      entityType: 'project',
      entityId: projectId,
      projectId,
      previousValue: { userId: member.userId, status: 'active' },
      newValue: { userId: member.userId, status: 'ended' },
      requestId: meta.requestId,
    });
    return publicRecord(ended);
  });
}

/**
 * Changes a project's details. Only the project manager may (an administrator keeps an audited override for support). The reference
 * never changes. Every change is a new version with its before and after in the history; a stale version is refused.
 */
export async function updateProject(actor: AuthContext, projectId: string, input: UpdateProjectInput, meta: RequestMeta) {
  const current = await repo.findProjectById(projectId);
  if (!current) throw new NotFoundError('Project not found');

  const { expectedVersion, reason, ...fields } = input;
  const { changes, previous, next } = diffRecord(current, fields);
  if (Object.keys(changes).length === 0) return publicRecord(current);

  const start = 'plannedStartDate' in changes ? (changes['plannedStartDate'] as string | null) : current.plannedStartDate;
  const end = 'plannedEndDate' in changes ? (changes['plannedEndDate'] as string | null) : current.plannedEndDate;
  if (start && end && end < start) throw new ValidationError('The planned end date cannot be before the planned start date');

  return withTransaction(async (tx) => {
    const row = await repo.updateProject(projectId, expectedVersion, changes as Parameters<typeof repo.updateProject>[2], tx);
    if (!row) throw new ConflictError('The project was changed by someone else. Reload and try again.');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'project.updated',
      entityType: 'project',
      entityId: projectId,
      projectId,
      previousValue: { version: current.version, ...previous },
      newValue: { version: row.version, ...next },
      reason: reason ?? null,
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}

/**
 * The administrator puts someone else in charge of a project, for example when the project manager is on leave or has left. The
 * new project manager must already be on the project as a PLENG consultant. The previous one stays on it as an ordinary
 * consultant, so no history or access is lost, and the project is never without a project manager.
 */
export async function changeProjectManager(actor: AuthContext, projectId: string, input: ChangeManagerInput, meta: RequestMeta) {
  if (!(await repo.findProjectById(projectId))) throw new NotFoundError('Project not found');
  const members = (await repo.listMembers(projectId)).filter((member) => member.status === 'active');
  const target = members.find((member) => member.userId === input.userId);
  if (!target) throw new ValidationError('Choose someone who is on this project');
  if (target.role !== 'consultant' && target.role !== 'project_manager') throw new ValidationError('The project manager is chosen from the consultants on the project');
  const managers = members.filter((member) => member.role === 'project_manager');
  if (managers.length === 1 && managers[0]!.userId === input.userId) throw new ConflictError('This person is already the project manager');
  const [managerRole, consultantRole] = await Promise.all([repo.findProjectRoleByKey('project_manager'), repo.findProjectRoleByKey('consultant')]);
  if (!managerRole || !consultantRole) throw new ValidationError('The project roles are not set up');

  return withTransaction(async (tx) => {
    for (const previous of managers) if (previous.userId !== input.userId) await repo.setMemberRole(previous.id, consultantRole.id, tx);
    if (target.role !== 'project_manager') await repo.setMemberRole(target.id, managerRole.id, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'project.manager_changed',
      entityType: 'project',
      entityId: projectId,
      projectId,
      previousValue: { managers: managers.map((member) => member.userId) },
      newValue: { manager: input.userId },
      reason: input.reason,
      requestId: meta.requestId,
    });
    return listMembers(projectId);
  });
}
