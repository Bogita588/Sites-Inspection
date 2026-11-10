import { describe, expect, it } from 'vitest';

import { buildLookups, toDefect, toDiscipline, toInstruction, toInstructionResponse, toObservation, toSiteVisit } from '@/lib/adapters';
import { buildDirectory } from '@/lib/directory';
import type { ApiDefect, ApiInstruction, ApiObservation, ApiSiteVisit, ProjectMember } from '@/types/api';

// Shapes copied from what the real backend returns: records hold IDs, never names.
const member = (userId: string, fullName: string, role: string, organisationRole: ProjectMember['organisationRole'], organisationName: string): ProjectMember =>
  ({ id: `m-${userId}`, userId, fullName, email: `${userId}@x.test`, role, organisationName, organisationRole, status: 'active' });

const MEMBERS = [
  member('u-cons', 'Eng. Wanjiru Kamau', 'consultant', 'consultant', 'PLENG'),
  member('u-cow', 'Peter Otieno', 'clerk_of_works', 'client', 'Demo Client Ltd'),
  member('u-con', 'Site Agent', 'contractor_agent', 'contractor', 'Demo Builders Ltd'),
];
const PROJECT = { organisations: [{ id: 'po-1', organisationId: 'o-1', organisationName: 'Demo Builders Ltd', projectRole: 'contractor' as const }] };
const DISCIPLINES = [{ id: 'd-civ', key: 'civil_structural', name: 'Civil & Structural' }, { id: 'd-x', key: 'surveying', name: 'Surveying' }].map(toDiscipline);

const visit = (over: Partial<ApiSiteVisit> = {}): ApiSiteVisit => ({
  id: 'sv-1', projectId: 'p', reference: 'SV-0001', visitType: 'routine', status: 'requested', purpose: 'Pre-pour check',
  locationText: null, constructionStage: null, scheduledAt: null, requestedBy: 'u-cow', decidedBy: null, decidedAt: null,
  decisionReason: null, completedAt: null, createdAt: '2026-11-09T10:00:00Z', updatedAt: '2026-11-09T10:00:00Z', version: 1,
  attendees: [], ...over,
});
const observation = (over: Partial<ApiObservation> = {}): ApiObservation => ({
  id: 'ob-1', projectId: 'p', reference: 'OBS-0001', siteVisitId: 'sv-1', description: 'Honeycombing', locationText: null,
  disciplineId: 'd-civ', visibility: 'contractor', recordedBy: 'u-cons', createdAt: '2026-11-09T10:00:00Z', updatedAt: '2026-11-09T10:00:00Z', version: 1, ...over,
});

const directory = buildDirectory(MEMBERS, PROJECT);
const lookups = buildLookups({ directory, disciplines: DISCIPLINES, visits: [visit()], observations: [observation()] });

describe('directory', () => {
  it('always returns someone, so a missing user can never break a screen', () => {
    expect(directory.person('u-cons').fullName).toBe('Eng. Wanjiru Kamau');
    expect(directory.person('nobody').fullName).toBe('Unknown user');
    expect(directory.person(null).fullName).toBe('Unknown user');
    expect(directory.person(undefined).fullName).toBe('Unknown user');
  });

  it('knows the signed-in person even when they are not on the member list (an administrator)', () => {
    const withMe = buildDirectory(MEMBERS, PROJECT, { userId: 'u-admin', organisationId: 'o', email: 'a@x.test', fullName: 'Ict Admin' });
    expect(withMe.person('u-admin').fullName).toBe('Ict Admin');
  });

  it('prefers the active membership when someone has several', () => {
    const ended = { ...member('u-cons', 'Eng. Wanjiru Kamau', 'quantity_surveyor', 'consultant', 'PLENG'), status: 'ended' as const };
    expect(buildDirectory([ended, MEMBERS[0]!], PROJECT).person('u-cons').role).toBe('Consultant');
  });

  it('resolves project organisation names', () => {
    expect(directory.organisationName('po-1')).toBe('Demo Builders Ltd');
    expect(directory.organisationName('po-missing')).toBeUndefined();
    expect(directory.organisationName(null)).toBeUndefined();
  });
});

describe('toSiteVisit (the screen that crashed on real data)', () => {
  it('turns the requester ID into a name and role', () => {
    const view = toSiteVisit(visit(), lookups);
    expect(view.requestedBy).toMatchObject({ userId: 'u-cow', fullName: 'Peter Otieno', role: 'Clerk of Works' });
    expect(view.decidedBy).toBeUndefined();
  });

  it('never crashes when attendees are missing', () => {
    const noAttendees = { ...visit(), attendees: undefined } as unknown as ApiSiteVisit;
    expect(toSiteVisit(noAttendees, lookups).attendees).toEqual([]);
  });

  it('names each attendee and keeps their attendance', () => {
    const view = toSiteVisit(visit({ attendees: [{ userId: 'u-cons', attendance: 'attended' }, { userId: 'u-con', attendance: 'invited' }] }), lookups);
    expect(view.attendees.map((a) => [a.fullName, a.attendance, a.organisationName])).toEqual([
      ['Eng. Wanjiru Kamau', 'attended', 'PLENG'],
      ['Site Agent', 'invited', 'Demo Builders Ltd'],
    ]);
  });

  it('names who decided, and turns nulls into absent values the screens expect', () => {
    const view = toSiteVisit(visit({ status: 'approved', decidedBy: 'u-cons', decidedAt: '2026-11-09T12:00:00Z', decisionReason: 'Proceed' }), lookups);
    expect(view.decidedBy).toEqual({ userId: 'u-cons', fullName: 'Eng. Wanjiru Kamau' });
    expect(view.locationText).toBeUndefined();
    expect(view.scheduledAt).toBeUndefined();
  });
});

describe('toObservation', () => {
  it('resolves author, discipline and the visit reference', () => {
    const view = toObservation(observation(), lookups);
    expect(view).toMatchObject({ recordedBy: { fullName: 'Eng. Wanjiru Kamau' }, disciplineName: 'Civil & Structural', disciplineKey: 'civil_structural', siteVisitReference: 'SV-0001', recordedAt: '2026-11-09T10:00:00Z' });
  });

  it('copes with no discipline and no visit', () => {
    const view = toObservation(observation({ disciplineId: null, siteVisitId: null }), lookups);
    expect(view.disciplineName).toBeUndefined();
    expect(view.siteVisitReference).toBeUndefined();
  });
});

describe('toInstruction and its replies', () => {
  const api: ApiInstruction = {
    id: 'in-1', projectId: 'p', reference: 'INS-0001', siteVisitId: 'sv-1', observationId: 'ob-1', title: 'Fix', body: 'Do it', priority: 'high',
    dueDate: '2026-11-20', status: 'issued', disciplineId: 'd-civ', assignedProjectOrganisationId: 'po-1', visibility: 'contractor',
    createdBy: 'u-cons', issuedBy: 'u-cons', issuedAt: '2026-11-09T11:00:00Z', createdAt: '2026-11-09T10:00:00Z', updatedAt: '2026-11-09T11:00:00Z', version: 2, isOverdue: false,
  };

  it('resolves people, organisation, discipline and cross-references', () => {
    const view = toInstruction(api, lookups);
    expect(view).toMatchObject({
      createdBy: { fullName: 'Eng. Wanjiru Kamau' }, issuedBy: { fullName: 'Eng. Wanjiru Kamau' },
      assignedOrganisation: { id: 'po-1', name: 'Demo Builders Ltd' }, disciplineName: 'Civil & Structural',
      siteVisitReference: 'SV-0001', observationReference: 'OBS-0001',
    });
    expect(view.responses).toBeUndefined();
  });

  it('shows a draft (not yet issued) without an issuer', () => {
    expect(toInstruction({ ...api, status: 'draft', issuedBy: null, issuedAt: null }, lookups).issuedBy).toBeUndefined();
  });

  it('names the author and organisation role of a reply', () => {
    const reply = toInstructionResponse({ id: 'r', instructionId: 'in-1', projectId: 'p', kind: 'clarification_request', body: 'Which grid?', authorUserId: 'u-con', createdAt: '2026-11-09T12:00:00Z' }, lookups);
    expect(reply.author).toMatchObject({ fullName: 'Site Agent', organisationRole: 'contractor' });
  });
});

describe('toDefect', () => {
  const api: ApiDefect = {
    id: 'df-1', projectId: 'p', reference: 'DEF-0001', title: 'Honeycombing', description: 'Voids', locationText: 'Column C4', disciplineId: 'd-civ',
    severity: 'high', status: 'assigned', visibility: 'contractor', siteVisitId: null, observationId: 'ob-1', assignedProjectOrganisationId: 'po-1',
    assignedToUserId: 'u-con', dueDate: '2026-11-15', identifiedBy: 'u-cons', createdAt: '2026-11-09T10:00:00Z', updatedAt: '2026-11-09T10:00:00Z', version: 3, isOverdue: true,
  };

  it('names who found it and who is responsible', () => {
    expect(toDefect(api, lookups)).toMatchObject({
      identifiedBy: { fullName: 'Eng. Wanjiru Kamau', role: 'Consultant' },
      assignedOrganisationName: 'Demo Builders Ltd', assignedToUserName: 'Site Agent',
      observationReference: 'OBS-0001', disciplineName: 'Civil & Structural', isOverdue: true,
    });
  });

  it('keeps linked instructions from the single-defect response', () => {
    const linked = [{ id: 'in-1', reference: 'INS-0001', title: 'Fix', status: 'issued' as const }];
    expect(toDefect({ ...api, linkedInstructions: linked }, lookups).linkedInstructions).toEqual(linked);
  });

  it('shows an unknown reporter instead of crashing', () => {
    expect(toDefect({ ...api, identifiedBy: 'gone' }, lookups).identifiedBy.fullName).toBe('Unknown user');
  });
});

describe('toDiscipline', () => {
  it('gives known disciplines a short code and unknown ones a safe one', () => {
    expect(toDiscipline({ id: '1', key: 'civil_structural', name: 'x' }).code).toBe('C/S');
    expect(toDiscipline({ id: '2', key: 'surveying', name: 'x' }).code).toBe('SUR');
  });
});
