'use client';

import { useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { CopyBox } from '@/components/ui/CopyBox';
import { Modal } from '@/components/ui/Modal';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import { guestLink, useCreateGuestPage, useExtendGuestPage, useGuestPages, useRevokeGuestPage } from '@/lib/guest-pages';
import type { ApiCreatedGuestPage, ApiGuestPage, GuestAudience, ProjectMember } from '@/types/api';

const AUDIENCE_BY_ROLE: Record<string, GuestAudience> = {
  contractor_representative: 'contractor',
  client_representative: 'client',
  beneficiary_representative: 'beneficiary',
  clerk_of_works: 'clerk',
};
const AUDIENCE_LABEL: Record<GuestAudience, string> = { contractor: 'Contractor', client: 'Client', beneficiary: 'Beneficiary', clerk: 'Clerk of works' };
const STATE_TONE = { valid: 'success', revoked: undefined, expired: 'warning' } as const;
const STATE_LABEL = { valid: 'Working', revoked: 'Withdrawn', expired: 'Expired' } as const;

/**
 * The project manager's panel for one inspection: one guest page per outside contact (contractor, client, beneficiary). Each works for 60
 * days and can be extended or withdrawn. The link is shown once, when the page is made, because only a code of it is kept.
 */
export function GuestPagesDialog({ projectId, visitId, reference, members, onClose }: { projectId: string; visitId: string; reference: string; members: ProjectMember[]; onClose: () => void }) {
  const pages = useGuestPages(projectId, visitId, true);
  const create = useCreateGuestPage(projectId, visitId);
  const extend = useExtendGuestPage(projectId, visitId);
  const revoke = useRevokeGuestPage(projectId, visitId);
  const [made, setMade] = useState<ApiCreatedGuestPage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const contacts = members.filter((member) => member.status === 'active' && AUDIENCE_BY_ROLE[member.role]);
  const current = (userId: string): ApiGuestPage | undefined => (pages.data ?? []).find((page) => page.recipientUserId === userId && page.state !== 'revoked');

  async function run(work: () => Promise<unknown>): Promise<void> {
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <Modal title={`Guest pages for ${reference}`} onClose={onClose} wide>
      <div className="space-y-5">
        <p className="text-base">
          Each outside contact gets their own page for this inspection. They read the report and send suggestions. The contractor marks instructions as done, and the clerk of works checks them on site. Their replies appear on this page. A page works for 60 days.
        </p>

        {made && (
          <div role="status" className="space-y-3 rounded-lg border border-success/30 bg-success-soft p-4">
            <p className="text-base font-semibold text-success">{`Page ready for ${made.recipientName}. Copy the link and send it to them. It is shown only now.`}</p>
            <CopyBox label="Guest page link" value={guestLink(made.token)} />
            <a className="pcpc-btn pcpc-btn-secondary" href={`/api/v1/guest/${encodeURIComponent(made.token)}/pdf`} download>Download their PDF</a>
          </div>
        )}
        {problem && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-base font-semibold text-danger">{problem}</p>}

        {contacts.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-base text-muted-foreground">
            No contractor, client, beneficiary or clerk of works contact is on this project yet. Add one with &ldquo;Add person on site&rdquo;, then come back.
          </p>
        ) : (
          <ul className="space-y-3">
            {contacts.map((member) => {
              const page = current(member.userId);
              const audience = AUDIENCE_BY_ROLE[member.role]!;
              return (
                <li key={member.userId} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-base font-bold">{member.fullName}</p>
                      <p className="text-sm text-muted-foreground">{`${AUDIENCE_LABEL[audience]} · ${member.organisationName} · ${member.email}`}</p>
                    </div>
                    {page ? (
                      <Badge {...(STATE_TONE[page.state] ? { tone: STATE_TONE[page.state] } : {})}>{STATE_LABEL[page.state]}</Badge>
                    ) : (
                      <Badge>No page yet</Badge>
                    )}
                  </div>
                  {page && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {`Works until ${formatDate(page.expiresAt)} · ${page.openCount === 0 ? 'Not opened yet' : `Opened ${page.openCount} ${page.openCount === 1 ? 'time' : 'times'}, last ${formatDateTime(page.lastOpenedAt ?? page.createdAt)}`}`}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={`pcpc-btn ${page ? 'pcpc-btn-secondary' : 'pcpc-btn-primary'}`}
                      disabled={create.isPending}
                      onClick={() => void run(async () => setMade(await create.mutateAsync(member.userId)))}
                    >
                      {page ? 'Make a new link' : 'Create page'}
                    </button>
                    {page && (
                      <>
                        <button type="button" className="pcpc-btn pcpc-btn-secondary" disabled={extend.isPending} onClick={() => void run(() => extend.mutateAsync(page.id))}>Extend 60 days</button>
                        <button type="button" className="pcpc-btn pcpc-btn-ghost" disabled={revoke.isPending} onClick={() => void run(() => revoke.mutateAsync(page.id))}>Withdraw</button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
