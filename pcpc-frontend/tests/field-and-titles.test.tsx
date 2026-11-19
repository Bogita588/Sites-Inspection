import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Field } from '@/components/ui/Field';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { pageTitle } from '@/lib/page-title';

describe('a form field', () => {
  it('connects the label, the hint and the error to its control', () => {
    render(<Field label="Email" hint="The address you sign in with." error="Enter a valid email address."><input type="email" /></Field>);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAccessibleDescription('The address you sign in with. Enter a valid email address.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
  });

  it('keeps the hint out of the label, so the name of the field stays short', () => {
    render(<Field label="Project ID" hint="From the company project list, for example MF-02-24."><input /></Field>);
    expect(screen.getByRole('textbox', { name: 'Project ID' })).toBeInTheDocument();
  });

  it('announces a required field as required, without reading the star aloud', () => {
    render(<Field label="Name" required><input /></Field>);
    const input = screen.getByRole('textbox', { name: 'Name (required)' });
    expect(input).toHaveAttribute('aria-required', 'true');
  });

  it('works with a select, a text area and a password box', () => {
    render(<>
      <Field label="Role"><select><option>One</option></select></Field>
      <Field label="Notes"><textarea /></Field>
      <Field label="Password"><PasswordInput /></Field>
    </>);
    expect(screen.getByRole('combobox', { name: 'Role' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Notes' })).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  });

  it('still wraps anything else in its label, as before', () => {
    render(<Field label="Discipline" hint="Pick one."><div><input aria-label="a" /><input aria-label="b" /></div></Field>);
    expect(screen.getByText('Discipline')).toBeInTheDocument();
    expect(screen.getByText('Pick one.')).toBeInTheDocument();
  });
});

describe('page titles', () => {
  const project = { name: 'Githumu Hospital', reference: 'MF-55-26' };
  it('say what the page is, which project, and the product', () => {
    expect(pageTitle('/projects', null)).toBe('Projects · Pleng Project Control');
    expect(pageTitle('/projects/githumu-hospital', project)).toBe('Overview · Githumu Hospital · Pleng Project Control');
    expect(pageTitle('/projects/githumu-hospital/observations', project)).toBe('Observations · Githumu Hospital · Pleng Project Control');
    expect(pageTitle('/projects/githumu-hospital/progress/instructions', project)).toBe('Instructions to work through · Githumu Hospital · Pleng Project Control');
    expect(pageTitle('/projects/githumu-hospital/sim/abc', project)).toBe('Inspection page · Githumu Hospital · Pleng Project Control');
  });

  it('name the other screens, and never leave a page without a title', () => {
    expect(pageTitle('/oversight')).toBe('Management · Pleng Project Control');
    expect(pageTitle('/administration/users')).toBe('People · Pleng Project Control');
    expect(pageTitle('/administration/emails')).toBe('Email log · Pleng Project Control');
    expect(pageTitle('/account')).toBe('My account · Pleng Project Control');
    expect(pageTitle('/somewhere-new')).toBe('Pleng Project Control');
    expect(pageTitle('/projects/x/new-thing', null)).toBe('Project · Pleng Project Control');
  });
});
