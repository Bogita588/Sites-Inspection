import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api';
import { ToastProvider } from '@/lib/toast';
import { useSave } from '@/lib/use-save';

function Harness({ work, message = 'Saved.' }: { work: () => Promise<void | { warning: string }>; message?: string }) {
  const save = useSave();
  return <button onClick={() => void save(work, message).catch(() => screen.getByTestId('rethrown').setAttribute('data-hit', 'yes'))}>go</button>;
}
const renderHarness = (work: () => Promise<void | { warning: string }>) =>
  render(<ToastProvider><Harness work={work} /><span data-testid="rethrown" /></ToastProvider>);

describe('useSave', () => {
  it('tells the person when a save worked', async () => {
    renderHarness(async () => {});
    await userEvent.setup().click(screen.getByText('go'));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
  });

  it('explains a failure in plain words, and rethrows so the form stays open', async () => {
    renderHarness(async () => { throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'no' }); });
    await userEvent.setup().click(screen.getByText('go'));
    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have permission to do that.');
    await waitFor(() => expect(screen.getByTestId('rethrown')).toHaveAttribute('data-hit', 'yes'));
  });

  it('reports a partial success as a warning, not as a clean success', async () => {
    renderHarness(async () => ({ warning: 'DEF-0001 was saved, but its photo did not upload.' }));
    await userEvent.setup().click(screen.getByText('go'));
    expect(await screen.findByRole('alert')).toHaveTextContent('DEF-0001 was saved, but its photo did not upload.');
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });
});
