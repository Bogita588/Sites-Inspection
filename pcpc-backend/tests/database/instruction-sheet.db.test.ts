import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { instructionSheet } from '../../src/features/site-instructions/site-instructions.service.js';
import { renderInstructionSheet, printable, type SheetData } from '../../src/features/site-instructions/site-instructions.pdf.js';
import { buildFixture, CSRF, type Fixture } from '../setup/fixture.js';

// A real 1x1 PNG, and bytes that only claim to be one.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

let f: Fixture;
const P = () => `/projects/${f.projectId}`;
const ctx = (key: string) => ({ userId: f.ids[key]!, organisationId: 'x', email: `${key}@test.local`, fullName: key });

const put = (who: string, path: string, body: object) => request(f.app).put(`/api/v1${path}`).set(CSRF).set('Cookie', f.jar[who]!).send(body);
const binary = (who: string, path: string) =>
  request(f.app)
    .get(`/api/v1${path}`)
    .set('Cookie', f.jar[who]!)
    .buffer(true)
    .parse((response, done) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => done(null, Buffer.concat(chunks)));
    });

/** Pulls the printed words out of an uncompressed PDF: standard fonts write text as hex strings. */
function words(pdf: Buffer): string {
  return [...pdf.toString('latin1').matchAll(/<([0-9a-fA-F]{2,})>/g)].map((m) => Buffer.from(m[1]!, 'hex').toString('latin1')).join('');
}
const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page(?!s)/g) ?? []).length;

let draftId = '';
let issuedId = '';
let clientId = '';
let plengId = '';

beforeAll(async () => {
  f = await buildFixture();
  const orgs = (await f.get('ict', '/organisations')).body.data as { id: string; type: string; name: string }[];
  clientId = orgs.find((o) => o.type === 'client')!.id;
  plengId = orgs.find((o) => o.type === 'pleng')!.id;
  const make = async (body: string) => (await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', title: 'Re-fix the balustrade', body })).body.data.id as string;
  draftId = await make('Draft wording that nobody else should print');
  issuedId = await make('Remove and re-fix the balustrade on level two.');
  expect((await f.post('consultant', `${P()}/instructions/${issuedId}/transitions`, { to: 'issued' })).status).toBe(200);
});

describe('organisation logos', () => {
  it('are set, shown and removed by administrators only, and every change is audited', async () => {
    const body = { contentType: 'image/png', dataBase64: PNG.toString('base64') };
    expect((await put('consultant', `/organisations/${clientId}/logo`, body)).status).toBe(403);
    expect((await put('ict', `/organisations/${clientId}/logo`, body)).status).toBe(200);

    const list = (await f.get('ict', '/organisations')).body.data as { id: string; hasLogo: boolean }[];
    expect(list.find((o) => o.id === clientId)?.hasLogo).toBe(true);
    expect(list.find((o) => o.id === plengId)?.hasLogo).toBe(false);
    expect(JSON.stringify(list)).not.toContain(PNG.toString('base64'));

    const shown = await binary('ict', `/organisations/${clientId}/logo`);
    expect(shown.status).toBe(200);
    expect(shown.headers['content-type']).toMatch(/image\/png/);
    expect(Buffer.from(shown.body as Buffer).equals(PNG)).toBe(true);
    expect((await f.get('ict', `/organisations/${plengId}/logo`)).status).toBe(404);

    expect((await request(f.app).delete(`/api/v1/organisations/${clientId}/logo`).set(CSRF).set('Cookie', f.jar['ict']!)).status).toBe(200);
    expect((await f.get('ict', `/organisations/${clientId}/logo`)).status).toBe(404);
    const actions = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, clientId))).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['organisation.logo_set', 'organisation.logo_removed']));
  });

  it('refuse a file that is not a real PNG or JPEG, or is too large', async () => {
    expect((await put('ict', `/organisations/${clientId}/logo`, { contentType: 'image/png', dataBase64: Buffer.from('<svg>not a png at all</svg>').toString('base64') })).status).toBe(400);
    expect((await put('ict', `/organisations/${clientId}/logo`, { contentType: 'image/gif', dataBase64: PNG.toString('base64') })).status).toBe(400);
    const big = Buffer.concat([PNG, Buffer.alloc(310 * 1024)]);
    expect((await put('ict', `/organisations/${clientId}/logo`, { contentType: 'image/png', dataBase64: big.toString('base64') })).status).toBe(400);
    expect((await put('ict', '/organisations/00000000-0000-7000-8000-000000000000/logo', { contentType: 'image/png', dataBase64: PNG.toString('base64') })).status).toBe(404);
  });
});

describe('the project beneficiary', () => {
  it('is optional, set when the project is made, and changed by the project manager', async () => {
    const made = await f.post('ict', '/projects', { name: 'School Classrooms', beneficiary: 'Komothai Comprehensive School' });
    expect(made.status).toBe(201);
    expect(made.body.data.beneficiary).toBe('Komothai Comprehensive School');
    const plain = await f.post('ict', '/projects', { name: 'No Beneficiary Project' });
    expect(plain.body.data.beneficiary).toBeNull();

    const edited = await f.patch('ict', `/projects/${made.body.data.id as string}`, { expectedVersion: made.body.data.version as number, beneficiary: 'Mercy Primary School', reason: 'Named the school' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.beneficiary).toBe('Mercy Primary School');
  });
});

describe('the printed Site Instruction', () => {
  it('is a PDF named after the project and instruction, for anyone who may see the instruction', async () => {
    for (const who of ['consultant', 'contractor', 'pm']) {
      const response = await binary(who, `${P()}/instructions/${issuedId}/pdf`);
      expect(response.status, who).toBe(200);
      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toMatch(/attachment; filename="PRJ-[\w-]+\.pdf"/);
      expect((response.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    }
  });

  it('is not available for a draft to those who may not see drafts, nor to strangers, nor for an unknown instruction', async () => {
    expect((await binary('contractor', `${P()}/instructions/${draftId}/pdf`)).status).toBe(404);
    expect((await binary('consultant', `${P()}/instructions/${draftId}/pdf`)).status).toBe(200);
    expect((await binary('consultant', `${P()}/instructions/00000000-0000-7000-8000-000000000000/pdf`)).status).toBe(404);
    expect((await request(f.app).get(`/api/v1${P()}/instructions/${issuedId}/pdf`)).status).toBe(401);
  });

  it('carries the instruction, the project, the parties and the signature lines, and leaves the beneficiary out when there is none', async () => {
    const { buffer } = await instructionSheet(ctx('consultant'), f.projectId, issuedId, { compress: false });
    const text = words(buffer);
    for (const expected of ['SITE INSTRUCTION', 'Re-fix the balustrade', 'Remove and re-fix the balustrade on level two.', 'ClientCo', 'PLENG', 'BuildCo', 'IMPACT ASSESSMENT', 'Signature']) {
      expect(text, expected).toContain(expected);
    }
    expect(text).not.toContain('BENEFICIARY');
    expect(text).not.toContain('DRAFT');
    expect(pages(buffer)).toBe(1);
  });

  it('shows the beneficiary once the project has one, and marks a draft', async () => {
    const project = (await f.get('pm', P())).body.data as { version: number };
    expect((await f.patch('ict', P(), { expectedVersion: project.version, beneficiary: 'Komothai Comprehensive School', reason: 'Named the school' })).status).toBe(200);
    const issued = words((await instructionSheet(ctx('consultant'), f.projectId, issuedId, { compress: false })).buffer);
    expect(issued).toContain('BENEFICIARY');
    expect(issued).toContain('Komothai Comprehensive School');
    const draft = words((await instructionSheet(ctx('consultant'), f.projectId, draftId, { compress: false })).buffer);
    expect(draft).toContain('DRAFT');
    expect(draft).toContain('draft, not yet issued');
  });
});

describe('the sheet layout', () => {
  const base: SheetData = {
    reference: 'INS-0001', title: 'T', body: 'Body', typeLabel: 'Type', statusLabel: 'Issued', amendmentCount: 0, isDraft: false, issuedOn: new Date('2026-11-16T09:00:00Z'), createdOn: new Date('2026-11-15T09:00:00Z'),
    dueDate: '2026-12-04', project: { name: 'P', reference: 'PRJ-1', beneficiary: null }, client: { name: 'Client', logo: null }, consultant: { name: 'Consult', logo: null }, contractor: { name: 'Builder', logo: null },
    managerName: 'Pat', issuerName: 'Cora', references: [], printedOn: new Date('2026-11-16T10:00:00Z'),
  };

  it('prints dates in Nairobi time and the required date as written', async () => {
    const text = words(await renderInstructionSheet(base, { compress: false }));
    expect(text).toContain('16 November 2026');
    expect(text).toContain('4 December 2026');
  });

  it('runs a long description onto more pages without losing the signatures', async () => {
    const long = await renderInstructionSheet({ ...base, body: 'Line of the directive.\n'.repeat(120) }, { compress: false });
    expect(pages(long)).toBeGreaterThan(1);
    expect(words(long)).toContain('Beneficiary representative');
  });

  it('survives an image it cannot read and text it cannot print', async () => {
    const broken = await renderInstructionSheet({ ...base, consultant: { name: 'Consult', logo: { contentType: 'image/png', data: Buffer.from('not an image') } }, body: 'Check ✓ 中 done' }, { compress: false });
    expect(words(broken)).toContain('Consult');
    expect(printable('a 中 b')).toBe('a ? b');
  });
});
