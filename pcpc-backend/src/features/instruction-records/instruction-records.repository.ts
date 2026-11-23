import { and, eq, isNull, notInArray } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { roles } from '../../database/schema/access-control.js';
import { projectMembers } from '../../database/schema/projects.js';
import { instructions } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';

export interface InstructionFacts {
  id: string;
  reference: string;
  status: string;
  issuedAt: Date | null;
}

export async function findInstruction(projectId: string, instructionId: string, executor: DbExecutor = db): Promise<InstructionFacts | null> {
  const [row] = await executor
    .select({ id: instructions.id, reference: instructions.reference, status: instructions.status, issuedAt: instructions.issuedAt })
    .from(instructions)
    .where(and(eq(instructions.id, instructionId), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
    .limit(1);
  return row ?? null;
}

export interface Rep {
  userId: string;
  organisationId: string;
  email: string;
  fullName: string;
}

/** An active contractor representative of the project: the only people PLENG can record something for. */
export async function findContractorRep(projectId: string, userId: string, executor: DbExecutor = db): Promise<Rep | null> {
  const [row] = await executor
    .select({ userId: users.id, organisationId: users.organisationId, email: users.email, fullName: users.fullName })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.userId, userId),
        eq(projectMembers.status, 'active'),
        isNull(projectMembers.deletedAt),
        eq(roles.key, 'contractor_representative'),
        notInArray(users.status, ['disabled']),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function recorderName(userId: string, executor: DbExecutor = db): Promise<string> {
  const [row] = await executor.select({ fullName: users.fullName }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.fullName ?? 'PLENG';
}
