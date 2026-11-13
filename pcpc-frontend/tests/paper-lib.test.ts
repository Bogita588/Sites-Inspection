import { describe, expect, it } from 'vitest';

import { nextPageNumber, otherFiles, pageLabel, paperPages, pendingFor, pendingProblem, signatoryLine, signedOnLabel, uploadOptionsFor, type PendingPage } from '@/lib/paper';
import type { ApiAttachment } from '@/types/api';

const page = (id: string, simPageNumber: number | null, over: Partial<ApiAttachment> = {}): ApiAttachment => ({ id, kind: 'sim_page', simPageNumber, createdAt: `2026-11-10T08:0${id.length}:00Z`, ...over }) as ApiAttachment;
const evidence = (id: string): ApiAttachment => ({ id, kind: 'evidence', simPageNumber: null, createdAt: '2026-11-10T08:00:00Z' }) as ApiAttachment;
const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('the pages of the paper manual among an inspection\'s files', () => {
  it('are the pages only, in page order, with unnumbered ones last', () => {
    const files = [page('c', null), evidence('x'), page('b', 10), page('a', 2)];
    expect(paperPages(files).map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
  });

  it('keep filing order among pages with the same number', () => {
    const first = { ...page('a', 3), createdAt: '2026-11-10T08:00:00Z' };
    const second = { ...page('b', 3), createdAt: '2026-11-10T09:00:00Z' };
    expect(paperPages([second, first]).map((entry) => entry.id)).toEqual(['a', 'b']);
  });

  it('leave the other files to be listed apart', () => {
    expect(otherFiles([page('a', 1), evidence('x'), evidence('y')]).map((entry) => entry.id)).toEqual(['x', 'y']);
  });

  it('are labelled by number, or as having none', () => {
    expect(pageLabel({ simPageNumber: 4 })).toBe('Page 4');
    expect(pageLabel({ simPageNumber: null })).toBe('Page (no number)');
  });
});

describe('numbering the next page', () => {
  it('is one more than the highest filed, or 1 for the first', () => {
    expect(nextPageNumber([])).toBe(1);
    expect(nextPageNumber([evidence('x')])).toBe(1);
    expect(nextPageNumber([page('a', 1), page('b', 5), page('c', 3)])).toBe(6);
    expect(nextPageNumber([page('a', null)])).toBe(1);
  });

  it('numbers several photographed pages one after the other, after the ones already filed', () => {
    const items = pendingFor([file('a.jpg'), file('b.jpg'), file('c.jpg')], [page('p', 2)]);
    expect(items.map((item) => item.pageNumber)).toEqual(['3', '4', '5']);
  });

  it('carries on after pages that are already waiting to be filed', () => {
    const waiting = pendingFor([file('a.jpg'), file('b.jpg')], []);
    const more = pendingFor([file('c.jpg')], [], waiting);
    expect(more[0]!.pageNumber).toBe('3');
  });

  it('gives each waiting page its own key, and no signatory', () => {
    const items = pendingFor([file('a.jpg'), file('a.jpg')], []);
    expect(new Set(items.map((item) => item.key)).size).toBe(2);
    expect(items[0]).toMatchObject({ signatoryName: '', signatoryOrganisation: '', signatoryRole: '', signedOn: '' });
  });
});

describe('who signed a page', () => {
  it('is described by name, role and organisation, leaving out what is missing', () => {
    expect(signatoryLine({ signatoryName: 'Peter Mwangi', signatoryRole: 'Site agent', signatoryOrganisation: 'Kijani Builders' })).toBe('Peter Mwangi, Site agent, Kijani Builders');
    expect(signatoryLine({ signatoryName: 'Peter Mwangi', signatoryRole: null, signatoryOrganisation: null })).toBe('Peter Mwangi');
    expect(signatoryLine({ signatoryName: null, signatoryRole: 'Site agent', signatoryOrganisation: null })).toBe('Site agent');
  });

  it('is nothing when nobody is named', () => {
    expect(signatoryLine({ signatoryName: null, signatoryRole: null, signatoryOrganisation: null })).toBeNull();
    expect(signatoryLine({ signatoryName: '  ', signatoryRole: '', signatoryOrganisation: undefined })).toBeNull();
  });

  it('has a date shown in one format, whatever the computer\'s language', () => {
    expect(signedOnLabel('2026-11-10')).toBe('10 Nov 2026');
    expect(signedOnLabel('2026-01-05')).toBe('5 Jan 2026');
    expect(signedOnLabel(null)).toBeNull();
    expect(signedOnLabel('not a date')).toBeNull();
  });
});

describe('checking a page before it is filed', () => {
  const ok = (over: Partial<PendingPage> = {}) => ({ pageNumber: '3', signedOn: '', signatoryName: '', signatoryOrganisation: '', signatoryRole: '', ...over });

  it('accepts a page with a number, and with or without a signatory', () => {
    expect(pendingProblem(ok())).toBeNull();
    expect(pendingProblem(ok({ signatoryName: 'Peter Mwangi', signedOn: '2026-11-10' }))).toBeNull();
  });

  it('needs a whole number from 1 to 9999', () => {
    for (const bad of ['', ' ', '0', '-1', '1.5', 'abc', '10000']) expect(pendingProblem(ok({ pageNumber: bad })), bad).toMatch(/number from 1 to 9999/i);
    for (const good of ['1', '9999']) expect(pendingProblem(ok({ pageNumber: good })), good).toBeNull();
  });

  it('refuses a date that is not a date, and names that are too long', () => {
    expect(pendingProblem(ok({ signedOn: '10/11/2026' }))).toMatch(/valid date/i);
    expect(pendingProblem(ok({ signatoryName: 'x'.repeat(121) }))).toMatch(/under 120/i);
  });
});

describe('what is sent for a page', () => {
  const item = (over: Partial<PendingPage> = {}): PendingPage => ({ key: 'k', file: file('a.jpg'), pageNumber: '4', signatoryName: '', signatoryOrganisation: '', signatoryRole: '', signedOn: '', ...over });

  it('is the number, marked as a page of the manual, and nothing about a signatory that was not filled in', () => {
    expect(uploadOptionsFor(item())).toEqual({ kind: 'sim_page', simPageNumber: 4 });
  });

  it('adds the signatory details that were filled in, trimmed', () => {
    expect(uploadOptionsFor(item({ signatoryName: '  Peter Mwangi ', signatoryRole: 'Site agent', signedOn: '2026-11-10' }))).toEqual({
      kind: 'sim_page',
      simPageNumber: 4,
      signatoryName: 'Peter Mwangi',
      signatoryRole: 'Site agent',
      signedOn: '2026-11-10',
    });
  });

  it('leaves out details that are only spaces', () => {
    expect(uploadOptionsFor(item({ signatoryName: '   ', signatoryOrganisation: ' ' }))).toEqual({ kind: 'sim_page', simPageNumber: 4 });
  });
});
