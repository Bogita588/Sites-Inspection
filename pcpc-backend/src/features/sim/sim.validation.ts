import { z } from 'zod';
import { DEFECT_SEVERITIES, INSTRUCTION_PRIORITIES, RECORD_CATEGORIES, VISIBILITIES } from '../../shared/constants/database.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const pageParams = z.object({ projectId: z.uuid(), siteVisitId: z.uuid() });

// A short name the device gives an item so other items in the same save can point at it ("raise this defect from that observation").
const ref = z.string().trim().min(1).max(40);
const discipline = z.string().trim().min(2).max(60).optional();

const observationItem = z.object({
  ref: ref.optional(),
  description: z.string().trim().min(3).max(4000),
  locationText: z.string().trim().max(500).optional(),
  disciplineKey: discipline,
  // On a SIM page the default audience is every party on the project. "internal" keeps a note to PLENG.
  visibility: z.enum(VISIBILITIES).default('all_parties'),
  category: z.enum(RECORD_CATEGORIES).default('general'),
  affectsBoq: z.boolean().default(false),
});

const defectItem = z.object({
  ref: ref.optional(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(3).max(10_000),
  locationText: z.string().trim().max(500).optional(),
  // Left out: health and safety starts as 'high', everything else as 'medium'.
  severity: z.enum(DEFECT_SEVERITIES).optional(),
  dueDate: z.iso.date().optional(),
  disciplineKey: discipline,
  visibility: z.enum(VISIBILITIES).default('all_parties'),
  category: z.enum(RECORD_CATEGORIES).default('general'),
  affectsBoq: z.boolean().default(false),
  observationRef: ref.optional(),
  observationId: z.uuid().optional(),
});

const instructionItem = z.object({
  ref: ref.optional(),
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(3).max(10_000),
  priority: z.enum(INSTRUCTION_PRIORITIES).optional(),
  dueDate: z.iso.date().optional(),
  disciplineKey: discipline,
  assignedProjectOrganisationId: z.uuid().optional(),
  // An instruction goes to the contractor by default.
  visibility: z.enum(VISIBILITIES).default('contractor'),
  category: z.enum(RECORD_CATEGORIES).default('general'),
  affectsBoq: z.boolean().default(false),
  // Off by default: a draft can be reviewed before the contractor sees it.
  issueNow: z.boolean().default(false),
  observationRef: ref.optional(),
  observationId: z.uuid().optional(),
  defectRefs: z.array(ref).max(25).default([]),
});

export const saveEntriesBody = z
  .object({
    observations: z.array(observationItem).max(25).default([]),
    defects: z.array(defectItem).max(25).default([]),
    instructions: z.array(instructionItem).max(25).default([]),
  })
  .superRefine((value, context) => {
    const total = value.observations.length + value.defects.length + value.instructions.length;
    if (total === 0) context.addIssue({ code: 'custom', path: [], message: 'Add at least one observation, defect or instruction' });

    const seen = new Set<string>();
    for (const [group, items] of [['observations', value.observations], ['defects', value.defects], ['instructions', value.instructions]] as const) {
      items.forEach((item, index) => {
        if (!item.ref) return;
        if (seen.has(item.ref)) context.addIssue({ code: 'custom', path: [group, index, 'ref'], message: `The name "${item.ref}" is used twice` });
        seen.add(item.ref);
      });
    }
    const observationRefs = new Set(value.observations.map((item) => item.ref).filter(Boolean));
    const defectRefs = new Set(value.defects.map((item) => item.ref).filter(Boolean));
    const checkObservation = (group: 'defects' | 'instructions', index: number, item: { observationRef?: string | undefined; observationId?: string | undefined }) => {
      if (item.observationRef && item.observationId) context.addIssue({ code: 'custom', path: [group, index, 'observationRef'], message: 'Choose an observation from this save or an earlier one, not both' });
      if (item.observationRef && !observationRefs.has(item.observationRef)) context.addIssue({ code: 'custom', path: [group, index, 'observationRef'], message: `There is no observation named "${item.observationRef}" in this save` });
    };
    value.defects.forEach((item, index) => checkObservation('defects', index, item));
    value.instructions.forEach((item, index) => {
      checkObservation('instructions', index, item);
      for (const name of item.defectRefs) {
        if (!defectRefs.has(name)) context.addIssue({ code: 'custom', path: ['instructions', index, 'defectRefs'], message: `There is no defect named "${name}" in this save` });
      }
    });
  });

export type SaveEntriesInput = z.infer<typeof saveEntriesBody>;
