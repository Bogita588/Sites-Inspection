'use client';

import { useState } from 'react';

import { AddProjectOrganisationDialog } from '@/components/admin/AddProjectOrganisationDialog';
import { QrCode } from '@/components/people/QrCode';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ORG_ROLE_LABEL, roleLabel } from '@/lib/format';
import { useAddSitePerson } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ProjectDetail } from '@/types/api';

const ROLE_ORGANISATION: Record<string, string> = { consultant: 'consultant', contractor_representative: 'contractor', client_representative: 'client', beneficiary_representative: 'beneficiary' };

/** The invitation page for a token, on this site. */
export const inviteLink = (token: string) => `${window.location.origin}/accept-invite?token=${encodeURIComponent(token)}`;

/** The invitation as a QR code and a Share button, for a person added on site. Also opened again later from the Team page. */
export function InvitationDialog({ title, fullName, token, emailed, added = false, onClose }: { title: string; fullName: string; token: string; emailed: boolean; added?: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const link = inviteLink(token);

  async function share() {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'PCPC invitation', text: 'Your invitation to PCPC. Open this link to set your password.', url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // The person closed the share sheet: nothing to do.
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm"><span className="font-bold">{fullName}</span>{added ? ' is on the project. ' : ' has not set a password yet. '}Let them scan this code, or share the link, to set their own password on their phone.</p>
        <div className="flex justify-center"><QrCode value={link} label={`Invitation for ${fullName}`} /></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 flex-1" onClick={() => void share()}>Share link</button>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1" onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); }}>{copied ? 'Copied' : 'Copy link'}</button>
        </div>
        <p className="text-xs text-muted-foreground">{emailed ? 'The same invitation was emailed to them.' : 'No email was sent. Use the code or the link.'} The link works once for the first password and then expires.{added ? ' If you close this, open Team and choose "Show invitation" beside their name to get a new one.' : ' Any earlier link no longer works.'}</p>
        <div className="flex justify-end border-t border-border pt-3"><button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Done</button></div>
      </div>
    </Modal>
  );
}

/**
 * Registers a person on site: the clerk of works, or a contractor, client or beneficiary representative. The clerk of works may register a
 * contractor's representative only; the project manager and the Project Lead may register all four. A clerk of works starts under PLENG's own
 * organisation (it can be changed); a representative must be placed under their organisation, which can be added from here when the person may. When it is done the invitation is shown as a
 * QR code and a Share button, so the person sets their own password on their own phone while standing there.
 */
export function AddSitePersonDialog({ project, allKinds, organisationAdder, onClose }: { project: Pick<ProjectDetail, 'id' | 'organisations'>; allKinds: boolean; /** Present when this person may add a new organisation to the project from here. */ organisationAdder?: { mayCreate: boolean; isAdministrator: boolean }; onClose: () => void }) {
  const save = useSave();
  const add = useAddSitePerson(project.id);
  const roles = allKinds ? ['contractor_representative', 'clerk_of_works', 'consultant', 'client_representative', 'beneficiary_representative'] : ['contractor_representative'];
  const [roleKey, setRoleKey] = useState(roles[0]!);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [organisationId, setOrganisationId] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [addingOrganisation, setAddingOrganisation] = useState(false);
  const [done, setDone] = useState<{ fullName: string; token: string; emailed: boolean } | null>(null);

  // A clerk of works is placed under the client on the project (the server does that); the choice here is who they work for.
  const organisations = roleKey === 'clerk_of_works' ? project.organisations.filter((o) => o.organisationType === 'pleng' || o.organisationType === 'client') : project.organisations.filter((o) => o.projectRole === ROLE_ORGANISATION[roleKey]);
  // A clerk of works starts under PLENG's own organisation. A representative must be placed deliberately, unless there is only one choice.
  const staff = roleKey === 'clerk_of_works' || roleKey === 'consultant';
  const usual = staff ? organisations.find((o) => o.organisationType === 'pleng') ?? organisations.find((o) => /pleng/i.test(o.organisationName)) : undefined;
  const chosen = organisations.find((o) => o.id === organisationId) ?? usual ?? (organisations.length === 1 ? organisations[0] : undefined);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (fullName.trim().length < 2) return setProblem('Write their full name.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setProblem('Write an email address: it is what they sign in with.');
    if (!chosen) return setProblem('Choose their organisation.');
    setProblem(null);
    setSaving(true);
    try {
      let result: Awaited<ReturnType<typeof add.mutateAsync>> | undefined;
      await save(async () => {
        result = await add.mutateAsync({ fullName: fullName.trim(), email: email.trim(), roleKey, projectOrganisationId: chosen.id, ...(phone.trim() ? { phone: phone.trim() } : {}), ...(jobTitle.trim() ? { jobTitle: jobTitle.trim() } : {}) });
      }, 'Person added to the project.');
      if (result) setDone({ fullName: result.fullName, token: result.invite.token, emailed: result.invite.emailed });
    } catch {
      // The reason was shown. The form stays as it was.
    } finally {
      setSaving(false);
    }
  }

  if (addingOrganisation && organisationAdder) {
    return <AddProjectOrganisationDialog projectId={project.id} attachedOrganisationIds={project.organisations.map((o) => o.organisationId)} mayCreate={organisationAdder.mayCreate} isAdministrator={organisationAdder.isAdministrator} onClose={() => setAddingOrganisation(false)} />;
  }

  if (done) return <InvitationDialog title="Person added" fullName={done.fullName} token={done.token} emailed={done.emailed} added onClose={onClose} />;

  return (
    <Modal title="Add person on site" onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <p className="text-xs text-muted-foreground">For a clerk of works, a consultant, or a contractor, client or beneficiary representative, who needs to write on this project. They are added to this project and invited to set their own password.</p>
        <Field label="Role" required>
          <select value={roleKey} onChange={(event) => { setRoleKey(event.target.value); setOrganisationId(''); }} className="pcpc-input">
            {roles.map((key) => <option key={key} value={key}>{roleLabel(key)}</option>)}
          </select>
        </Field>
        <Field label="Organisation" required hint={organisations.length === 0 ? `This project has no ${ORG_ROLE_LABEL[ROLE_ORGANISATION[roleKey] as keyof typeof ORG_ROLE_LABEL] ?? 'matching'} organisation yet. ${organisationAdder ? 'Add it below.' : 'The project manager adds it first.'}` : roleKey === 'clerk_of_works' ? 'Who they work for: PLENG unless the client employs them. On the project they sit under the client.' : staff ? 'PLENG unless they work for another consultant.' : undefined}>
          <select value={chosen?.id ?? ''} onChange={(event) => setOrganisationId(event.target.value)} className="pcpc-input" disabled={organisations.length === 0}>
            {organisations.length !== 1 && <option value="">Choose an organisation</option>}
            {organisations.map((o) => <option key={o.id} value={o.id}>{o.organisationName}</option>)}
          </select>
        </Field>
        {organisationAdder && !staff && <button type="button" onClick={() => setAddingOrganisation(true)} className="pcpc-btn pcpc-btn-secondary -mt-2 min-h-11 text-sm">Organisation not listed? Add a new organisation</button>}
        <Field label="Full name" required><input value={fullName} onChange={(event) => setFullName(event.target.value)} className="pcpc-input" autoComplete="off" /></Field>
        <Field label="Email" required hint="They sign in with it.">
          <input type="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} className="pcpc-input" autoComplete="off" />
        </Field>
        <Field label="Phone" hint="So the team can reach them.">
          <input type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="pcpc-input" autoComplete="off" />
        </Field>
        <Field label="Job title"><input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} className="pcpc-input" autoComplete="off" /></Field>
        {problem && <p role="alert" className="text-sm font-semibold text-danger">{problem}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Adding...' : 'Add person'}</button>
        </div>
      </form>
    </Modal>
  );
}
