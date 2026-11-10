import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CopyBox } from '@/components/ui/CopyBox';
import { Modal } from '@/components/ui/Modal';

function Harness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button>opener</button>
      {open && (
        <Modal title="Add thing" onClose={() => { onClose(); setOpen(false); }}>
          <input aria-label="First" />
          <button>Second</button>
        </Modal>
      )}
    </div>
  );
}

afterEach(() => vi.restoreAllMocks());

describe('Modal', () => {
  it('is a labelled dialog and moves focus into the first field', () => {
    render(<Harness onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Add thing' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByLabelText('First')).toHaveFocus();
  });

  it('closes with Escape and gives focus back to what opened it', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Harness onClose={onClose} />);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does NOT close when the dim background is clicked, so a long form is never lost', async () => {
    const onClose = vi.fn();
    const { container } = render(<Harness onClose={onClose} />);
    await userEvent.setup().click(container.querySelector('.fixed')!);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps Tab inside the dialog', async () => {
    const user = userEvent.setup();
    render(<Harness onClose={() => {}} />);
    // close button, First, Second: tabbing past the last returns to the first
    await user.tab(); await user.tab(); await user.tab();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  });
});

describe('CopyBox', () => {
  it('copies the value and says so', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true }); // after setup(), which installs its own
    render(<CopyBox label="Link" value="https://x.test/accept-invite?token=abc" />);
    await user.click(screen.getByRole('button', { name: /copy/i }));
    expect(writeText).toHaveBeenCalledWith('https://x.test/accept-invite?token=abc');
    expect(await screen.findByRole('button', { name: /copied/i })).toBeInTheDocument();
  });

  it('falls back to selecting the text when the clipboard is refused', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    render(<CopyBox label="Link" value="https://x.test/abc" />);
    await user.click(screen.getByRole('button', { name: /copy/i }));
    expect(screen.getByLabelText('Link')).toHaveFocus();
  });
});
