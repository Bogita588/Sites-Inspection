import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import { isUniqueViolation } from '../../shared/utils/db-errors.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { recordAudit } from '../audit-logs/index.js';
import { can } from '../authorization/index.js';
import * as repo from './projects.repository.js';
import type { AddMemberInput, AddOrganisationInput, CreateProjectInput } from './projects.validation.js';

export interface RequestMeta {
  requestId: string;
}

export async function createProject(actor: AuthContext, input: CreateProjectInput, meta: RequestMeta) {
  try {
    return await withTransaction(async (tx) => {
      const project = await repo.insertProject(input, tx);
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: 'project.created',
        entityType: 'project',
        entityId: project.id,
        projectId: project.id,
        newValue: { reference: project.reference, name: project.name },
        requestId: meta.requestId,
      });
      return publicRecord(project);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('A project with this reference already exists');
    throw error;
  }
}

/** Admins who can create projects see all of them; everyone else sees projects they belong to. */
export async function listProjects(actor: AuthContext) {
  const rows = (await can(actor.userId, 'project:create'))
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

  const projectOrganisation = await repo.findProjectOrganisation(input.projectOrganisationId);
  if (projectOrganisation?.projectId !== projectId) {
    throw new ValidationError('projectOrganisationId does not belong to this project');
  }
  const user = await repo.findUserOrganisation(input.userId);
  if (!user) throw new NotFoundError('User not found');
  // Invariant: a member must belong to the organisation they represent on the project.
  if (user.organisationId !== projectOrganisation.organisationId) {
    throw new ValidationError('The user does not belong to that project organisation');
  }
  const role = await repo.findProjectRoleByKey(input.roleKey);
  if (!role) throw new ValidationError(`Unknown project role "${input.roleKey}"`);
  const discipline = input.disciplineKey ? await repo.findDisciplineByKey(input.disciplineKey) : null;
  if (input.disciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.disciplineKey}"`);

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
