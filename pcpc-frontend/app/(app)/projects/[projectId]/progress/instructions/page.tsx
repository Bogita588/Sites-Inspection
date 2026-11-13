'use client';

import { InstructionsScreen } from '@/components/inspection/InstructionsScreen';

/** Progress > Instructions: where instructions are acted on (acknowledged, worked, submitted, verified, closed). */
export default function ProgressInstructionsPage() {
  return <InstructionsScreen mode="progress" />;
}
