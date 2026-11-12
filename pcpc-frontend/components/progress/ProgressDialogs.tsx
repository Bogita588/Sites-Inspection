'use client';

import { useState } from 'react';

import { EvidencePicker } from '@/components/sim/EvidencePicker';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { formatDays, formatPercent } from '@/lib/format';
import {
  extensionDecisionProblem,
  extensionRequestProblem,
  parseDays,
  recommendationProblem,
  returnProblem,
  signOffProblem,
  verifiedValue,
} from '@/lib/progress';
import type { ApiExtension, ApiProgressReport, RecommendationStance } from '@/types/api';

/** What every one of these dialogs does with its button: refuse with a reason, or run, and stay open with everything typed on failure. */
function useAttempt(onClose: () => void) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function attempt(invalid: string | null, run: () => Promise<void>) {
    if (saving) return;
    if (invalid) return setProblem(invalid);
    setProblem(null);
    setSaving(true);
    try {
      await run();
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }
  return { saving, problem, attempt };
}

function Footer({ onClose, saving, label, busy, danger = false }: { onClose: () => void; saving: boolean; label: string; busy: string; danger?: boolean }) {
  return (
    <div className="flex justify-end gap-2 border-t border-border pt-4">
      <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
      <button type="submit" disabled={saving} className={`pcpc-btn ${danger ? 'pcpc-btn-danger' : 'pcpc-btn-primary'} min-h-11 disabled:opacity-60`}>{saving ? busy : label}</button>
    </div>
  );
}

const Problem = ({ text }: { text: string | null }) => (text ? <p role="alert" className="text-xs text-danger">{text}</p> : null);

// ---------------------------------------------------------------------------------------------------------------------

export interface SignOffValues {
  verifiedPercent?: number;
  reason?: string;
  publish: boolean;
}

/** The project manager's decision on a sent report: accept the reported figure, or set their own and say why. Both are kept. */
export function SignOffDialog({ report, onConfirm, onClose }: { report: ApiProgressReport; onConfirm: (values: SignOffValues) => Promise<void>; onClose: () => void }) {
  const reported = report.reportedPercent ?? 0;
  const [verifiedText, setVerifiedText] = useState('');
  const [reason, setReason] = useState('');
  const [publish, setPublish] = useState(true);
  const { saving, problem, attempt } = useAttempt(onClose);
  const verified = verifiedValue(reported, verifiedText);
  const differs = verified !== 'invalid' && Math.abs(verified - reported) >= 0.005;

  return (
    <Modal title={`Sign off ${report.reference}`} onClose={onClose}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void attempt(signOffProblem({ reported, verifiedText, reason }), () =>
            onConfirm({ ...(verified !== 'invalid' && differs ? { verifiedPercent: verified } : {}), ...(reason.trim() ? { reason: reason.trim() } : {}), publish }),
          );
        }}
      >
        <p className="text-sm">{`Reported by the contractor: `}<strong>{formatPercent(reported)}</strong>. {`Signing off locks the report. Both figures are kept for good.`}</p>
        <Field label="Verified percentage" hint="Leave empty to accept the reported figure as it stands.">
          <input className="pcpc-input" inputMode="decimal" placeholder={String(reported)} value={verifiedText} onChange={(event) => setVerifiedText(event.target.value)} />
        </Field>
        <Field label={differs ? 'Why it differs' : 'Note (optional)'} required={differs}>
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-xs">
          <input type="checkbox" className="size-4" checked={publish} onChange={(event) => setPublish(event.target.checked)} />
          Publish to every party (the client will see this report)
        </label>
        <Problem text={problem} />
        <Footer onClose={onClose} saving={saving} label="Sign off" busy="Signing off\u2026" />
      </form>
    </Modal>
  );
}

export function ReturnDialog({ report, onConfirm, onClose }: { report: ApiProgressReport; onConfirm: (reason: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const { saving, problem, attempt } = useAttempt(onClose);
  return (
    <Modal title={`Return ${report.reference}`} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); void attempt(returnProblem(reason), () => onConfirm(reason.trim())); }}>
        <p className="text-sm">It goes back to its author, who corrects it and sends it again.</p>
        <Field label="What should be corrected?" required>
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <Problem text={problem} />
        <Footer onClose={onClose} saving={saving} label="Return report" busy="Returning\u2026" danger />
      </form>
    </Modal>
  );
}

/** A consultant's view on a sent report. It is advice only: the project manager decides. */
export function RecommendDialog({ report, onConfirm, onClose }: { report: ApiProgressReport; onConfirm: (stance: RecommendationStance, comment: string) => Promise<void>; onClose: () => void }) {
  const [stance, setStance] = useState<RecommendationStance>('agree');
  const [comment, setComment] = useState('');
  const { saving, problem, attempt } = useAttempt(onClose);
  return (
    <Modal title={`Recommend on ${report.reference}`} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); void attempt(recommendationProblem(stance, comment), () => onConfirm(stance, comment.trim())); }}>
        <p className="text-sm">The project manager decides. Your view is advice, seen by PLENG only.</p>
        <div role="radiogroup" aria-label="Your view" className="flex gap-2">
          {(['agree', 'query'] as const).map((choice) => (
            <button key={choice} type="button" role="radio" aria-checked={stance === choice} onClick={() => setStance(choice)} className={`pcpc-btn min-h-11 flex-1 text-xs ${stance === choice ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
              {choice === 'agree' ? 'I agree with it' : 'I have a query'}
            </button>
          ))}
        </div>
        <Field label={stance === 'query' ? 'What are you querying?' : 'Comment (optional)'} required={stance === 'query'}>
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
        </Field>
        <Problem text={problem} />
        <Footer onClose={onClose} saving={saving} label="Add recommendation" busy="Saving\u2026" />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

/** The contractor asks for more time, with the days, the cause and any evidence. */
export function ExtensionRequestDialog({ onConfirm, onClose }: { onConfirm: (values: { days: number; reason: string; files: File[] }) => Promise<void>; onClose: () => void }) {
  const [daysText, setDaysText] = useState('');
  const [reason, setReason] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const { saving, problem, attempt } = useAttempt(onClose);
  return (
    <Modal title="Request an extension of time" onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); void attempt(extensionRequestProblem({ daysText, reason }), () => onConfirm({ days: parseDays(daysText) as number, reason: reason.trim(), files })); }}>
        <p className="text-xs text-muted-foreground">The project manager decides, and may grant a different number of days. The original finish date is never replaced.</p>
        <Field label="How many days?" required>
          <input className="pcpc-input w-40" inputMode="numeric" value={daysText} onChange={(event) => setDaysText(event.target.value)} />
        </Field>
        <Field label="What caused the delay?" required>
          <textarea className="pcpc-input h-auto py-2" rows={4} maxLength={3000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <EvidencePicker label="Evidence (photos, a delay diary, weather records)" files={files} onChange={setFiles} />
        <Problem text={problem} />
        <Footer onClose={onClose} saving={saving} label="Send request" busy="Sending\u2026" />
      </form>
    </Modal>
  );
}

export interface DecisionValues {
  decision: 'grant' | 'decline';
  grantedDays?: number;
  reason?: string;
}

/** The project manager's decision: grant (all of it, or a different number of days) or decline, with the reason when it matters. */
export function ExtensionDecisionDialog({ extension, onConfirm, onClose }: { extension: ApiExtension; onConfirm: (values: DecisionValues) => Promise<void>; onClose: () => void }) {
  const [decision, setDecision] = useState<'grant' | 'decline'>('grant');
  const [daysText, setDaysText] = useState('');
  const [reason, setReason] = useState('');
  const { saving, problem, attempt } = useAttempt(onClose);
  const days = daysText.trim() === '' ? extension.requestedDays : parseDays(daysText);
  const different = decision === 'grant' && days !== null && days !== extension.requestedDays;

  return (
    <Modal title={`Decide ${extension.reference}`} onClose={onClose}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void attempt(extensionDecisionProblem({ decision, requestedDays: extension.requestedDays, daysText, reason }), () =>
            onConfirm({ decision, ...(decision === 'grant' && days !== null ? { grantedDays: days } : {}), ...(reason.trim() ? { reason: reason.trim() } : {}) }),
          );
        }}
      >
        <p className="text-sm"><strong>{formatDays(extension.requestedDays)}</strong> requested. “{extension.reason}”</p>
        <div role="radiogroup" aria-label="Your decision" className="flex gap-2">
          {(['grant', 'decline'] as const).map((choice) => (
            <button key={choice} type="button" role="radio" aria-checked={decision === choice} onClick={() => setDecision(choice)} className={`pcpc-btn min-h-11 flex-1 text-xs ${decision === choice ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
              {choice === 'grant' ? 'Grant time' : 'Decline'}
            </button>
          ))}
        </div>
        {decision === 'grant' && (
          <Field label="Days to grant" hint={`Leave empty to grant all ${extension.requestedDays}.`}>
            <input className="pcpc-input w-40" inputMode="numeric" placeholder={String(extension.requestedDays)} value={daysText} onChange={(event) => setDaysText(event.target.value)} />
          </Field>
        )}
        <Field label={decision === 'decline' ? 'Why is it declined?' : different ? 'Why a different number of days?' : 'Note (optional)'} required={decision === 'decline' || different}>
          <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <Problem text={problem} />
        <Footer onClose={onClose} saving={saving} label={decision === 'grant' ? 'Grant' : 'Decline'} busy="Saving\u2026" danger={decision === 'decline'} />
      </form>
    </Modal>
  );
}
