'use client';

import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { gmailUrl, mailtoUrl, useEmailActions, useEmailStatus, type EmailContact, type EmailDraft, type EmailParty, type PrepareRequest } from '@/lib/instruction-emails';
import { formatDateTime } from '@/lib/format';
import { useSave } from '@/lib/use-save';

const STATE_TEXT: Record<EmailContact['state'], string> = {
  not_prepared: 'Not emailed',
  prepared: 'Email ready, not sent yet',
  draft_opened: 'Draft opened, waiting for you to confirm it was sent',
  sent_confirmed: 'Sent',
  sent_platform: 'Sent from the platform',
  copy_only: 'Copy only',
};

const PARTY_LABEL: Record<EmailParty, string> = { contractor: 'Contractor', client: 'Client', beneficiary: 'Beneficiary' };
const PARTIES: EmailParty[] = ['contractor', 'client', 'beneficiary'];

function sentText(contact: EmailContact): string {
  const when = contact.confirmedAt ? formatDateTime(contact.confirmedAt) : '';
  if (contact.state === 'sent_confirmed') return `Sent${contact.confirmedByName ? `, confirmed by ${contact.confirmedByName}` : ''}${when ? `, ${when}` : ''}`;
  if (contact.state === 'sent_platform') return `Sent from the platform${when ? `, ${when}` : ''}`;
  if (contact.state === 'copy_only') return contact.copiedOn.length > 0 ? `Copied on ${contact.copiedOn.join(', ')}'s email` : 'Copy only, and no colleague of theirs is emailed, so nothing goes to them';
  return STATE_TEXT[contact.state];
}

function Row({ contact, draft, busy, onPrepare, onOpened, onSent, onPlatform }: { contact: EmailContact; draft: EmailDraft | undefined; busy: boolean; onPrepare: () => void; onOpened: (emailId: string) => void; onSent: (emailId: string) => void; onPlatform: (emailId: string) => void }) {
  const done = contact.state === 'sent_confirmed' || contact.state === 'sent_platform';
  const button = 'pcpc-btn pcpc-btn-secondary min-h-11 text-xs';
  return (
    <li className="space-y-2 rounded-md border border-border bg-sunken/40 p-3 text-xs">
      <div>
        <div className="font-bold text-foreground">{contact.name}</div>
        <div className="text-muted-foreground">{contact.email}</div>
      </div>
      <p className={done ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{sentText(contact)}</p>
      {contact.party !== 'contractor' && contact.state === 'not_prepared' && (
        <button type="button" className={button} disabled={busy} onClick={onPrepare} aria-label={`Prepare the email to ${contact.name}`}>
          Prepare email
        </button>
      )}
      {draft && !done && (
        <div className="flex flex-wrap gap-2">
          <a className={button} href={mailtoUrl(draft, draft.cc)} onClick={() => onOpened(draft.emailId)} aria-label={`Open the email to ${contact.name} in my mail app`}>
            Open in my mail app
          </a>
          <a className={button} href={gmailUrl(draft, draft.cc)} target="_blank" rel="noopener noreferrer" onClick={() => onOpened(draft.emailId)} aria-label={`Open the email to ${contact.name} in Gmail`}>
            Open in Gmail
          </a>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" disabled={busy} onClick={() => onSent(draft.emailId)} aria-label={`I sent the email to ${contact.name}`}>
            I sent it
          </button>
          <button type="button" className={button} disabled={busy} onClick={() => onPlatform(draft.emailId)} aria-label={`Send the email to ${contact.name} from the platform instead`}>
            Send from the platform instead
          </button>
        </div>
      )}
    </li>
  );
}

/**
 * The email to the contractor. Each contractor representative gets their own email with their own link, ready to open in the issuer's
 * mail app or Gmail. "Prepare" makes fresh drafts (an earlier one nobody confirmed is replaced); the panel then says who has been emailed.
 * With `autoPrepare` the drafts are made as soon as it opens, which is what happens right after an instruction is issued.
 */
export function InstructionEmailPanel({ projectId, instructionId, autoPrepare = false, heading = 'Email the parties', remindFirst = false }: { projectId: string; instructionId: string; autoPrepare?: boolean; heading?: string; remindFirst?: boolean }) {
  const status = useEmailStatus(projectId, instructionId);
  const { prepare, opened, confirm, send } = useEmailActions(projectId, instructionId);
  const save = useSave();
  const [prepared, setPrepared] = useState<EmailDraft[]>([]);
  const started = useRef(false);

  /** Keeps every draft made so far; a new one for the same person replaces the older one. */
  const keep = (made: EmailDraft[]) => setPrepared((current) => [...current.filter((entry) => !made.some((m) => m.contactUserId === entry.contactUserId)), ...made]);
  const makeDrafts = (request?: PrepareRequest) => {
    void save(async () => {
      keep((await prepare.mutateAsync(request)).drafts);
    }, 'The email is ready.').catch(() => undefined);
  };

  useEffect(() => {
    if (autoPrepare && !started.current) {
      started.current = true;
      void prepare
        .mutateAsync()
        .then((result) => keep(result.drafts))
        .catch(() => undefined);
    }
    // Drafts are made once, when the panel opens after issuing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrepare]);

  const contacts = status.data?.contacts ?? [];
  const busy = confirm.isPending || send.isPending;
  const draftFor = (emailId: string | null) => (emailId ? prepared.find((entry) => entry.emailId === emailId) : undefined);

  return (
    <section aria-label={heading} className="space-y-2">
      <div className="pcpc-eyebrow">{heading}</div>
      <p className="text-xs text-muted-foreground">
        Each person has their own email with their own secure link. The email opens in your mail app, copies the project team, and you press Send yourself. The contractor’s representatives are prepared for you; prepare the client’s and the beneficiary’s when they need to know.
      </p>
      {status.isPending ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : contacts.length === 0 ? (
        <p className="text-xs text-muted-foreground">There is no contractor, client or beneficiary representative on this project to email yet.</p>
      ) : (
        <div className="space-y-3">
          {PARTIES.filter((party) => contacts.some((contact) => contact.party === party)).map((party) => (
            <div key={party} className="space-y-2">
              <div className="text-xs font-bold text-foreground">{PARTY_LABEL[party]}</div>
              <ul className="space-y-2">
                {contacts
                  .filter((contact) => contact.party === party)
                  .map((contact) => (
                    <Row
                      key={contact.contactUserId}
                      contact={contact}
                      draft={draftFor(contact.emailId)}
                      busy={busy || prepare.isPending}
                      onPrepare={() => makeDrafts({ userIds: [contact.contactUserId] })}
                      onOpened={(emailId) => void opened.mutateAsync(emailId).catch(() => undefined)}
                      onSent={(emailId) => void save(async () => void (await confirm.mutateAsync(emailId)), 'Recorded as sent.').catch(() => undefined)}
                      onPlatform={(emailId) => void save(async () => void (await send.mutateAsync(emailId)), 'The email was sent from the platform.').catch(() => undefined)}
                    />
                  ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {contacts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={prepare.isPending} onClick={() => makeDrafts()}>
            {contacts.some((contact) => contact.party === 'contractor' && contact.state === 'not_prepared') ? 'Prepare the email' : 'Prepare the email again'}
          </button>
          {contacts.some((contact) => contact.party === 'contractor' && contact.state !== 'not_prepared' && contact.state !== 'copy_only') && (
            <button
              type="button"
              className={`pcpc-btn min-h-11 text-xs ${remindFirst ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}
              disabled={prepare.isPending}
              onClick={() => makeDrafts({ parties: ['contractor'], reminder: true })}
            >
              Prepare a reminder
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Opens right after an instruction is issued, so the email goes out while the instruction is fresh. */
export function EmailContractorDialog({ projectId, instructionId, onClose }: { projectId: string; instructionId: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-6" role="dialog" aria-modal="true" aria-label="Email the parties">
      <div className="pcpc-card flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border bg-sunken/40 p-4">
          <div className="flex items-center gap-2">
            <Icon name="clipboard" className="size-5 text-primary" />
            <h3 className="font-bold text-foreground">The instruction is issued</h3>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Icon name="close" className="size-5" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
          <InstructionEmailPanel projectId={projectId} instructionId={instructionId} autoPrepare />
          <div className="flex justify-end">
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
