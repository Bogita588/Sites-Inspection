/**
 * lib/instruction-types.ts
 *
 * What an instruction is for. One of nine types must be chosen when an instruction is written, and it is fixed once issued (an
 * amendment, with a reason, can change it). The type says what the instruction is for.
 * These suggestions mirror the server's, which applies them when a form leaves them out.
 */
import type { InstructionType, KnownInstructionType } from '@/types/api';

export interface InstructionTypeInfo {
  label: string;
}

export const INSTRUCTION_TYPE_INFO: Record<KnownInstructionType, InstructionTypeInfo> = {
  defect_rectification: { label: 'Defect rectification' },
  design_clarification: { label: 'Design clarification / RFI response' },
  design_change: { label: 'Design change' },
  hse_compliance: { label: 'Health, safety and environment compliance' },
  quality_testing: { label: 'Quality control and material testing' },
  work_sequence: { label: 'Work sequence and coordination' },
  suspension_hold: { label: 'Suspension / hold work' },
  site_logistics: { label: 'Site logistics and access' },
  statutory_compliance: { label: 'Statutory and authority compliance' },
};

/** In the order they are offered. */
export const INSTRUCTION_TYPES = Object.keys(INSTRUCTION_TYPE_INFO) as KnownInstructionType[];

export const isKnownInstructionType = (type: string): type is KnownInstructionType => (INSTRUCTION_TYPES as string[]).includes(type);

/** The words for a type, or a dash for an instruction written before types existed. */
/** A type of the person's own ("Other") is shown as they wrote it. */
export const instructionTypeLabel = (type: InstructionType | null | undefined): string => (type ? (isKnownInstructionType(type) ? INSTRUCTION_TYPE_INFO[type].label : type) : 'No type');
