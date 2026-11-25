import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ api: vi.fn().mockResolvedValue({ url: 'https://files.test/x' }), isApiError: () => false }));

import { DecideSuggestionDialog } from '@/components/suggestions/DecideSuggestionDialog';
import { NewSuggestionDialog } from '@/components/suggestions/NewSuggestionDialog';
import { ImageViewer } from '@/components/ui/ImageViewer';
import { Modal } from '@/components/ui/Modal';

describe('forms on the shared dialog', () => {
  it('opens as a named dialog, locks the page behind it, and gives the page back when it closes', () => {
    const { unmount } = render(<DecideSuggestionDialog reference="SUG-001" decision="declined" onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: /Close this suggestion with no instruction/ })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
  });

  it('closes on Escape and from the Close button, which was missing from some of these dialogs', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<NewSuggestionDialog onBehalf={false} siteVisits={[]} onSave={vi.fn()} onClose={onClose} />);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('moves focus into the form so the keyboard starts on a field', () => {
    render(<DecideSuggestionDialog reference="SUG-001" decision="declined" onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText(/Reason/)).toHaveFocus();
  });

  it('is a bottom sheet that fits the visible screen, not the tall one', () => {
    render(<DecideSuggestionDialog reference="SUG-001" decision="noted" onConfirm={vi.fn()} onClose={vi.fn()} />);
    const panel = screen.getByRole('dialog');
    expect(panel.className).toContain('max-h-[92dvh]');
    expect(panel.className).not.toMatch(/\d+vh\]/);
  });

  it('still asks for a reason before declining', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<DecideSuggestionDialog reference="SUG-001" decision="declined" onConfirm={onConfirm} onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Close it' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Say why no instruction will be written.');
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('a heading with badges', () => {
  it('shows the heading, and the title still names the dialog', () => {
    render(<Modal title="Instruction INS-0001" heading={<><span>INS-0001</span><span>Issued</span></>} onClose={vi.fn()}>body</Modal>);
    expect(screen.getByRole('dialog', { name: /INS-0001 Issued/ })).toBeInTheDocument();
  });
});

describe('a photo opened over a dialog', () => {
  it('closes on Escape without closing the dialog beneath it', async () => {
    const user = userEvent.setup();
    const closeDialog = vi.fn();
    const closeViewer = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Modal title="Observation OBS-1" onClose={closeDialog}>
          <button type="button">A field</button>
          <ImageViewer projectId="p" items={[{ id: 'p1', name: 'wall.jpg' }]} index={0} onIndexChange={vi.fn()} onClose={closeViewer} />
        </Modal>
      </QueryClientProvider>,
    );
    await user.keyboard('{Escape}');
    expect(closeViewer).toHaveBeenCalledTimes(1);
    expect(closeDialog).not.toHaveBeenCalled();
  });
});
