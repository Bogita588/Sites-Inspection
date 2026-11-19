'use client';

import { InstructionsScreen } from '@/components/inspection/InstructionsScreen';
import { SibTabs } from '@/components/sim/SibTabs';
import { useProjectId } from '@/lib/project-route';
import { useAwaitingYou } from '@/lib/queries';

/** Site Instruction Book > Instructions: where instructions are written, edited, followed up and acted on. */
export default function InstructionsPage() {
  const projectId = useProjectId();
  const awaiting = useAwaitingYou(projectId);
  return (
    <>
      <SibTabs projectId={projectId} waiting={awaiting} current="instructions" />
      <InstructionsScreen mode="inspection" />
    </>
  );
}
