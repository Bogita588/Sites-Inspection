import { z } from 'zod';
import { openChoice } from '../../shared/utils/open-choice.js';
import { INSTRUCTION_TYPES } from '../../shared/constants/database.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const pageParams = z.object({ projectId: z.uuid(), siteVisitId: z.uuid() });

// A short name the device gives an item so other items in the same save can point at it ("write this instruction because of that observation").
const ref = z.string().trim().min(1).max(40);
const discipline = z.string().trim().min(2).max(60).optional();

// An observation is a plain factual note: what was seen, where, and who may read it. It orders nothing and blames no one.
const observationItem = z.object({
  ref: ref.optional(),
  description: z.string().trim().min(3).max(4000),
  locationText: z.string().trim().max(500).optional(),
  disciplineKey: discipline,
  // On a SIM page the default audience is every party on the project. "internal" keeps a note to PLENG.
});

const instructionItem = z.object({
  ref: ref.optional(),
  /** Optional: taken from the first line of what the contractor must do when left out. */
  title: z.string().trim().max(200).optional(),
  body: z.string().trim().min(3).max(10_000),
  /** What the instruction is for. Required. */
  instructionType: openChoice(INSTRUCTION_TYPES),
  /** Required: the clerk of works verifies before it. */
  dueDate: z.iso.date(),
  disciplineKey: discipline,
  assignedProjectOrganisationId: z.uuid().optional(),
  // Every party on the project can read an instruction by default.
  // Left out, the type decides (a design change starts flagged for the quantity surveyor).
  // Left out, an instruction is issued the moment it is written (when the writer may issue). Say false to keep it as a draft.
  issueNow: z.boolean().optional(),
  observationRef: ref.optional(),
  observationId: z.uuid().optional(),
});

export const saveEntriesBody = z
  .object({
    observations: z.array(observationItem).max(25).default([]),
    instructions: z.array(instructionItem).max(25).default([]),
  })
  .superRefine((value, context) => {
    if (value.observations.length + value.instructions.length === 0) context.addIssue({ code: 'custom', path: [], message: 'Add at least one observation or instruction' });

    const seen = new Set<string>();
    for (const [group, items] of [['observations', value.observations], ['instructions', value.instructions]] as const) {
      items.forEach((item, index) => {
        if (!item.ref) return;
        if (seen.has(item.ref)) context.addIssue({ code: 'custom', path: [group, index, 'ref'], message: `The name "${item.ref}" is used twice` });
        seen.add(item.ref);
      });
    }
    const observationRefs = new Set(value.observations.map((item) => item.ref).filter(Boolean));
    value.instructions.forEach((item, index) => {
      if (item.observationRef && item.observationId) context.addIssue({ code: 'custom', path: ['instructions', index, 'observationRef'], message: 'Choose an observation from this save or an earlier one, not both' });
      if (item.observationRef && !observationRefs.has(item.observationRef)) context.addIssue({ code: 'custom', path: ['instructions', index, 'observationRef'], message: `There is no observation named "${item.observationRef}" in this save` });
    });
  });

export type SaveEntriesInput = z.infer<typeof saveEntriesBody>;

/** The whole book as a PDF. Both dates are optional (without them every inspection is printed); the paper manual's scans are in unless "false". */
export const bookQuery = z
  .object({ from: z.iso.date().optional(), to: z.iso.date().optional(), scans: z.enum(['true', 'false']).optional() })
  .refine((query) => !query.from || !query.to || query.from <= query.to, { message: 'The first day must not be after the last day.', path: ['to'] });
export type BookQuery = z.infer<typeof bookQuery>;
