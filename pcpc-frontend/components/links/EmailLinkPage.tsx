'use client';

import { LinkActions } from '@/components/links/LinkActions';
import { BrandMark } from '@/components/ui/Brand';
import { Spinner } from '@/components/ui/Spinner';
import { useEmailLink, useRequestNewLink } from '@/lib/email-links';
import { recordedText } from '@/lib/instruction-records';
import { formatDate, formatDateTime } from '@/lib/format';
import type { ApiLinkFile, ApiLinkView } from '@/types/api';

type Valid = Extract<ApiLinkView, { state: 'valid' }>;

const sizeText = (bytes: number) => (bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex items-center gap-3 bg-[var(--panel-dark)] px-4 py-3 text-white">
        <BrandMark className="size-8" />
        <span className="text-sm font-bold">Pleng Project Control</span>
      </header>
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">{children}</main>
    </div>
  );
}

/** Shown when the link no longer opens the instruction: it says why in words and lets the person ask for a new one. */
function NoLongerWorks({ token, state, projectName }: { token: string; state: 'revoked' | 'expired'; projectName: string }) {
  const ask = useRequestNewLink(token);
  return (
    <Shell>
      <h1 className="text-xl font-bold">{state === 'expired' ? 'This link has expired' : 'This link was withdrawn'}</h1>
      <p className="text-sm text-muted-foreground">
        {state === 'expired'
          ? `The instruction on ${projectName} was closed more than 90 days ago, so this link no longer opens it.`
          : `The project manager of ${projectName} has withdrawn this link.`}
      </p>
      {ask.isSuccess ? (
        <p role="status" className="rounded-md border border-border bg-sunken/40 p-3 text-sm">
          Thank you. The project manager has been told and can email you a new link.
        </p>
      ) : (
        <div className="space-y-2">
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11" disabled={ask.isPending} onClick={() => ask.mutate()}>
            {ask.isPending ? 'Sending your request…' : 'Send me a new one'}
          </button>
          {ask.isError && <p role="alert" className="text-sm">We could not send your request. Check your connection and try again.</p>}
        </div>
      )}
    </Shell>
  );
}

function FileRow({ file }: { file: ApiLinkFile }) {
  const thumb = file.images?.thumbUrl;
  return (
    <li className="flex items-center gap-3 rounded-md border border-border p-2">
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt={`Preview of ${file.filename}`} className="h-14 w-20 shrink-0 rounded border border-border bg-white object-contain" />
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{file.filename}</div>
        <div className="text-xs text-muted-foreground">{sizeText(file.sizeBytes)}</div>
      </div>
      <a href={file.downloadUrl} target="_blank" rel="noopener noreferrer" className="pcpc-btn pcpc-btn-secondary min-h-11 shrink-0 text-xs" aria-label={`Open ${file.filename}`}>
        Open
      </a>
    </li>
  );
}

function InstructionPage({ view, token }: { view: Valid; token: string }) {
  const { instruction: ins, project, files, acknowledgedBy, conversation } = view;
  return (
    <Shell>
      <p className="text-xs text-muted-foreground">{`Opened for ${view.contactName}`}</p>
      <div className="space-y-1">
        <a className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" href={`/api/v1/links/${encodeURIComponent(token)}/pdf`} download>
          Download the instruction (PDF)
        </a>
        <div className="pcpc-eyebrow">{`${project.reference} ${project.name}`}</div>
        <h1 className="text-xl font-bold">{`${ins.reference}: ${ins.title}`}</h1>
        <p className="text-sm">
          <span className="font-semibold">{`Status: ${ins.statusLabel}`}</span>
          {ins.typeLabel ? <span className="text-muted-foreground">{` · ${ins.typeLabel}`}</span> : null}
        </p>
        {ins.dueDate ? (
          <p className="text-sm">
            {`Due ${formatDate(ins.dueDate)}`}
            {ins.isOverdue ? <span className="font-semibold">{' · Overdue'}</span> : null}
          </p>
        ) : null}
        {ins.issuedAt ? <p className="text-xs text-muted-foreground">{`Issued ${formatDate(ins.issuedAt)}${ins.issuedByName ? ` by ${ins.issuedByName}` : ''}`}</p> : null}
      </div>

      {ins.linkEndsOn ? (
        <p role="status" className="rounded-md border border-border bg-sunken/40 p-3 text-sm">
          {`This instruction is closed. You can read it with this link until ${formatDate(ins.linkEndsOn)}.`}
        </p>
      ) : null}

      {acknowledgedBy ? (
        <p role="status" className="rounded-md border border-border bg-sunken/40 p-3 text-sm">
          {`Acknowledged by ${acknowledgedBy.name} on ${formatDateTime(acknowledgedBy.at)}.`}
          {acknowledgedBy.recordedByName && acknowledgedBy.recordedMethod ? (
            <span className="mt-1 block text-xs text-muted-foreground">{recordedText({ byName: acknowledgedBy.recordedByName, method: acknowledgedBy.recordedMethod, happenedAt: acknowledgedBy.happenedAt ?? acknowledgedBy.at })}</span>
          ) : null}
        </p>
      ) : null}

      <section aria-label="What is instructed" className="space-y-1">
        <div className="pcpc-eyebrow">What is instructed</div>
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{ins.body}</p>
      </section>

      <section aria-label="Sketches, photos and files" className="space-y-2">
        <div className="pcpc-eyebrow">Sketches, photos and files</div>
        {files.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing attached.</p>
        ) : (
          <ul className="space-y-2">
            {files.map((file) => (
              <FileRow key={file.id} file={file} />
            ))}
          </ul>
        )}
      </section>

      {conversation.length > 0 && (
        <section aria-label="Questions and replies" className="space-y-2">
          <div className="pcpc-eyebrow">Questions and replies</div>
          <ul className="space-y-2">
            {conversation.map((message) => (
              <li key={message.id} className="space-y-1 rounded-md border border-border bg-sunken/40 p-3 text-sm">
                <div className="text-xs text-muted-foreground">
                  {`${message.fromYou ? 'You' : message.authorName} · ${message.kind === 'clarification_request' ? 'Question' : message.kind === 'clarification_reply' ? 'Answer' : 'Note'} · ${formatDateTime(message.at)}`}
                </div>
                <p className="whitespace-pre-wrap">{message.body}</p>
                {message.recordedByName && message.recordedMethod ? (
                  <p className="text-xs font-semibold text-muted-foreground">{recordedText({ byName: message.recordedByName, method: message.recordedMethod, happenedAt: message.happenedAt ?? message.at })}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      <LinkActions token={token} view={view} />

      <p className="border-t border-border pt-3 text-xs text-muted-foreground">
        The link is for you alone, so please do not forward it. For anything else, contact your PLENG project manager.
      </p>
    </Shell>
  );
}

export function EmailLinkPage({ token }: { token: string }) {
  const link = useEmailLink(token);
  if (link.isPending) {
    return (
      <Shell>
        <p role="status" className="flex items-center gap-2 text-sm">
          <Spinner />
          Opening your instruction…
        </p>
      </Shell>
    );
  }
  if (link.isError) {
    return (
      <Shell>
        <h1 className="text-xl font-bold">We could not open this page</h1>
        <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
        <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11" onClick={() => void link.refetch()}>
          Try again
        </button>
      </Shell>
    );
  }
  const view = link.data;
  if (view.state === 'valid') return <InstructionPage view={view} token={token} />;
  if (view.state === 'invalid') {
    return (
      <Shell>
        <h1 className="text-xl font-bold">This link is not valid</h1>
        <p className="text-sm text-muted-foreground">Check that you copied the whole link from your email. If it still does not open, ask your PLENG project manager to send it again.</p>
      </Shell>
    );
  }
  return <NoLongerWorks token={token} state={view.state} projectName={view.projectName} />;
}
