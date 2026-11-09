import { z } from 'zod';
import { MEETING_STATUSES, MEETING_TYPES, VISIBILITIES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const meetingParams = z.object({ projectId: z.uuid(), meetingId: z.uuid() });
export const itemParams = z.object({ projectId: z.uuid(), meetingId: z.uuid(), itemId: z.uuid() });

export const createMeetingBody = z.object({
  meetingType: z.enum(MEETING_TYPES),
  title: z.string().trim().min(3).max(200),
  scheduledAt: z.iso.datetime({ offset: true }),
  locationText: z.string().trim().max(500).optional(),
  agenda: z.string().trim().max(10_000).optional(),
  chairUserId: z.uuid().optional(),
  attendeeUserIds: z.array(z.uuid()).max(100).default([]),
  visibility: z.enum(VISIBILITIES).default('contractor'),
});

// Edits are allowed until the minutes are issued, and only against the version you read.
export const updateMeetingBody = z.object({
  expectedVersion: z.number().int().min(1),
  title: z.string().trim().min(3).max(200).optional(),
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  locationText: z.string().trim().max(500).optional(),
  agenda: z.string().trim().max(10_000).optional(),
  minutes: z.string().trim().max(50_000).optional(),
});

export const transitionBody = z.object({
  to: z.enum(MEETING_STATUSES),
  attendedUserIds: z.array(z.uuid()).max(100).default([]),
  minutes: z.string().trim().max(50_000).optional(),
  comment: z.string().trim().max(2000).optional(),
});

export const itemBody = z.object({
  kind: z.enum(['decision', 'action']),
  description: z.string().trim().min(3).max(4000),
  ownerUserId: z.uuid().optional(),
  dueDate: z.iso.date().optional(),
  // Records a formal instruction someone issued separately. It never creates one.
  linkedInstructionId: z.uuid().optional(),
});

export const itemStatusBody = z.object({
  status: z.enum(['open', 'done', 'cancelled']),
  comment: z.string().trim().max(2000).optional(),
});

export const listQuery = paginationQuery.extend({ status: z.enum(MEETING_STATUSES).optional() });
export const actionsQuery = paginationQuery.extend({
  status: z.enum(['open', 'done', 'cancelled']).default('open'),
  ownerUserId: z.uuid().optional(),
});

export type CreateMeetingInput = z.infer<typeof createMeetingBody>;
export type UpdateMeetingInput = z.infer<typeof updateMeetingBody>;
export type TransitionInput = z.infer<typeof transitionBody>;
export type ItemInput = z.infer<typeof itemBody>;
export type ItemStatusInput = z.infer<typeof itemStatusBody>;
export type ListQuery = z.infer<typeof listQuery>;
export type ActionsQuery = z.infer<typeof actionsQuery>;
