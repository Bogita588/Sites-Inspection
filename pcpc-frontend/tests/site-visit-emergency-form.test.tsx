import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SiteVisitsView } from '@/components/inspection/SiteVisitsView';
import { buildPersona } from '@/lib/persona';
import { ToastProvider } from '@/lib/toast';
import type { ProjectDetail, Session } from '@/types/api';

// A slow computer (a dev server running in another window, say) must never turn into a false failure.
vi.setConfig({ testTimeout: 30_000 });

/** Sets a field in one step. Typing a sentence key by key re-renders the whole form for every key, which is slow when the machine is busy. */
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const session: Session = {
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'Clerk' },
  access: {
    systemRoles: [],
    systemPermissions: [],
    memberships: [{ projectId: 'p', role: 'clerk_of_works', organisationRole: 'consultant', permissions: ['site_visit:view', 'site_visit:request', 'site_visit:request_emergency'] }],
  },
};

function renderView() {
  const onRequestVisit = vi.fn();
  render(
    <ToastProvider>
      <SiteVisitsView
        project={{ id: 'p', name: 'Test Tower', reference: 'PRJ-1' } as unknown as ProjectDetail}
        siteVisits={[]}
        observations={[]}
        members={[]}
        disciplines={[]}
        activePersona={buildPersona(session, 'p')}
        onRequestVisit={onRequestVisit}
        onDecideVisit={vi.fn()}
        onCompleteVisit={vi.fn()}
        onCancelVisit={vi.fn()}
        onOpenObservationModal={vi.fn()}
      />
    </ToastProvider>,
  );
  return { onRequestVisit };
}

async function openForm(visitType: string) {
  const user = userEvent.setup({ delay: null });
  await user.click(screen.getByRole('button', { name: /request site visit/i }));
  await user.selectOptions(screen.getByDisplayValue('Routine Inspection'), visitType);
  fill(screen.getByPlaceholderText(/detail the exact works/i), 'Urgent check of the retaining wall');
  return user;
}
const submit = () => fireEvent.submit(screen.getByRole('button', { name: /submit visit request/i }).closest('form')!);

describe('requesting a site visit', () => {
  it('asks for no reason on an ordinary visit, and sends none', async () => {
    const { onRequestVisit } = renderView();
    await openForm('routine');
    expect(screen.queryByLabelText(/why can this not wait/i)).toBeNull();
    submit();
    expect(onRequestVisit).toHaveBeenCalledTimes(1);
    expect(onRequestVisit.mock.calls[0]![0]).toMatchObject({ visitType: 'routine', emergencyReason: undefined });
  });

  it('asks why an emergency visit cannot wait, and will not send it without an answer', async () => {
    const { onRequestVisit } = renderView();
    await openForm('emergency');
    expect(screen.getByLabelText(/why can this not wait/i)).toBeInTheDocument();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(/why this cannot wait/i);
    expect(onRequestVisit).not.toHaveBeenCalled();
  });

  it('asks for more when the answer is too short', async () => {
    const { onRequestVisit } = renderView();
    await openForm('emergency');
    fill(screen.getByLabelText(/why can this not wait/i), 'cracks');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 10 characters/i);
    expect(onRequestVisit).not.toHaveBeenCalled();
  });

  it('sends the reason, trimmed, with an emergency visit', async () => {
    const { onRequestVisit } = renderView();
    await openForm('emergency');
    fill(screen.getByLabelText(/why can this not wait/i), '  The retaining wall has moved after the rain  ');
    submit();
    expect(onRequestVisit).toHaveBeenCalledTimes(1);
    expect(onRequestVisit.mock.calls[0]![0]).toMatchObject({ visitType: 'emergency', emergencyReason: 'The retaining wall has moved after the rain' });
  });
});
