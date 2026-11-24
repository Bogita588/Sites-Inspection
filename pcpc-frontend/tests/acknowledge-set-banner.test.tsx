import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AcknowledgeSetBanner } from '@/components/sim/AcknowledgeSetBanner';
import type { ProjectMember } from '@/types/api';

const user = () => userEvent.setup({ delay: null });
const contractors = [{ id: 'm', userId: 'u9', fullName: 'Peter Otieno', role: 'contractor_representative', organisationName: 'BuildCo', organisationRole: 'contractor', status: 'active' }] as ProjectMember[];
const base = { count: 3, canAcknowledge: false, canRecord: false, contractors, onAcknowledge: vi.fn(), onRecord: vi.fn() };

describe('acknowledging the set from a closed inspection', () => {
  it('shows nothing when none is waiting, or when this person can do neither', () => {
    const { container, rerender } = render(<AcknowledgeSetBanner {...base} count={0} canAcknowledge />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AcknowledgeSetBanner {...base} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lets the contractor acknowledge all of them in one tap', async () => {
    const onAcknowledge = vi.fn().mockResolvedValue(undefined);
    render(<AcknowledgeSetBanner {...base} canAcknowledge onAcknowledge={onAcknowledge} />);
    expect(screen.getByText(/3 instructions from this inspection are waiting/i)).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: /acknowledge all 3/i }));
    expect(onAcknowledge).toHaveBeenCalledTimes(1);
  });

  it('lets PLENG write it down for the contractor representative, naming who', async () => {
    const onRecord = vi.fn().mockResolvedValue(undefined);
    render(<AcknowledgeSetBanner {...base} canRecord onRecord={onRecord} />);
    expect(screen.getByLabelText(/contractor representative who acknowledged/i)).toHaveDisplayValue('Peter Otieno');
    await user().click(screen.getByRole('button', { name: /record their acknowledgement/i }));
    expect(onRecord).toHaveBeenCalledWith('u9');
  });
});
