import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AddSitePersonDialog } from '@/components/people/AddSitePersonDialog';
import { QrCode } from '@/components/people/QrCode';
import type { ProjectDetail } from '@/types/api';

const mutate = vi.hoisted(() => vi.fn());
vi.mock('@/lib/queries', () => ({ useAddSitePerson: () => ({ mutateAsync: mutate }) }));
vi.mock('@/components/admin/AddProjectOrganisationDialog', () => ({ AddProjectOrganisationDialog: ({ onClose }: { onClose: () => void }) => <button type="button" onClick={onClose}>New organisation form</button> }));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<void>) => work() }));

const project = {
  id: 'p',
  organisations: [
    { id: 'po-contractor', organisationId: 'o1', organisationName: 'Mwangi Builders', projectRole: 'contractor' },
    { id: 'po-client', organisationId: 'o2', organisationName: 'County Government', projectRole: 'client' },
  ],
} as unknown as Pick<ProjectDetail, 'id' | 'organisations'>;

const user = () => userEvent.setup({ delay: null });

beforeEach(() => mutate.mockReset());

describe('the QR code', () => {
  it('is an image with a label, drawn on this page', () => {
    render(<QrCode value="https://pcpc.example/accept-invite?token=abc" label="Invitation for Joseph" />);
    expect(screen.getByRole('img', { name: 'Invitation for Joseph' })).toBeInTheDocument();
  });
});

describe('Add person on site', () => {
  it('offers the clerk of works the contractor representative only, and the project manager all three', () => {
    const { unmount } = render(<AddSitePersonDialog project={project} allKinds={false} onClose={vi.fn()} />);
    expect(screen.getByRole('option', { name: /Contractor Rep/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Client Rep/i })).toBeNull();
    unmount();
    render(<AddSitePersonDialog project={project} allKinds onClose={vi.fn()} />);
    expect(screen.getByRole('option', { name: /Client Rep/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Beneficiary Rep/i })).toBeInTheDocument();
  });

  it('asks for a name and an email, and sends nothing without them', async () => {
    render(<AddSitePersonDialog project={project} allKinds onClose={vi.fn()} />);
    await user().click(screen.getByRole('button', { name: 'Add person' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/full name/i);
    await user().type(screen.getByLabelText(/Full name/), 'Joseph Mwangi');
    await user().click(screen.getByRole('button', { name: 'Add person' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/email/i);
    expect(mutate).not.toHaveBeenCalled();
  });

  it('adds the person, then shows the invitation as a code with Share and Copy', async () => {
    mutate.mockResolvedValue({ userId: 'u', memberId: 'm', fullName: 'Joseph Mwangi', roleKey: 'contractor_representative', invite: { token: 'tok123', expiresAt: '2026-12-01T00:00:00Z', emailed: false } });
    const onClose = vi.fn();
    render(<AddSitePersonDialog project={project} allKinds={false} onClose={onClose} />);
    const u = user();
    await u.type(screen.getByLabelText(/Full name/), 'Joseph Mwangi');
    await u.type(screen.getByLabelText(/Email/), 'joseph@builder.test');
    await u.type(screen.getByLabelText(/Phone/), '0712345678');
    await u.click(screen.getByRole('button', { name: 'Add person' }));
    expect(mutate).toHaveBeenCalledWith({ fullName: 'Joseph Mwangi', email: 'joseph@builder.test', roleKey: 'contractor_representative', projectOrganisationId: 'po-contractor', phone: '0712345678' });
    expect(await screen.findByRole('img', { name: /Invitation for Joseph Mwangi/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByText(/No email was sent/)).toBeInTheDocument();
  });

  it('says so when the project has no organisation for that role', () => {
    render(<AddSitePersonDialog project={{ id: 'p', organisations: [] } as unknown as Pick<ProjectDetail, 'id' | 'organisations'>} allKinds={false} onClose={vi.fn()} />);
    expect(screen.getByText(/has no .* organisation yet/i)).toBeInTheDocument();
  });
});

describe('the clerk of works and the organisation', () => {
  const two = {
    id: 'p',
    organisations: [
      { id: 'po-other', organisationId: 'o9', organisationName: 'Other Consult', organisationType: 'other', projectRole: 'consultant' },
      { id: 'po-pleng', organisationId: 'o0', organisationName: 'PLENG Ltd', organisationType: 'pleng', projectRole: 'consultant' },
      { id: 'po-client', organisationId: 'o7', organisationName: 'County Government', organisationType: 'client', projectRole: 'client' },
      { id: 'po-c1', organisationId: 'o1', organisationName: 'Mwangi Builders', projectRole: 'contractor' },
      { id: 'po-c2', organisationId: 'o3', organisationName: 'Kamau Construction', projectRole: 'contractor' },
    ],
  } as unknown as Pick<ProjectDetail, 'id' | 'organisations'>;

  it('offers the clerk of works to the project manager only', () => {
    const { unmount } = render(<AddSitePersonDialog project={two} allKinds={false} onClose={vi.fn()} />);
    expect(screen.queryByRole('option', { name: /Clerk of Works/i })).toBeNull();
    unmount();
    render(<AddSitePersonDialog project={two} allKinds onClose={vi.fn()} />);
    expect(screen.getByRole('option', { name: /Clerk of Works/i })).toBeInTheDocument();
  });

  it('offers a consultant too, under PLENG by default', async () => {
    render(<AddSitePersonDialog project={two} allKinds onClose={vi.fn()} />);
    await user().selectOptions(screen.getByLabelText(/^Role/), 'consultant');
    expect(screen.getByLabelText(/^Organisation/)).toHaveValue('po-pleng');
  });

  it('starts a clerk of works under PLENG, and lets the organisation be changed', async () => {
    mutate.mockResolvedValue({ userId: 'u', memberId: 'm', fullName: 'Ann Wanjiru', roleKey: 'clerk_of_works', invite: { token: 't', expiresAt: 'x', emailed: true } });
    render(<AddSitePersonDialog project={two} allKinds onClose={vi.fn()} />);
    const u = user();
    await u.selectOptions(screen.getByLabelText(/^Role/), 'clerk_of_works');
    expect(screen.getByLabelText(/^Organisation/)).toHaveValue('po-pleng');
    // Who they work for: PLENG or the client, never a contractor or another consultant.
    expect(screen.queryByRole('option', { name: /Mwangi Builders|Other Consult/ })).toBeNull();
    expect(screen.getByRole('option', { name: /County Government/ })).toBeInTheDocument();
    await u.type(screen.getByLabelText(/Full name/), 'Ann Wanjiru');
    await u.type(screen.getByLabelText(/Email/), 'ann@pleng.test');
    await u.click(screen.getByRole('button', { name: 'Add person' }));
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ roleKey: 'clerk_of_works', projectOrganisationId: 'po-pleng' }));
  });

  it('makes a contractor representative choose which contractor', async () => {
    render(<AddSitePersonDialog project={two} allKinds onClose={vi.fn()} />);
    const u = user();
    expect(screen.getByLabelText(/^Organisation/)).toHaveValue('');
    await u.type(screen.getByLabelText(/Full name/), 'Joseph Mwangi');
    await u.type(screen.getByLabelText(/Email/), 'j@b.test');
    await u.click(screen.getByRole('button', { name: 'Add person' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/choose their organisation/i);
    expect(mutate).not.toHaveBeenCalled();
  });

  it('offers a new organisation only to someone who may add one, and comes back to the form', async () => {
    const { unmount } = render(<AddSitePersonDialog project={two} allKinds onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /add a new organisation/i })).toBeNull();
    unmount();
    render(<AddSitePersonDialog project={two} allKinds organisationAdder={{ mayCreate: true, isAdministrator: false }} onClose={vi.fn()} />);
    const u = user();
    await u.type(screen.getByLabelText(/Full name/), 'Joseph Mwangi');
    await u.click(screen.getByRole('button', { name: /add a new organisation/i }));
    await u.click(screen.getByRole('button', { name: 'New organisation form' }));
    expect(screen.getByLabelText(/Full name/)).toHaveValue('Joseph Mwangi');
  });
});
