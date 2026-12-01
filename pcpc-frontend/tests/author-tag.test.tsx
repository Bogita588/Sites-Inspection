import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AuthorTag } from '@/components/sim/AuthorTag';

const writer = { fullName: 'Grace Wanjiru', role: 'consultant' };
const issuer = { fullName: 'Peter Otieno', role: 'project_manager' };

describe('who is behind an entry', () => {
  it('names the writer and, on its own line, the person who issued it, each by real name with role and date', () => {
    render(<AuthorTag person={writer} at="2026-12-01T10:08:00Z" issuedBy={issuer} issuedAt="2026-12-01T11:30:00Z" />);
    const tag = screen.getByTestId('author-tag');
    const lines = within(tag).getAllByText(/by/);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveTextContent(/^Written by Grace Wanjiru/);
    expect(lines[1]).toHaveTextContent(/^Issued by Peter Otieno/);
    expect(within(tag).getByText('Peter Otieno').tagName).toBe('SPAN');
  });

  it('has no issuer line for something not issued yet', () => {
    render(<AuthorTag person={writer} at="2026-12-01T10:08:00Z" />);
    expect(screen.getByTestId('author-tag')).not.toHaveTextContent(/Issued by/);
  });

  it('says "Suggested by" for a suggestion, and who it was for when written on someone\'s behalf', () => {
    render(<AuthorTag label="Suggested by" person={{ fullName: 'Cy Client', role: 'client_representative' }} at="2026-12-01T10:08:00Z" forName="Demo Primary School" />);
    expect(screen.getByTestId('author-tag')).toHaveTextContent(/^Suggested by Cy Client/);
    expect(screen.getByTestId('author-tag')).toHaveTextContent('for Demo Primary School');
  });
});
