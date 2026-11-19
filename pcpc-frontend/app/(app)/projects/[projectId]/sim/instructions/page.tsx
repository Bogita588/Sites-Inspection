'use client';

import { InstructionsScreen } from '@/components/inspection/InstructionsScreen';
import { SibTabs } from '@/components/sim/SibTabs';
import { useProjectId } from '@/lib/project-route';

/** Site Instruction Book > Instructions: where instructions are written, edited and followed up. Acting on them is under Progress. */
export default function InstructionsPage() {
  const projectId = useProjectId();
  return (
    <>
      <SibTabs projectId={projectId} current="instructions" />
      <InstructionsScreen mode="authoring" />
    </>
  );
}
