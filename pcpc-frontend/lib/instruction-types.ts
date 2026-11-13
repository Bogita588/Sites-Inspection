/**
 * lib/instruction-types.ts
 *
 * What an instruction is for. One of nine types must be chosen when an instruction is written, and it is fixed once issued (an
 * amendment, with a reason, can change it). The type pre-fills a suggested priority and BOQ flag; the author can change both.
 * These suggestions mirror the server's, which applies them when a form leaves them out.
 */
import type { InstructionPriority, InstructionType } from '@/types/api';

export interface InstructionTypeInfo {
  label: string;
  /** The priority the type starts at. */
  priority: InstructionPriority;
  /** Whether the type usually affects the BOQ (a design change almost always does). */
  affectsBoq: boolean;
}

export const INSTRUCTION_TYPE_INFO: Record<InstructionType, InstructionTypeInfo> = {
  defect_rectification: { label: 'Defect rectification', priority: 'medium', affectsBoq: false },
  design_clarification: { label: 'Design clarification / RFI response', priority: 'medium', affectsBoq: false },
  design_change: { label: 'Design change / variation', priority: 'medium', affectsBoq: true },
  hse_compliance: { label: 'Health, safety and environment compliance', priority: 'high', affectsBoq: false },
  quality_testing: { label: 'Quality control and material testing', priority: 'medium', affectsBoq: false },
  work_sequence: { label: 'Work sequence and coordination', priority: 'medium', affectsBoq: false },
  suspension_hold: { label: 'Suspension / hold work', priority: 'high', affectsBoq: false },
  site_logistics: { label: 'Site logistics and access', priority: 'low', affectsBoq: false },
  statutory_compliance: { label: 'Statutory and authority compliance', priority: 'high', affectsBoq: false },
};

/** In the order they are offered. */
export const INSTRUCTION_TYPES = Object.keys(INSTRUCTION_TYPE_INFO) as InstructionType[];

/** The words for a type, or a dash for an instruction written before types existed. */
export const instructionTypeLabel = (type: InstructionType | null | undefined): string => (type ? INSTRUCTION_TYPE_INFO[type].label : 'No type');
