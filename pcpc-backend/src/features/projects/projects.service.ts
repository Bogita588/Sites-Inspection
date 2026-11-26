import { withTransaction } from '../../database/transaction.js';
import { RETIRED_PROJECT_ROLE_KEYS, type ProjectOrganisationRole } from '../../shared/constants/database.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import { isUniqueViolation } from '../../shared/utils/db-errors.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { slugify } from '../../shared/utils/slug.js';
import { diffRecord } from '../../shared/utils/record-changes.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getAccessSummary } from '../authorization/index.js';
import { issueUserToken, sendAccountEmail } from '../auth/index.js';
import { insertInvitedUser } from '../users/index.js';
import * as repo from './projects.repository.js';
import type { AddSitePersonInput, EmailSwitchInput, AddMemberInput, AddTeamInput, AddOrganisationInput, AlertSwitchInput, ChangeManagerInput, CreateProjectInput, UpdateProjectInput } from './projects.validation.js';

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

/** Today's date where PLENG works (Kenya), as YYYY-MM-DD. */
export const todayInNairobi = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date());

export interface RequestMeta {
  requestId: string;
}

/** The first free address for a name: the name itself, then name-2, name-3. Looks at the addresses projects used to have too. */
async function freeSlug(name: string, exceptProjectId: string | null, tx: Parameters<typeof repo.slugTaken>[2]): Promise<string> {
  const base = slugify(name);
  for (let n = 1; n < 1000; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (!(await repo.slugTaken(candidate, exceptProjectId, tx))) return candidate;
  }
  throw new ConflictError('This project name is too like an existing one. Change the name a little.');
}

/**
 * Whether this person may see a project's budget: the platform roles (ICT administrator, Project Lead) and PLENG's consultants on that
 * project. Contractors and clients never do, whatever else they can see of the project.
 */
type Viewer = Awaited<ReturnType<typeof getAccessSummary>>;
const viewerOf = (actor: AuthContext): Promise<Viewer> => getAccessSummary(actor.userId);
function canSeeBudget(viewer: Viewer, projectId: string): boolean {
  if (viewer.systemPermissions.includes('project:view')) return true;
  return viewer.memberships.some((membership) => membership.projectId === projectId && membership.organisationRole === 'consultant');
}
/** A project as sent to a person: without the budget when they may not see it. */
function shapeProject<T extends { id: string }>(row: T, viewer: Viewer): Omit<T, 'deletedAt'> {
  const record = publicRecord(row);
  if (canSeeBudget(viewer, row.id)) return record;
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'budget')) as Omit<T, 'deletedAt'>;
}

/**
 * Creates a project from the company's project list. Only the ICT administrator and the Project Lead may (a platform permission, so it
 * cannot come from being a consultant on some project). The Project ID is typed, not generated. The client organisation and the project
 * manager are attached in the same transaction; the manager's own organisation joins as the consultant, and the manager then builds the team.
 */
export async function createProject(actor: AuthContext, input: CreateProjectInput, meta: RequestMeta) {
  const { clientOrganisationId, contractorOrganisationId, projectManagerUserId, budget, ...fields } = input;

  if (await repo.referenceTaken(input.reference)) throw new ConflictError(`The Project ID ${input.reference} is already used by another project`);
  const client = await repo.findOrganisation(clientOrganisationId);
  if (!client) throw new NotFoundError('Client organisation not found');
  if (client.type !== 'client') throw new ValidationError('Choose a client organisation. Contractors and PLENG cannot be the client.');
  const contractor = contractorOrganisationId ? await repo.findOrganisation(contractorOrganisationId) : null;
  if (contractorOrganisationId) {
    if (!contractor) throw new NotFoundError('Contractor organisation not found');
    if (contractor.type !== 'contractor') throw new ValidationError('Choose a contractor organisation. Clients and PLENG cannot be the contractor.');
  }
  const manager = await repo.findUserOrganisation(projectManagerUserId);
  if (!manager) throw new NotFoundError('Project manager not found');
  if (manager.status === 'disabled') throw new ValidationError('That person\'s account is disabled');
  if (manager.organisationType !== 'pleng') throw new ValidationError('The project manager must be a PLENG consultant');
  const managerRole = await repo.findProjectRoleByKey('project_manager');
  if (!managerRole) throw new ValidationError('The project manager role is not set up');

  try {
    return await withTransaction(async (tx) => {
      const project = await repo.insertProject(
        { ...fields, budget: budget === undefined ? null : budget.toFixed(2), slug: await freeSlug(input.name, null, tx) },
        tx,
      );
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: 'project.created',
        entityType: 'project',
        entityId: project.id,
        projectId: project.id,
        newValue: { reference: project.reference, name: project.name, client: client.name, projectManager: manager.fullName },
        requestId: meta.requestId,
      });
      await repo.insertFirstPhase({ projectId: project.id, toPhase: project.lifecyclePhase, effectiveDate: todayInNairobi(), changedBy: actor.userId }, tx);
      const clientOrganisation = await repo.insertProjectOrganisation({ projectId: project.id, organisationId: client.id, projectRole: 'client' }, tx);
      if (!clientOrganisation) throw new ConflictError('The project was not created because the client could not be added. Try again.');
      await recordAudit(tx, {
        actorUserId: actor.userId, action: 'project.organisation_added', entityType: 'project', entityId: project.id, projectId: project.id,
        newValue: { organisationId: client.id, projectRole: 'client' }, requestId: meta.requestId,
      });
      if (contractor) {
        const contractorLink = await repo.insertProjectOrganisation({ projectId: project.id, organisationId: contractor.id, projectRole: 'contractor' }, tx);
        if (!contractorLink) throw new ConflictError('The project was not created because the contractor could not be added. Try again.');
        await recordAudit(tx, {
          actorUserId: actor.userId, action: 'project.organisation_added', entityType: 'project', entityId: project.id, projectId: project.id,
          newValue: { organisationId: contractor.id, projectRole: 'contractor' }, requestId: meta.requestId,
        });
      }
      const consultantOrganisation = await repo.insertProjectOrganisation({ projectId: project.id, organisationId: manager.organisationId, projectRole: 'consultant' }, tx);
      if (!consultantOrganisation) throw new ConflictError('The project was not created because the project manager could not be added. Try again.');
      await repo.insertMember({ projectId: project.id, userId: manager.id, roleId: managerRole.id, projectOrganisationId: consultantOrganisation.id, disciplineId: null }, tx);
      await recordAudit(tx, {
        actorUserId: actor.userId, action: 'project.member_added', entityType: 'project', entityId: project.id, projectId: project.id,
        newValue: { userId: manager.id, role: 'project_manager', reason: 'chosen when the project was created' }, requestId: meta.requestId,
      });
      return publicRecord(project);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError(`The Project ID ${input.reference} is already used by another project`);
    throw error;
  }
}

/** Anyone holding project:view as a SYSTEM permission (administrator, main consultant) sees every project; everyone else sees the projects they belong to. */
export async function listProjects(actor: AuthContext) {
  const rows = (await can(actor.userId, 'project:view'))
    ? await repo.listAllProjects()
    : await repo.listProjectsForMember(actor.userId);
  const viewer = await viewerOf(actor);
  return rows.map((row) => shapeProject(row, viewer));
}

export async function getProject(actor: AuthContext, projectId: string) {
  const project = await repo.findProjectById(projectId);
  if (!project) throw new NotFoundError('Project not found');
  return {
    ...shapeProject(project, await viewerOf(actor)),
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
  // A beneficiary representative belongs to a beneficiary organisation, and only they do: a beneficiary is not the client.
  if (input.roleKey === 'beneficiary_representative' && projectOrganisation.projectRole !== 'beneficiary') {
    throw new ValidationError('A beneficiary representative belongs to a beneficiary organisation on the project');
  }
  if (projectOrganisation.projectRole === 'beneficiary' && input.roleKey !== 'beneficiary_representative') {
    throw new ValidationError('Only a beneficiary representative can belong to a beneficiary organisation');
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

/** The role an organisation takes on a project, from what kind of organisation it is. "Other" has to be chosen. */
const PROJECT_ROLE_BY_ORGANISATION_TYPE: Record<string, ProjectOrganisationRole | undefined> = {
  pleng: 'consultant',
  client: 'client',
  contractor: 'contractor',
};

/**
 * Puts several people on a project at once. Each person's organisation joins the project by itself (its role comes from its kind), and
 * the clerk of works is placed under the client's organisation. People already on the project are left alone and reported back.
 * It is all or nothing: if anything is wrong, nobody is added.
 */
export async function addTeam(actor: AuthContext, projectId: string, input: AddTeamInput, meta: RequestMeta) {
  if (!(await repo.findProjectById(projectId))) throw new NotFoundError('Project not found');

  const seen = new Set<string>();
  for (const person of input.people) {
    if (seen.has(person.userId)) throw new ValidationError('A person is listed twice');
    seen.add(person.userId);
  }

  const people: { entry: AddTeamInput['people'][number]; user: NonNullable<Awaited<ReturnType<typeof repo.findUserOrganisation>>>; roleId: string; disciplineId: string | null }[] = [];
  for (const entry of input.people) {
    const user = await repo.findUserOrganisation(entry.userId);
    if (!user) throw new NotFoundError('A person in the list was not found');
    if (user.status === 'disabled') throw new ValidationError(`${user.fullName} is disabled and cannot be added`);
    const role = await repo.findProjectRoleByKey(entry.roleKey);
    if (!role) throw new ValidationError(`Unknown project role "${entry.roleKey}"`);
    const discipline = entry.disciplineKey ? await repo.findDisciplineByKey(entry.disciplineKey) : null;
    if (entry.disciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${entry.disciplineKey}"`);
    if (discipline && !discipline.isActive) throw new ValidationError('This discipline is no longer used');
    people.push({ entry, user, roleId: role.id, disciplineId: discipline?.id ?? user.primaryDisciplineId ?? null });
  }

  // The role each organisation takes on this project.
  const organisationRoleFor = (user: { organisationId: string; organisationName: string; organisationType: string }, roleKey: string): ProjectOrganisationRole => {
    // A beneficiary representative's organisation is always a beneficiary on the project, whatever its kind; PLENG and contractors cannot be one.
    if (roleKey === 'beneficiary_representative') {
      if (user.organisationType === 'pleng' || user.organisationType === 'contractor') {
        throw new ValidationError(`${user.organisationName} cannot be a beneficiary: choose the beneficiary's own organisation (kind Other)`);
      }
      return 'beneficiary';
    }
    const chosen = input.organisationRoles?.[user.organisationId];
    const fromKind = PROJECT_ROLE_BY_ORGANISATION_TYPE[user.organisationType];
    const role = fromKind ?? chosen;
    if (!role) throw new ValidationError(`Choose the role of ${user.organisationName} on this project (client, contractor, consultant or beneficiary)`);
    return role;
  };

  return withTransaction(async (tx) => {
    const alreadyOn = await repo.activeMemberUserIds(projectId, tx);
    const added: { userId: string; fullName: string; roleKey: string; memberId: string }[] = [];
    const skipped: { userId: string; fullName: string; reason: string }[] = [];
    const organisationsAdded: { organisationId: string; organisationName: string; projectRole: string }[] = [];

    const projectOrganisationFor = async (organisationId: string, organisationName: string, projectRole: ProjectOrganisationRole) => {
      const existing = await repo.findProjectOrganisationByRole(projectId, organisationId, projectRole, tx);
      if (existing) return existing;
      const row = await repo.insertProjectOrganisation({ projectId, organisationId, projectRole }, tx);
      if (!row) throw new ConflictError('The organisation could not be added to the project');
      organisationsAdded.push({ organisationId, organisationName, projectRole });
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: 'project.organisation_added',
        entityType: 'project',
        entityId: projectId,
        projectId,
        newValue: { organisationId, projectRole },
        requestId: meta.requestId,
      });
      return row;
    };

    // People first, so the client's organisation exists before the clerk of works is placed under it.
    const ordered = [...people.filter((p) => p.entry.roleKey !== 'clerk_of_works'), ...people.filter((p) => p.entry.roleKey === 'clerk_of_works')];
    for (const { entry, user, roleId, disciplineId } of ordered) {
      if (alreadyOn.has(entry.userId)) {
        skipped.push({ userId: entry.userId, fullName: user.fullName, reason: 'Already on this project' });
        continue;
      }
      let placement;
      if (entry.roleKey === 'clerk_of_works') {
        // The clerk of works works for PLENG (or the client) and sits under the client's organisation on the project.
        if (user.organisationType !== 'pleng' && user.organisationType !== 'client') throw new ValidationError('The clerk of works works for PLENG or for the client');
        const client = (await repo.listProjectOrganisations(projectId, tx)).find((o) => o.projectRole === 'client');
        if (!client) throw new ValidationError('Add the client organisation first (tick someone from the client, or add the organisation), then the clerk of works');
        placement = await repo.findProjectOrganisation(client.id, tx);
      } else {
        placement = await projectOrganisationFor(user.organisationId, user.organisationName, organisationRoleFor(user, entry.roleKey));
      }
      if (!placement) throw new ConflictError('The organisation could not be found on the project');
      const member = await repo.insertMember({ projectId, userId: entry.userId, roleId, projectOrganisationId: placement.id, disciplineId }, tx);
      if (!member) {
        skipped.push({ userId: entry.userId, fullName: user.fullName, reason: 'Was on this project before in this role: end-dated membership stays as history' });
        continue;
      }
      alreadyOn.add(entry.userId);
      added.push({ userId: entry.userId, fullName: user.fullName, roleKey: entry.roleKey, memberId: member.id });
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: 'project.member_added',
        entityType: 'project',
        entityId: projectId,
        projectId,
        newValue: { userId: entry.userId, role: entry.roleKey },
        requestId: meta.requestId,
      });
    }
    return { added, skipped, organisationsAdded };
  });
}

export function listMembers(projectId: string) {
  return repo.listMembers(projectId);
}

/**
 * A fresh invitation for a person added on site who has not yet set their password, because the first link is shown once and cannot be read back.
 * The old link stops working. The same people may do it as may add them: the project manager and the Project Lead for any outside representative,
 * the clerk of works for a contractor's representative.
 */
export async function renewSitePersonInvite(actor: AuthContext, projectId: string, memberId: string, meta: RequestMeta) {
  const member = await repo.findMemberAccount(projectId, memberId);
  if (!member || member.memberStatus !== 'active') throw new NotFoundError('Member not found');
  if (!OUTSIDE_ROLES.includes(member.roleKey) && member.roleKey !== 'clerk_of_works' && member.roleKey !== 'consultant') throw new ForbiddenError('Only a person added on site has an invitation here');
  const everyKind = await can(actor.userId, 'project:edit', { projectId });
  if (!everyKind && member.roleKey !== 'contractor_representative') throw new ForbiddenError('You may only renew a contractor\'s representative\'s invitation');
  if (member.userStatus !== 'invited') throw new ConflictError('This person has already set their password and can sign in');
  const invite = await withTransaction(async (tx) => {
    const token = await issueUserToken(member.userId, 'invite', actor.userId, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'user.invite_resent', entityType: 'user', entityId: member.userId, projectId, requestId: meta.requestId });
    return token;
  });
  const emailed = await sendAccountEmail({ kind: 'invite', email: member.email, fullName: member.fullName, token: invite.token, expiresAt: invite.expiresAt });
  return { userId: member.userId, memberId, fullName: member.fullName, roleKey: member.roleKey, invite: { token: invite.token, expiresAt: invite.expiresAt, emailed } };
}

const OUTSIDE_ROLES = ['contractor_representative', 'client_representative', 'beneficiary_representative'];

/**
 * Sets whether an outside representative receives their own email about instructions (with their own link) or is only copied on a colleague's.
 * It is for the contractor's, the client's and the beneficiary's representatives; PLENG's own people are always copied.
 */
export async function setEmailDelivery(actor: AuthContext, projectId: string, memberId: string, mode: string, meta: RequestMeta) {
  const member = await repo.findMember(projectId, memberId);
  if (!member || member.status !== 'active') throw new NotFoundError('Member not found');
  const roleKey = await repo.roleKeyOf(member.roleId);
  if (!roleKey || !OUTSIDE_ROLES.includes(roleKey)) throw new ConflictError('Only the contractor, client and beneficiary representatives can be set to copy only.');
  if (member.emailDelivery === mode) return { id: memberId, emailDelivery: mode };
  return withTransaction(async (tx) => {
    await repo.setEmailDelivery(projectId, memberId, mode, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'project.member_email_delivery_changed', entityType: 'project', entityId: projectId, projectId, previousValue: { userId: member.userId, emailDelivery: member.emailDelivery }, newValue: { userId: member.userId, emailDelivery: mode }, requestId: meta.requestId });
    return { id: memberId, emailDelivery: mode };
  });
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
 * Changes a project's details. Only the ICT administrator and the Project Lead may (the route requires project:edit). The reference
 * never changes. Every change is a new version with its before and after in the history; a stale version is refused.
 */
export async function updateProject(actor: AuthContext, projectId: string, input: UpdateProjectInput, meta: RequestMeta) {
  const current = await repo.findProjectById(projectId);
  if (!current) throw new NotFoundError('Project not found');

  const { expectedVersion, reason, budget, ...rest } = input;
  // The budget is stored as exact money text ("1500000.00"), so it is compared and saved in that form.
  const fields = budget === undefined ? rest : { ...rest, budget: budget === null ? null : budget.toFixed(2) };
  const { changes, previous, next } = diffRecord(current, fields);
  const viewer = await viewerOf(actor);
  if (Object.keys(changes).length === 0) return shapeProject(current, viewer);

  const start = 'plannedStartDate' in changes ? (changes['plannedStartDate'] as string | null) : current.plannedStartDate;
  const end = 'plannedEndDate' in changes ? (changes['plannedEndDate'] as string | null) : current.plannedEndDate;
  if (start && end && end < start) throw new ValidationError('The planned end date cannot be before the planned start date');

  return withTransaction(async (tx) => {
    const patch = { ...changes } as Parameters<typeof repo.updateProject>[2];
    // A renamed project gets the address of its new name. The old one keeps working (it is kept in the history).
    if ('name' in changes) {
      const slug = await freeSlug(String(changes['name']), projectId, tx);
      if (slug !== current.slug) {
        patch.slug = slug;
        await repo.insertSlugHistory(current.slug, projectId, tx);
      }
    }
    const row = await repo.updateProject(projectId, expectedVersion, patch, tx);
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
    return shapeProject(row, viewer);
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

/**
 * Finds the project an address (or an old link made from its id) points to, for the person asking. The answer is the project's id and its
 * CURRENT address, so the page can send them to the right one. A project the person may not see looks the same as one that does not exist.
 */
export async function lookupProject(actor: AuthContext, key: string) {
  const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);
  const project = isId ? await repo.findProjectById(key.toLowerCase()) : await repo.findProjectBySlug(key.toLowerCase());
  if (!project || !(await can(actor.userId, 'project:view', { projectId: project.id }))) throw new NotFoundError('Project not found');
  return { id: project.id, slug: project.slug };
}

/** The project manager's email switches: who gets the closing email, and whether the team is told when an inspection is scheduled. */
export async function setEmailSwitches(actor: AuthContext, projectId: string, input: EmailSwitchInput, meta: RequestMeta) {
  const project = await repo.findProjectById(projectId);
  if (!project) throw new NotFoundError('Project not found');
  const values: { emailClosingContractor?: boolean; emailClosingClient?: boolean; emailScheduled?: boolean } = {};
  if (input.closingToContractor !== undefined) values.emailClosingContractor = input.closingToContractor;
  if (input.closingToClient !== undefined) values.emailClosingClient = input.closingToClient;
  if (input.scheduledToTeam !== undefined) values.emailScheduled = input.scheduledToTeam;
  const before = { closingToContractor: project.emailClosingContractor, closingToClient: project.emailClosingClient, scheduledToTeam: project.emailScheduled };
  const after = { closingToContractor: values.emailClosingContractor ?? before.closingToContractor, closingToClient: values.emailClosingClient ?? before.closingToClient, scheduledToTeam: values.emailScheduled ?? before.scheduledToTeam };
  return withTransaction(async (tx) => {
    await repo.setEmailSwitches(projectId, values, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'project.email_switches_changed', entityType: 'project', entityId: projectId, projectId, previousValue: before, newValue: after, requestId: meta.requestId });
    return { emailClosingContractor: after.closingToContractor, emailClosingClient: after.closingToClient, emailScheduled: after.scheduledToTeam };
  });
}

/** Turns the project's alerts on or off, or pauses them until a day. The platform switch and each person's own choices still apply on top. */
export async function setAlertSwitch(actor: AuthContext, projectId: string, input: AlertSwitchInput, meta: RequestMeta) {
  const project = await repo.findProjectById(projectId);
  if (!project) throw new NotFoundError('Project not found');
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  if (input.pausedUntil && input.pausedUntil < today) throw new ValidationError('Choose a day that has not passed yet.');
  const values: { alertsEnabled?: boolean; alertsPausedUntil?: string | null } = {};
  if (input.enabled !== undefined) values.alertsEnabled = input.enabled;
  if (input.pausedUntil !== undefined) values.alertsPausedUntil = input.pausedUntil;
  return withTransaction(async (tx) => {
    await repo.setAlertSwitch(projectId, values, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'project.alerts_changed',
      entityType: 'project',
      entityId: projectId,
      projectId,
      previousValue: { enabled: project.alertsEnabled, pausedUntil: project.alertsPausedUntil },
      newValue: { enabled: input.enabled ?? project.alertsEnabled, pausedUntil: input.pausedUntil === undefined ? project.alertsPausedUntil : input.pausedUntil },
      requestId: meta.requestId,
    });
    return { alertsEnabled: input.enabled ?? project.alertsEnabled, alertsPausedUntil: input.pausedUntil === undefined ? project.alertsPausedUntil : input.pausedUntil };
  });
}

/** The kind of organisation each on-site role belongs to on the project. */
const ORGANISATION_FOR_SITE_ROLE: Record<Exclude<AddSitePersonInput['roleKey'], 'clerk_of_works'>, string> = {
  consultant: 'consultant',
  contractor_representative: 'contractor',
  client_representative: 'client',
  beneficiary_representative: 'beneficiary',
};

/**
 * Registers a person on site, in one step: the account (invited, no password), their place on the project, and the invitation to hand over
 * on the spot. The project manager and the Project Lead may register any of the three kinds of representative; the clerk of works may
 * register a contractor's representative only. No system roles, and only into this project. It is all audited under the actor's name.
 *
 * A clerk of works is the exception to "under their own organisation": they work for PLENG (or the client), and, as everywhere else on the project,
 * are placed under the CLIENT's organisation. The organisation chosen is their employer; the placement is worked out here.
 */
export async function addSitePerson(actor: AuthContext, projectId: string, input: AddSitePersonInput, meta: RequestMeta) {
  if (!(await repo.findProjectById(projectId))) throw new NotFoundError('Project not found');
  const placed = await repo.findProjectOrganisation(input.projectOrganisationId);
  if (placed?.projectId !== projectId) throw new ValidationError('projectOrganisationId does not belong to this project');
  let placementId = input.projectOrganisationId;
  if (input.roleKey === 'clerk_of_works') {
    const employer = await repo.findOrganisation(placed.organisationId);
    if (employer?.type !== 'pleng' && employer?.type !== 'client') throw new ValidationError('The clerk of works works for PLENG or for the client');
    const client = (await repo.listProjectOrganisations(projectId)).find((o) => o.projectRole === 'client');
    if (!client) throw new ValidationError('Add the client organisation to the project first, then the clerk of works');
    placementId = client.id;
  } else if (placed.projectRole !== ORGANISATION_FOR_SITE_ROLE[input.roleKey]) {
    throw new ValidationError('That role does not belong to that organisation on this project');
  }
  const everyKind = await can(actor.userId, 'project:edit', { projectId });
  if (!everyKind && input.roleKey !== 'contractor_representative') throw new ForbiddenError('You may only register a contractor\'s representative');
  const role = await repo.findProjectRoleByKey(input.roleKey);
  if (!role) throw new ValidationError(`Unknown project role "${input.roleKey}"`);

  try {
    const result = await withTransaction(async (tx) => {
      const userId = await insertInvitedUser({ organisationId: placed.organisationId, email: input.email.trim().toLowerCase(), fullName: input.fullName, phone: input.phone ?? null, jobTitle: input.jobTitle || null, primaryDisciplineId: null, usualRoleKey: input.roleKey }, tx);
      const invite = await issueUserToken(userId, 'invite', actor.userId, tx);
      const member = await repo.insertMember({ projectId, userId, roleId: role.id, projectOrganisationId: placementId, disciplineId: null }, tx);
      if (!member) throw new ConflictError('The user already has that role on this project');
      await recordAudit(tx, { actorUserId: actor.userId, action: 'user.created_on_site', entityType: 'user', entityId: userId, projectId, newValue: { organisationId: placed.organisationId, role: input.roleKey, status: 'invited' }, requestId: meta.requestId });
      await recordAudit(tx, { actorUserId: actor.userId, action: 'project.member_added', entityType: 'project', entityId: projectId, projectId, newValue: { userId, role: input.roleKey }, requestId: meta.requestId });
      return { userId, invite, member };
    });
    const emailed = await sendAccountEmail({ kind: 'invite', email: input.email.trim().toLowerCase(), fullName: input.fullName, token: result.invite.token, expiresAt: result.invite.expiresAt });
    return { userId: result.userId, memberId: result.member.id, fullName: input.fullName, roleKey: input.roleKey, invite: { token: result.invite.token, expiresAt: result.invite.expiresAt, emailed } };
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('Someone with this email already has an account. Ask the administrator to add them to the project.');
    throw error;
  }
}
