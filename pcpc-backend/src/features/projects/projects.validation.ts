import { z } from 'zod';
import { ASSIGNABLE_PROJECT_ROLE_KEYS, EMAIL_DELIVERY_MODES, KENYA_COUNTIES, PROJECT_LIFECYCLE_PHASES, PROJECT_ORGANISATION_ROLES } from '../../shared/constants/database.js';

export const projectParams = z.object({ projectId: z.uuid() });

export const lookupParams = z.object({ key: z.string().trim().min(1).max(120) });

export const memberParams = z.object({ projectId: z.uuid(), memberId: z.uuid() });

// The Project ID comes from the company's project list (MF-02-24, SF-1) and is typed by the person creating the project. Formats differ
// between clients, so only the characters and the length are checked. It is stored in capitals, so MF-02-24 and mf-02-24 are the same ID.
export const projectReferenceField = z
  .string()
  .trim()
  .min(2, 'The Project ID needs at least 2 characters')
  .max(40, 'The Project ID can be at most 40 characters')
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/, 'Use letters, numbers, dashes, dots, slashes and spaces only')
  .transform((value) => value.replace(/\s+/g, ' ').toUpperCase());

const budgetField = z
  .number()
  .min(0, 'The budget cannot be negative')
  .max(9_999_999_999_999)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, 'Use at most 2 decimal places');

export const createProjectBody = z.object({
  reference: projectReferenceField,
  name: z.string().trim().min(2).max(200),
  clientOrganisationId: z.uuid(),
  // Often not known yet (design, tendering); the project manager can add the contractor later from the Team page.
  contractorOrganisationId: z.uuid().optional(),
  projectManagerUserId: z.uuid(),
  clientPhase: z.string().trim().max(80).optional(),
  county: z.enum(KENYA_COUNTIES).optional(),
  budget: budgetField.optional(),
  description: z.string().trim().max(2000).optional(),
  locationText: z.string().trim().max(500).optional(),
  beneficiary: z.string().trim().max(200).optional(),
  lifecyclePhase: z.enum(PROJECT_LIFECYCLE_PHASES).optional(),
  plannedStartDate: z.iso.date().optional(),
  plannedEndDate: z.iso.date().optional(),
});

const CHANGEABLE_PROJECT_FIELDS = ['name', 'description', 'locationText', 'beneficiary', 'plannedStartDate', 'plannedEndDate', 'county', 'clientPhase', 'budget'] as const;

// Only the ICT administrator and the Project Lead change a project's details. The reference is fixed once created, so it cannot be sent at all.
export const updateProjectBody = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().min(3).max(1000).optional(),
    name: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    locationText: z.string().trim().max(500).nullable().optional(),
    beneficiary: z.string().trim().max(200).nullable().optional(),
    plannedStartDate: z.iso.date().nullable().optional(),
    plannedEndDate: z.iso.date().nullable().optional(),
    county: z.enum(KENYA_COUNTIES).nullable().optional(),
    clientPhase: z.string().trim().max(80).nullable().optional(),
    budget: budgetField.nullable().optional(),
  })
  .strict()
  .refine((body) => CHANGEABLE_PROJECT_FIELDS.some((field) => body[field] !== undefined), { message: 'Send at least one field to change' });

export const addOrganisationBody = z.object({
  organisationId: z.uuid(),
  projectRole: z.enum(PROJECT_ORGANISATION_ROLES),
});

export const addMemberBody = z.object({
  userId: z.uuid(),
  roleKey: z.string().trim().min(2).max(60),
  projectOrganisationId: z.uuid(),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
});

/**
 * Several people at once, ticked from the list of registered people. Each organisation joins the project by itself, with the role that
 * suits its kind; an organisation of kind "other" needs its role chosen, in organisationRoles.
 */
export const addTeamBody = z.object({
  people: z
    .array(
      z.object({
        userId: z.uuid(),
        roleKey: z.enum(ASSIGNABLE_PROJECT_ROLE_KEYS),
        disciplineKey: z.string().trim().min(2).max(60).optional(),
      }),
    )
    .min(1)
    .max(100),
  organisationRoles: z.record(z.uuid(), z.enum(PROJECT_ORGANISATION_ROLES)).optional(),
});
export type AddTeamInput = z.infer<typeof addTeamBody>;

export type CreateProjectInput = z.infer<typeof createProjectBody>;
/** A person registered on site: the clerk of works, a consultant, or the people who come to site for the contractor, the client or the beneficiary. */
export const SITE_PERSON_ROLES = ['clerk_of_works', 'consultant', 'contractor_representative', 'client_representative', 'beneficiary_representative'] as const;
export const addSitePersonBody = z.object({
  fullName: z.string().trim().min(2).max(200),
  email: z.email().max(320),
  phone: z.string().trim().min(7).max(50).optional(),
  jobTitle: z.string().trim().max(80).optional(),
  roleKey: z.enum(SITE_PERSON_ROLES),
  projectOrganisationId: z.uuid(),
});
export type AddSitePersonInput = z.infer<typeof addSitePersonBody>;
export type UpdateProjectInput = z.infer<typeof updateProjectBody>;
export type AddOrganisationInput = z.infer<typeof addOrganisationBody>;
export type AddMemberInput = z.infer<typeof addMemberBody>;

/** The administrator puts someone else in charge of a project (the project manager is on leave, or has left). */
export const changeManagerBody = z.object({
  userId: z.uuid(),
  reason: z.string().trim().min(5).max(1000),
});
export type ChangeManagerInput = z.infer<typeof changeManagerBody>;

export const emailDeliveryBody = z.object({ mode: z.enum(EMAIL_DELIVERY_MODES) }).strict();

/** Alerts for one project: on or off, and a pause that ends by itself on the given day (the last day without alerts). */
export const alertSwitchBody = z
  .object({ enabled: z.boolean().optional(), pausedUntil: z.union([z.iso.date(), z.null()]).optional() })
  .strict()
  .refine((value) => value.enabled !== undefined || value.pausedUntil !== undefined, { message: 'Nothing to change' });
export type AlertSwitchInput = z.infer<typeof alertSwitchBody>;

/** The project manager's email switches for the project (each may be changed on its own). */
export const emailSwitchBody = z
  .object({ closingToContractor: z.boolean().optional(), closingToClient: z.boolean().optional(), scheduledToTeam: z.boolean().optional() })
  .strict()
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), { message: 'Nothing to change' });
export type EmailSwitchInput = z.infer<typeof emailSwitchBody>;
