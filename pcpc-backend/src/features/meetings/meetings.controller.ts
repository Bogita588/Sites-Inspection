import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './meetings.service.js';
import type { ActionsQuery, CreateMeetingInput, ItemInput, ItemStatusInput, ListQuery, TransitionInput, UpdateMeetingInput } from './meetings.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const meetingId = (request: Request): string => String(request.params['meetingId']);

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createMeeting(getAuth(request), projectId(request), request.body as CreateMeetingInput, meta(request)), 201);
};
export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listMeetings(getAuth(request), projectId(request), request.query as unknown as ListQuery));
};
export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getMeeting(getAuth(request), projectId(request), meetingId(request)));
};
export const update: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateMeeting(getAuth(request), projectId(request), meetingId(request), request.body as UpdateMeetingInput, meta(request)));
};
export const transition: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.transition(getAuth(request), projectId(request), meetingId(request), request.body as TransitionInput, meta(request)));
};
export const addItem: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.addItem(getAuth(request), projectId(request), meetingId(request), request.body as ItemInput, meta(request)), 201);
};
export const setItemStatus: RequestHandler = async (request, response) => {
  sendSuccess(
    response,
    await service.setItemStatus(getAuth(request), projectId(request), meetingId(request), String(request.params['itemId']), request.body as ItemStatusInput, meta(request)),
  );
};
export const listActions: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listActions(getAuth(request), projectId(request), request.query as unknown as ActionsQuery));
};
