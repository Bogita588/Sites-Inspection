import { describe, expect, it } from 'vitest';

import { VISIBILITY_LABEL } from '@/lib/format';

/**
 * Visibility is an AUDIENCE, not a level (the server's rule): internal = PLENG only, contractor = PLENG and the
 * contractor, client = PLENG and the client. A record shared with the client is NOT shown to the contractor.
 * A label that suggests otherwise could make someone expose or hide a record by mistake.
 */
describe('visibility labels', () => {
  it('say who can see a record', () => {
    expect(VISIBILITY_LABEL.internal).toMatch(/PLENG/);
    expect(VISIBILITY_LABEL.contractor).toMatch(/Contractor/);
  });

  it('never suggest that client-shared records reach the contractor', () => {
    expect(VISIBILITY_LABEL.client).toMatch(/client/i);
    expect(VISIBILITY_LABEL.client).toMatch(/not the contractor/i);
    expect(VISIBILITY_LABEL.client).not.toMatch(/Client,\s*Contractor/i);
  });
});
