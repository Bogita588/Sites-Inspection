import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './projects.service.js';
import type { AddSitePersonInput, AddMemberInput, AddTeamInput, AddOrganisationInput, ChangeManagerInput, CreateProjectInput, UpdateProjectInput } from './projects.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);

export const create: RequestHandler = async (request, response) => {
  const project = await service.createProject(getAuth(request), request.body as CreateProjectInput, meta(request));
  sendSuccess(response, project, 201);
};

export const update: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateProject(getAuth(request), projectId(request), request.body as UpdateProjectInput, meta(request)));
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listProjects(getAuth(request)));
};

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getProject(getAuth(request), projectId(request)));
};

export const addOrganisation: RequestHandler = async (request, response) => {
  const row = await service.addOrganisation(getAuth(request), projectId(request), request.body as AddOrganisationInput, meta(request));
  sendSuccess(response, row, 201);
};

export const addMember: RequestHandler = async (request, response) => {
  const row = await service.addMember(getAuth(request), projectId(request), request.body as AddMemberInput, meta(request));
  sendSuccess(response, row, 201);
};

export const addSitePerson: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.addSitePerson(getAuth(request), projectId(request), request.body as AddSitePersonInput, meta(request)), 201);
};

export const addTeam: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.addTeam(getAuth(request), projectId(request), request.body as AddTeamInput, meta(request)), 201);
};

export const listMembers: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listMembers(projectId(request)));
};

export const changeManager: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.changeProjectManager(getAuth(request), projectId(request), request.body as ChangeManagerInput, meta(request)));
};

export const setEmailDelivery: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.setEmailDelivery(getAuth(request), projectId(request), String(request.params['memberId']), String(request.body.mode), meta(request)));
};

export const endMember: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.endMember(getAuth(request), projectId(request), String(request.params['memberId']), meta(request)));
};

export const lookup: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.lookupProject(getAuth(request), String(request.params['key'])));
};

export const setEmailSwitches: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.setEmailSwitches(getAuth(request), projectId(request), request.body, meta(request)));
};

export const setAlertSwitch: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.setAlertSwitch(getAuth(request), projectId(request), request.body, meta(request)));
};

export const renewSitePersonInvite: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.renewSitePersonInvite(getAuth(request), projectId(request), String(request.params['memberId']), meta(request)), 201);
};
