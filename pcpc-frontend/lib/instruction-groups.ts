import type { SiteInstruction } from '@/types/view';

export interface Numbering {
  /** Its place among the instructions written for the same observation, in the order they were written. */
  n: number;
  of: number;
  observationReference: string;
}

/**
 * Instructions written for the same observation are numbered 1, 2, 3 in the order they were written. This is only how they are shown:
 * each keeps its own reference, status and history. An observation with one instruction has no numbering.
 */
export function numberingFor(instructions: readonly SiteInstruction[]): Map<string, Numbering> {
  const byObservation = new Map<string, SiteInstruction[]>();
  for (const instruction of instructions) {
    if (!instruction.observationId) continue;
    byObservation.set(instruction.observationId, [...(byObservation.get(instruction.observationId) ?? []), instruction]);
  }
  const result = new Map<string, Numbering>();
  for (const group of byObservation.values()) {
    if (group.length < 2) continue;
    const ordered = [...group].sort((a, b) => a.reference.localeCompare(b.reference, undefined, { numeric: true }));
    ordered.forEach((instruction, position) => result.set(instruction.id, { n: position + 1, of: ordered.length, observationReference: instruction.observationReference ?? 'the observation' }));
  }
  return result;
}
