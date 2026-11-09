import type { ReactNode } from 'react';

import type { Tone } from '@/lib/format';

/** Status chip. The label always carries the meaning, so colour is never the only signal. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="pcpc-badge" data-tone={tone === 'neutral' ? undefined : tone}>
      {children}
    </span>
  );
}
