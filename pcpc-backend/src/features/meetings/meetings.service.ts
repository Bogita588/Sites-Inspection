import { withTransaction, type Tx } from '../../database/transaction.js';
import type { MeetingItemStatus, MeetingStatus, Visibility } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { requiredPermission } from '../../shared/workflow/state-machine.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { nextReference } from '../reference-counters/index.js';
import * as repo from './meetings.repository.js';
import type {
  ActionsQuery,
  CreateMeetingInput,
  ItemInput,
  ItemStatusInput,
  ListQuery,
  TransitionInput,
  UpdateMeetingInput,
} from './meetings.validation.js';
import { MEETING_WORKFLOW } from './meetings.workflow.js';

export interface RequestMeta {
  requestId: string;
}

const today = () => new Date().toISOString().slice(0, 10);
const presentItem = (row: repo.ItemRow) => ({ ...row, isOverdue: row.kind === 'action' && row.status === 'open' && row.dueDate !== null && row.dueDate < today() });

async function requireMembers(projectId: string, userIds: string[], label: string): Promise<void> {
  const members = await repo.findActiveMemberIds(projectId, userIds);
  const outsiders = userIds.filter((id) => !members.has(id));
  if (outsiders.length > 0) throw new ValidationError(`Every ${label} must be an active member of the project`, outsiders);
}

/** A meeting the viewer may not see looks the same as one that does not exist. */
async function getVisibleOrThrow(actor: AuthContext, projectId: string, id: string) {
  const meeting = await repo.findMeeting(projectId, id);
  if (!meeting) throw new NotFoundError('Meeting not found');
  const visibilities = await getVisibleVisibilities(actor.userId, 'meeting:view', projectId);
  if (!visibilities.includes(meeting.visibility as Visibility)) throw new NotFoundError('Meeting not found');
  return meeting;
}

export async function createMeeting(actor: AuthContext, projectId: string, input: CreateMeetingInput, meta: RequestMeta) {
  await requireMembers(projectId, input.attendeeUserIds, 'attendee');
  if (input.chairUserId) await requireMembers(projectId, [input.chairUserId], 'chairperson');

  return withTransaction(async (tx) => {
    const reference = await nextReference(tx, projectId, 'meeting');
    const row = await repo.insertMeeting(
      {
        projectId,
        reference,
        meetingType: input.meetingType,
        title: input.title,
        scheduledAt: new Date(input.scheduledAt),
        locationText: input.locationText ?? null,
        agenda: input.agenda ?? null,
        chairUserId: input.chairUserId ?? null,
        visibility: input.visibility,
        createdBy: actor.userId,
      },
      tx,
    );
    await repo.insertAttendees(row.id, input.attendeeUserIds, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'meeting.scheduled',
      entityType: 'meeting',
      entityId: row.id,
      projectId,
      newValue: { reference, meetingType: row.meetingType, scheduledAt: row.scheduledAt },
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}

export async function listMeetings(actor: AuthContext, projectId: string, query: ListQuery) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'meeting:view', projectId);
  const rows = await repo.listMeetings(projectId, visibilities, { status: query.status }, { limit: query.limit, offset: query.offset });
  return rows.map(publicRecord);
}

export async function getMeeting(actor: AuthContext, projectId: string, id: string) {
  const meeting = await getVisibleOrThrow(actor, projectId, id);
  const items = await repo.listItems(id);
  return {
    ...publicRecord(meeting),
    attendees: await repo.listAttendees(id),
    decisions: items.filter((item) => item.kind === 'decision'),
    actions: items.filter((item) => item.kind === 'action').map(presentItem),
  };
}

export async function updateMeeting(actor: AuthContext, projectId: string, id: string, input: UpdateMeetingInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  if (current.status !== 'scheduled' && current.status !== 'held') {
    throw new ConflictError(`A meeting that is ${current.status} can no longer be edited`);
  }
  const { expectedVersion, scheduledAt, ...rest } = input;
  const changes = {
    ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)),
    ...(scheduledAt ? { scheduledAt: new Date(scheduledAt) } : {}),
  };
  return withTransaction(async (tx) => {
    const row = await repo.updateMeeting(projectId, id, expectedVersion, changes, tx);
    if (!row) throw new ConflictError('The meeting was changed by someone else. Reload and try again.');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'meeting.updated',
      entityType: 'meeting',
      entityId: id,
      projectId,
      newValue: { version: row.version, fields: Object.keys(changes) },
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}

export async function transition(actor: AuthContext, projectId: string, id: string, input: TransitionInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  const from = current.status as MeetingStatus;
  const permission = requiredPermission(MEETING_WORKFLOW, from, input.to);
  if (!permission) throw new ConflictError(`A meeting cannot move from ${from} to ${input.to}`);
  if (!(await can(actor.userId, permission, { projectId, visibility: current.visibility as Visibility }))) throw new ForbiddenError();

  if (input.to === 'held') await requireMembers(projectId, input.attendedUserIds, 'attendee');
  const minutes = input.minutes ?? current.minutes;
  if (input.to === 'minutes_issued' && !minutes?.trim()) throw new ValidationError('Minutes are required before they can be issued');

  return withTransaction(async (tx: Tx) => {
    const row = await repo.transitionMeeting(projectId, id, from, input.to, input.minutes ? { minutes: input.minutes } : {}, tx);
    if (!row) throw new ConflictError('The meeting was changed by someone else. Reload and try again.');
    if (input.to === 'held') await repo.recordAttendance(id, input.attendedUserIds, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: `meeting.${input.to}`,
      entityType: 'meeting',
      entityId: id,
      projectId,
      previousValue: { status: from },
      newValue: { status: input.to },
      reason: input.comment ?? null,
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}

/** Records a decision or an action. Linking to an instruction only records it; nothing is created from it. */
export async function addItem(actor: AuthContext, projectId: string, id: string, input: ItemInput, meta: RequestMeta) {
  const meeting = await getVisibleOrThrow(actor, projectId, id);
  if (meeting.status !== 'held') throw new ConflictError('Decisions and actions are recorded once the meeting has been held');
  if (input.kind === 'decision' && (input.ownerUserId || input.dueDate)) {
    throw new ValidationError('A decision has no owner or due date. Record an action instead.');
  }
  if (input.ownerUserId) await requireMembers(projectId, [input.ownerUserId], 'action owner');
  if (input.linkedInstructionId && !(await repo.instructionInProject(projectId, input.linkedInstructionId))) {
    throw new ValidationError('linkedInstructionId does not belong to this project');
  }

  return withTransaction(async (tx) => {
    const row = await repo.insertItem(
      {
        meetingId: id,
        projectId,
        kind: input.kind,
        description: input.description,
        ownerUserId: input.ownerUserId ?? null,
        dueDate: input.dueDate ?? null,
        linkedInstructionId: input.linkedInstructionId ?? null,
        status: input.kind === 'decision' ? 'recorded' : 'open',
        createdBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: `meeting.${input.kind}_recorded`,
      entityType: 'meeting',
      entityId: id,
      projectId,
      newValue: { itemId: row.id, ownerUserId: row.ownerUserId, dueDate: row.dueDate },
      requestId: meta.requestId,
    });
    return presentItem(row);
  });
}

/** The action's owner, or anyone who can record for the meeting, may update an action. This works after minutes are issued. */
export async function setItemStatus(actor: AuthContext, projectId: string, id: string, itemId: string, input: ItemStatusInput, meta: RequestMeta) {
  const meeting = await getVisibleOrThrow(actor, projectId, id);
  const item = await repo.findItem(id, itemId);
  if (item?.kind !== 'action') throw new NotFoundError('Action not found');
  const isOwner = item.ownerUserId === actor.userId;
  if (!isOwner && !(await can(actor.userId, 'meeting:record', { projectId, visibility: meeting.visibility as Visibility }))) {
    throw new ForbiddenError();
  }
  const from = item.status as MeetingItemStatus;
  if (from === input.status) throw new ConflictError(`The action is already ${from}`);
  if (from === 'cancelled') throw new ConflictError('A cancelled action cannot be changed');

  return withTransaction(async (tx) => {
    const row = await repo.setItemStatus(itemId, from, input.status, tx);
    if (!row) throw new ConflictError('The action was changed by someone else. Reload and try again.');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: `meeting.action_${input.status}`,
      entityType: 'meeting',
      entityId: id,
      projectId,
      previousValue: { itemId, status: from },
      newValue: { itemId, status: input.status },
      reason: input.comment ?? null,
      requestId: meta.requestId,
    });
    return presentItem(row);
  });
}

/** Outstanding actions across the project's meetings, for review at the next meeting. */
export async function listActions(actor: AuthContext, projectId: string, query: ActionsQuery) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'meeting:view', projectId);
  const rows = await repo.listActions(projectId, visibilities, { status: query.status, ownerUserId: query.ownerUserId }, { limit: query.limit, offset: query.offset });
  return rows.map((row) => ({ ...row, isOverdue: row.status === 'open' && row.dueDate !== null && row.dueDate < today() }));
}
