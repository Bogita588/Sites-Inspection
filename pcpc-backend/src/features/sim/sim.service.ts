import { withTransaction } from '../../database/transaction.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import { listAttachmentsFor, listAttachmentsForVisibleRecords, paperPageSummaries, photosForPdf, type PdfImage } from '../attachments/index.js';
import { can } from '../authorization/index.js';
import { countObservationsByVisit, createObservation, listObservations } from '../observations/index.js';
import { countSuggestionsByVisit, listSuggestions } from '../suggestions/index.js';
import { INSTRUCTION_STATUS_LABEL, INSTRUCTION_TYPE_LABEL, countInstructionsByVisit, createInstruction, instructionTimelines, listInstructions } from '../site-instructions/index.js';
import { waitingInstructions } from '../home/index.js';
import { assertSimWriter, getSimAccess, getVisit } from '../sim-access/index.js';
import { listVisits } from '../site-visits/index.js';
import { CONTENTS_PER_PAGE, addFooters, drawBookCover, drawContents, drawInspection, newDocument, renderInspectionPdf, type ContentsEntry, type PrintPage, type PrintPhoto } from './sim.pdf.js';
import * as repo from './sim.repository.js';
import type { BookQuery, SaveEntriesInput } from './sim.validation.js';

export interface RequestMeta {
  requestId: string;
}

const PAGE = { limit: 200, offset: 0 } as const;

/**
 * The Site Instruction Manual of a project is the list of its visits' pages. Each page shows what was recorded on that visit,
 * limited to what the viewer's audience may see.
 */
export async function listPages(actor: AuthContext, projectId: string) {
  const visits = await listVisits(projectId, { ...PAGE } as Parameters<typeof listVisits>[1]);
  const [observations, instructions, suggestions, writer, suggester, closer, opener, paper, waiting] = await Promise.all([
    countObservationsByVisit(actor, projectId),
    countInstructionsByVisit(actor, projectId),
    countSuggestionsByVisit(actor, projectId),
    can(actor.userId, 'observation:create', { projectId }),
    can(actor.userId, 'suggestion:create', { projectId }),
    can(actor.userId, 'sim_page:close', { projectId }),
    can(actor.userId, 'sim_page:open', { projectId }),
    paperPageSummaries(projectId, visits.map((visit) => visit.id)),
    waitingInstructions(actor, projectId),
  ]);
  const waitingByVisit = new Map<string, number>();
  for (const entry of waiting) if (entry.siteVisitId) waitingByVisit.set(entry.siteVisitId, (waitingByVisit.get(entry.siteVisitId) ?? 0) + 1);
  return visits.map((visit) => ({
    ...visit,
    counts: { observations: observations[visit.id] ?? 0, instructions: instructions[visit.id] ?? 0, suggestions: suggestions[visit.id] ?? 0, pages: paper.get(visit.id)?.pages ?? 0 },
    // The first photo of the paper manual, which the list shows as the inspection's cover. Null when no page is filed yet.
    coverAttachmentId: paper.get(visit.id)?.coverAttachmentId ?? null,
    /** How many instructions written on this inspection wait on the viewer. */
    awaitingYou: waitingByVisit.get(visit.id) ?? 0,
    canWrite: visit.status === 'open' && writer,
    canSuggest: visit.status === 'open' && (writer || suggester),
    canClose: visit.status === 'open' && closer,
    /** A planned inspection may be started on site, or cancelled, by anyone who may open inspections. */
    canStart: visit.status === 'scheduled' && opener,
    canCancel: visit.status === 'scheduled' && opener,
  }));
}

/**
 * Whether an inspection's page has changed since the person's screen last loaded it. Cheap enough to ask every few seconds: the screens of
 * everyone on site ask, and reload the page only when the answer differs. It gives away nothing but "something changed" and whether the page is open.
 */
export async function pageRevision(projectId: string, siteVisitId: string) {
  const visit = await getVisit(projectId, siteVisitId);
  return { revision: await repo.pageFingerprint(projectId, siteVisitId), status: visit.status };
}

/** One visit's page: the visit, whether this person may write on it, and every entry they are allowed to see. */
export async function getPage(actor: AuthContext, projectId: string, siteVisitId: string) {
  const access = await getSimAccess(actor, projectId, siteVisitId);
  const query = { ...PAGE, siteVisitId } as never;
  const [observations, instructions, suggestions, files] = await Promise.all([
    listObservations(actor, projectId, query),
    listInstructions(actor, projectId, query),
    listSuggestions(actor, projectId, query),
    // Someone who cannot see files simply sees none.
    listAttachmentsFor(actor, projectId, { entityType: 'site_visit', entityId: siteVisitId }).catch(() => []),
  ]);
  // The files of the entries above. Each file follows its entry's audience, and the entries were already limited to the viewer.
  const attachmentGroups = await Promise.all([
    listAttachmentsForVisibleRecords(projectId, 'observation', observations.map((entry) => entry.id)),
    listAttachmentsForVisibleRecords(projectId, 'instruction', instructions.map((entry) => entry.id)),
    listAttachmentsForVisibleRecords(projectId, 'suggestion', suggestions.map((entry) => entry.id)),
  ]);
  return {
    visit: access.visit,
    canWrite: access.canWrite,
    canClose: access.canClose,
    /** May this person add a suggestion to this page right now (the client side may, though they write nothing else)? */
    canSuggest: access.canSuggest,
    /** May this person file or correct pages of the paper manual right now? */
    canFilePages: access.canFilePages,
    lockedReason: access.lockedReason,
    entries: { observations, instructions, suggestions },
    /** Files of each entry, by the entry's id. */
    attachments: Object.assign({}, ...attachmentGroups) as (typeof attachmentGroups)[number],
    files,
  };
}

/**
 * Saves observations and instructions together on an inspection's page, in ONE transaction: if any item is refused, nothing is
 * saved. An instruction may point at an observation made in the same save, and the link is made in the same step.
 */
export async function saveEntries(actor: AuthContext, projectId: string, siteVisitId: string, input: SaveEntriesInput, meta: RequestMeta) {
  await assertSimWriter(actor, projectId, siteVisitId);

  // What a person may write depends on their role, item by item.
  if (input.observations.length > 0 && !(await can(actor.userId, 'observation:create', { projectId }))) throw new ForbiddenError('Your role may not record observations');
  if (input.instructions.length > 0 && !(await can(actor.userId, 'instruction:create', { projectId }))) throw new ForbiddenError('Your role may not write instructions');
  // Issued when written unless saved as a draft; a writer who may not issue (the clerk of works) is not refused, their entries stay drafts.
  const mayIssue = await can(actor.userId, 'instruction:issue', { projectId });
  if (input.instructions.some((item) => item.issueNow === true) && !(await can(actor.userId, 'instruction:issue', { projectId }))) {
    throw new ForbiddenError('Your role may write instructions but not issue them. Save them as drafts instead.');
  }

  return withTransaction(async (tx) => {
    const idByRef = new Map<string, string>();
    const created = {
      observations: [] as ({ ref: string | null } & Awaited<ReturnType<typeof createObservation>>)[],
      instructions: [] as ({ ref: string | null } & Awaited<ReturnType<typeof createInstruction>>)[],
    };

    for (const { ref, ...fields } of input.observations) {
      const record = await createObservation(actor, projectId, { ...fields, siteVisitId }, meta, tx);
      if (ref) idByRef.set(ref, record.id);
      created.observations.push({ ref: ref ?? null, ...record });
    }

    for (const { ref, observationRef, observationId, issueNow, ...fields } of input.instructions) {
      const linked = observationRef ? idByRef.get(observationRef) : observationId;
      const record = await createInstruction(actor, projectId, { ...fields, siteVisitId, ...(linked ? { observationId: linked } : {}) }, meta, tx, { issueNow: mayIssue && issueNow !== false });
      if (ref) idByRef.set(ref, record.id);
      created.instructions.push({ ref: ref ?? null, ...record });
    }

    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'sim.entries_recorded',
      entityType: 'site_visit',
      entityId: siteVisitId,
      projectId,
      newValue: {
        observations: created.observations.map((item) => item.reference),
        instructions: created.instructions.map((item) => item.reference),
      },
      requestId: meta.requestId,
    });

    return { siteVisitId, created };
  });
}

const plainDay = (value: string): string => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!)).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
};
const when = (value: Date): string => value.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const VISIT_STATUS: Record<string, string> = { scheduled: 'Scheduled', open: 'Open', closed: 'Closed', cancelled: 'Cancelled' };

type PageFile = { id: string; mimeType: string; caption?: string | null; kind?: string | null; simPageNumber?: number | null; signatoryName?: string | null; signatoryOrganisation?: string | null; signatoryRole?: string | null; signedOn?: string | null; createdAt: Date };
const isPhoto = (file: PageFile): boolean => file.mimeType.startsWith('image/');

/**
 * Everything an inspection's page holds, ready to print: the same entries and files the viewer sees on screen, no more. Instructions carry their
 * history. Photos that cannot be placed in a PDF are counted so the page can say so.
 */
export async function buildPrintPage(actor: AuthContext, projectId: string, siteVisitId: string, options: { scans?: boolean } = {}): Promise<PrintPage & { fileName: string }> {
  const page = await getPage(actor, projectId, siteVisitId);
  const { observations, instructions, suggestions } = page.entries;
  const byRecord = page.attachments as Record<string, PageFile[]>;
  const inspectionFiles = (page.files as PageFile[]).filter((file) => file.kind !== 'sim_page');
  const scanFiles = options.scans === false ? [] : (page.files as PageFile[]).filter((file) => file.kind === 'sim_page').sort((first, second) => (first.simPageNumber ?? 9999) - (second.simPageNumber ?? 9999) || first.createdAt.getTime() - second.createdAt.getTime());

  const photoIds = [...Object.values(byRecord).flat(), ...inspectionFiles, ...scanFiles].filter(isPhoto).map((file) => file.id);
  const [timelines, photos] = await Promise.all([instructionTimelines(actor, projectId, instructions.map((entry) => entry.id)), photosForPdf(projectId, photoIds)]);

  const userIds = new Set<string>();
  const disciplineIds = new Set<string>();
  observations.forEach((entry) => { userIds.add(entry.recordedBy); if (entry.disciplineId) disciplineIds.add(entry.disciplineId); });
  instructions.forEach((entry) => { userIds.add(entry.createdBy); if (entry.issuedBy) userIds.add(entry.issuedBy); if (entry.disciplineId) disciplineIds.add(entry.disciplineId); });
  suggestions.forEach((entry) => userIds.add(entry.recordedBy));
  if (page.visit.decidedBy) userIds.add(page.visit.decidedBy);
  const context = await repo.printContext(projectId, [...userIds], [...disciplineIds]);
  const person = (id: string | null): string => (id ? (context.users.get(id) ?? 'A team member') : '');

  const photosOf = (files: PageFile[] | undefined): { photos: PrintPhoto[]; missing: number } => {
    const wanted = (files ?? []).filter(isPhoto);
    const found = wanted.flatMap((file) => { const image: PdfImage | undefined = photos.get(file.id); return image ? [{ image, caption: file.caption ?? null }] : []; });
    return { photos: found, missing: wanted.length - found.length };
  };
  const join = (parts: (string | null | undefined | false)[]): string => parts.filter(Boolean).join('  |  ');

  const visit = page.visit;
  const inspection = photosOf(inspectionFiles);
  const printed: PrintPage & { fileName: string } = {
    project: context.project,
    client: context.client,
    consultant: context.consultant,
    visit: {
      reference: visit.reference,
      title: visit.purpose,
      rows: [
        ['Date', nairobiDay(visit.scheduledAt ?? visit.createdAt)],
        ...(visit.locationText ? [['Location', visit.locationText] as [string, string]] : []),
        ...(visit.constructionStage ? [['Construction stage', visit.constructionStage] as [string, string]] : []),
        ['Status', VISIT_STATUS[visit.status] ?? visit.status],
        ...(visit.status === 'closed' && visit.decidedBy ? [['Closed by', `${person(visit.decidedBy)}${visit.decidedAt ? `, ${when(visit.decidedAt)}` : ''}`] as [string, string]] : []),
      ],
    },
    inspectionPhotos: inspection.photos,
    inspectionMissingPhotos: inspection.missing,
    observations: observations.map((entry) => {
      const shown = photosOf(byRecord[entry.id]);
      return { reference: entry.reference, description: entry.description, meta: join([entry.locationText, entry.disciplineId ? context.disciplines.get(entry.disciplineId) : null]), people: [{ label: 'Recorded by', name: person(entry.recordedBy), detail: when(entry.createdAt) }], photos: shown.photos, missingPhotos: shown.missing };
    }),
    instructions: instructions.map((entry) => {
      const shown = photosOf(byRecord[entry.id]);
      return {
        reference: entry.reference,
        title: entry.title,
        body: entry.body,
        status: INSTRUCTION_STATUS_LABEL[entry.status] ?? entry.status,
        meta: join([
          entry.instructionType ? (INSTRUCTION_TYPE_LABEL[entry.instructionType] ?? entry.instructionType) : null,
          entry.assignedProjectOrganisationId ? `For ${context.organisations.get(entry.assignedProjectOrganisationId) ?? 'the contractor'}` : null,
          entry.dueDate ? `Due ${plainDay(entry.dueDate)}` : null,
          entry.amendmentCount ? `Amended ${entry.amendmentCount} ${entry.amendmentCount === 1 ? 'time' : 'times'}` : null,
        ]),
        people: [
          { label: 'Written by', name: person(entry.createdBy), detail: when(entry.createdAt) },
          ...(entry.issuedAt ? [{ label: 'Issued by', name: person(entry.issuedBy ?? entry.createdBy), detail: when(entry.issuedAt) }] : []),
        ],
        photos: shown.photos,
        missingPhotos: shown.missing,
        history: timelines[entry.id] ?? [],
      };
    }),
    suggestions: suggestions.map((entry) => {
      const shown = photosOf(byRecord[entry.id]);
      return { reference: entry.reference, description: entry.description, meta: join([entry.locationText, entry.onBehalfOfName ? `On behalf of ${entry.onBehalfOfName}` : null]), people: [{ label: 'Suggested by', name: person(entry.recordedBy), detail: when(entry.createdAt) }], photos: shown.photos, missingPhotos: shown.missing };
    }),
    scans: scanFiles.map((file, position) => ({
      label: file.simPageNumber ? `page ${file.simPageNumber}` : `page ${position + 1}`,
      detail: join([file.signatoryName && `Signed by ${file.signatoryName}`, file.signatoryRole, file.signatoryOrganisation, file.signedOn ? plainDay(file.signedOn) : null]) || null,
      photo: photos.get(file.id) ?? null,
    })),
    printedOn: new Date(),
    fileName: `${context.project.reference}-${visit.reference}-SIM.pdf`.replace(/[^A-Za-z0-9._-]/g, '_'),
  };
  return printed;
}

const nairobiDay = (value: Date): string => value.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'long', year: 'numeric' });

/** One inspection's page as a PDF, for anyone who may read it. The paper manual's scans come last, one to a page, unless left out. */
export async function pagePdf(actor: AuthContext, projectId: string, siteVisitId: string, options: { scans?: boolean } = {}) {
  const { fileName, ...printed } = await buildPrintPage(actor, projectId, siteVisitId, options);
  return { buffer: await renderInspectionPdf(printed), filename: fileName };
}

/** The most inspections one book holds. A longer period is printed in parts, by choosing the dates. */
const BOOK_PREPARE_AHEAD = 3;
const BOOK_LIMIT = 120;
const dayOf = (value: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(value);

/**
 * The whole Site Instruction Book as one PDF: a cover, a contents list, then every inspection's page, oldest first, each starting on a new
 * page. Each inspection is drawn from exactly what the person may read on screen. Photos are prepared one inspection at a time, so a long book
 * does not hold every photo in memory at once.
 */
export async function bookPdf(actor: AuthContext, projectId: string, query: BookQuery = {}) {
  const all = await listPages(actor, projectId);
  const dated = (visit: (typeof all)[number]): string => dayOf(visit.scheduledAt ?? visit.createdAt);
  const chosen = all
    .filter((visit) => (!query.from || dated(visit) >= query.from) && (!query.to || dated(visit) <= query.to))
    .sort((first, second) => dated(first).localeCompare(dated(second)) || first.createdAt.getTime() - second.createdAt.getTime());
  if (chosen.length === 0) throw new ValidationError('There are no inspections to print for these dates.');
  if (chosen.length > BOOK_LIMIT) throw new ValidationError(`That is ${chosen.length} inspections, more than one book holds (${BOOK_LIMIT}). Choose a shorter period.`);

  const context = await repo.printContext(projectId, [actor.userId], []);
  const printedOn = new Date();
  const { doc, done } = newDocument({ title: `Site Instruction Book ${context.project.reference}`, subject: context.project.name });
  drawBookCover(doc, {
    project: context.project,
    client: context.client,
    consultant: context.consultant,
    period: query.from || query.to ? [query.from ? `from ${plainDay(query.from)}` : null, query.to ? `to ${plainDay(query.to)}` : null].filter(Boolean).join(' ') : 'Every inspection',
    inspections: chosen.length,
    printedBy: context.users.get(actor.userId) ?? actor.fullName,
    printedOn,
  });

  // The contents pages are reserved now and filled last, when each inspection's page number is known.
  const contentsPages = Math.max(1, Math.ceil(chosen.length / CONTENTS_PER_PAGE));
  for (let index = 0; index < contentsPages; index += 1) doc.addPage();

  const entries: ContentsEntry[] = [];
  const labels: string[] = [];
  const firstFront = doc.bufferedPageRange().count - contentsPages - 1;
  for (let index = 0; index < doc.bufferedPageRange().count; index += 1) labels[index] = `Site Instruction Book ${context.project.reference}`;
  // Several inspections are prepared at once (their photos wait on storage), then drawn in order; only a few are held in memory.
  for (let from = 0; from < chosen.length; from += BOOK_PREPARE_AHEAD) {
    const batch = chosen.slice(from, from + BOOK_PREPARE_AHEAD);
    const pages = await Promise.all(batch.map((visit) => buildPrintPage(actor, projectId, visit.id, { scans: query.scans !== 'false' })));
    batch.forEach((visit, offset) => {
      doc.addPage();
      const start = doc.bufferedPageRange().count - 1;
      drawInspection(doc, pages[offset] as PrintPage);
      for (let index = start; index < doc.bufferedPageRange().count; index += 1) labels[index] = `Site Instruction Manual ${visit.reference}`;
      entries.push({ reference: visit.reference, title: visit.purpose, date: nairobiDay(visit.scheduledAt ?? visit.createdAt), page: start + 1 });
    });
  }
  drawContents(doc, firstFront + 1, entries);
  addFooters(doc, (index) => labels[index] ?? `Site Instruction Book ${context.project.reference}`, printedOn);
  doc.end();
  return { buffer: await done, filename: `${context.project.reference}-Site-Instruction-Book.pdf`.replace(/[^A-Za-z0-9._-]/g, '_') };
}
