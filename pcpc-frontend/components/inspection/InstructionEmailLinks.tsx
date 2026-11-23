'use client';

import { useLinkContacts, useRenewLink, useRevokeLinks } from '@/lib/email-links';
import { formatDateTime, roleLabel } from '@/lib/format';
import { useSave } from '@/lib/use-save';
import type { ApiLinkContact } from '@/types/api';

function Row({ contact, busy, onRevoke, onRenew }: { contact: ApiLinkContact; busy: boolean; onRevoke: () => void; onRenew: () => void }) {
  const opened = contact.lastOpenedAt ? `Last opened ${formatDateTime(contact.lastOpenedAt)} (${contact.openCount} time${contact.openCount === 1 ? '' : 's'})` : 'Not opened yet';
  return (
    <li className="space-y-2 rounded-md border border-border bg-sunken/40 p-3 text-xs">
      <div>
        <div className="font-bold text-foreground">{contact.fullName}</div>
        <div className="text-muted-foreground">{`${contact.roleKey ? roleLabel(contact.roleKey) : 'No longer on the project'} · ${contact.email}`}</div>
      </div>
      <div className="text-muted-foreground">
        {`Link sent ${contact.lastSentAt ? formatDateTime(contact.lastSentAt) : 'never'}. ${opened}.`}
        {contact.workingLinks > 0 ? ` ${contact.workingLinks} working link${contact.workingLinks === 1 ? '' : 's'}.` : ' No working link.'}
        {contact.hasAccount ? ' Has an account.' : ''}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={busy} onClick={onRenew} aria-label={`Send ${contact.fullName} a fresh link`}>
          Send a fresh link
        </button>
        {contact.workingLinks > 0 && (
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={busy} onClick={onRevoke} aria-label={`Withdraw ${contact.fullName}'s links`}>
            Withdraw links
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * For the project manager and administrators: who was emailed a link to this instruction (people who read by email alone), whether they
 * opened it, and the means to withdraw a link or send a fresh one. A withdrawn link is never brought back; a fresh one is a new link.
 */
export function InstructionEmailLinks({ projectId, instructionId }: { projectId: string; instructionId: string }) {
  const contacts = useLinkContacts(projectId, instructionId, true);
  const revoke = useRevokeLinks(projectId, instructionId);
  const renew = useRenewLink(projectId, instructionId);
  const save = useSave();
  const list = contacts.data?.contacts ?? [];
  if (!contacts.isPending && list.length === 0) return null;

  const run = (action: () => Promise<unknown>, done: string) => () => {
    void save(async () => {
      await action();
    }, done).catch(() => undefined);
  };

  return (
    <section aria-label="Email links" className="space-y-2">
      <div className="pcpc-eyebrow">Email links</div>
      <p className="text-xs text-muted-foreground">People who read this instruction by email, without signing in.</p>
      {contacts.isPending ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : (
        <ul className="space-y-2">
          {list.map((contact) => (
            <Row
              key={contact.userId}
              contact={contact}
              busy={revoke.isPending || renew.isPending}
              onRevoke={run(() => revoke.mutateAsync(contact.userId), 'Links withdrawn.')}
              onRenew={run(() => renew.mutateAsync(contact.userId), 'A fresh link is on its way by email.')}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
