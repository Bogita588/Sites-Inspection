/* global process, console */
// Adds projects from a CSV, through the real API, so the Project ID, web address, audit entry, phase history and the project manager's
// place on the team are all done by the same rules as the "New project" form.
//   node scripts/import-projects.mjs --api https://pcpc-api.pleng.net/api/v1 --file scripts/data/projects.csv --client "M-PESA FOUNDATION"
// Without --apply it only CHECKS and reports: nothing is created. Add --apply to create the projects.
// CSV columns: reference, name, county, project_manager (sign-in email), contractor (name), lifecycle_phase (all but the first three optional), budget (KES, optional).
// The client, the contractors and the managers must already exist. If any row cannot be matched, NOTHING is created, even with --apply.
// Safe to repeat: a Project ID that already exists is skipped, never duplicated.
import { readFileSync } from 'node:fs';
import { Client, ask, clean, key, parseCsv } from './lib/import-tools.mjs';

const PHASES = ['design_stage', 'dr_submitted', 'tendering', 'pending_ter', 're_tendering', 'pending_ter_approval', 'in_progress', 'completed', 'closed', 'on_hold'];
const COUNTIES = [
  'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa', 'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho',
  'Kiambu', 'Kilifi', 'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu', 'Machakos', 'Makueni', 'Mandera', 'Marsabit',
  'Meru', 'Migori', 'Mombasa', "Murang'a", 'Nairobi', 'Nakuru', 'Nandi', 'Narok', 'Nyamira', 'Nyandarua', 'Nyeri', 'Samburu', 'Siaya',
  'Taita-Taveta', 'Tana River', 'Tharaka-Nithi', 'Trans Nzoia', 'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot',
];
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : (process.argv[i + 1] ?? fallback);
}
const API = (arg('api', '') ?? '').replace(/\/+$/, '');
const FILE = arg('file', '');
const CLIENT = clean(arg('client', '') ?? '');
const APPLY = process.argv.includes('--apply');

if (!API || !FILE || !CLIENT) {
  console.error('Usage: node scripts/import-projects.mjs --api <https://.../api/v1> --file <projects.csv> --client "<client organisation name>" [--apply]');
  process.exit(2);
}

function readRows(path) {
  const rows = parseCsv(readFileSync(path, 'utf8'));
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const at = (name) => header.indexOf(name);
  for (const required of ['reference', 'name', 'project_manager']) {
    if (at(required) === -1) throw new Error(`The CSV needs a "${required}" column`);
  }
  const seen = new Map();
  const problems = [];
  const out = [];
  rows.slice(1).forEach((cells, index) => {
    const line = index + 2;
    const cell = (name) => clean(at(name) === -1 ? '' : (cells[at(name)] ?? ''));
    const reference = cell('reference').toUpperCase();
    const row = { line, reference, name: cell('name'), county: cell('county'), manager: cell('project_manager').toLowerCase(), contractor: cell('contractor'), phase: cell('lifecycle_phase'), budget: cell('budget').replace(/,/g, '') };
    const bad = [];
    if (reference.length < 2 || reference.length > 40 || !REFERENCE.test(reference)) bad.push('the Project ID is not valid (letters, numbers, dashes, dots, slashes, spaces; 2 to 40 characters)');
    if (row.name.length < 2 || row.name.length > 200) bad.push('the name must be 2 to 200 characters');
    if (row.county && !COUNTIES.includes(row.county)) bad.push(`"${row.county}" is not one of the 47 counties (leave it empty if unsure)`);
    if (row.phase && !PHASES.includes(row.phase)) bad.push(`"${row.phase}" is not a project phase`);
    if (row.budget && !/^\d+(\.\d{1,2})?$/.test(row.budget)) bad.push(`the budget "${row.budget}" is not an amount in KES (digits, up to 2 decimals)`);
    if (!row.manager) bad.push('the project manager is missing');
    if (seen.has(reference)) bad.push(`the Project ID is also on line ${seen.get(reference)}`);
    else seen.set(reference, line);
    if (bad.length > 0) problems.push(`line ${line} (${reference || 'no ID'}): ${bad.join('; ')}`);
    out.push(row);
  });
  return { rows: out, problems };
}

async function listAll(client, path) {
  const all = [];
  for (let offset = 0; ; offset += 200) {
    const page = await client.call('GET', `${path}${path.includes('?') ? '&' : '?'}limit=200&offset=${offset}`);
    all.push(...page);
    if (page.length < 200) break;
  }
  return all;
}

async function main() {
  const { rows, problems } = readRows(FILE);
  if (problems.length > 0) {
    console.error('The file has problems. Fix them, then run again:');
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`\nServer: ${API}\nFile:   ${FILE} (${rows.length} projects)\nClient: ${CLIENT}\nMode:   ${APPLY ? 'APPLY (will create)' : 'CHECK ONLY (creates nothing)'}\n`);

  const client = new Client(API);
  const email = process.env.IMPORT_EMAIL ?? (await ask('Sign in as (email): ', false));
  const password = process.env.IMPORT_PASSWORD ?? (await ask('Password: ', true));
  if (!email || !password) {
    throw new Error('No email or password was read. In Git Bash the prompt cannot read typing: set IMPORT_EMAIL and IMPORT_PASSWORD first and run again');
  }
  await client.call('POST', '/auth/login', { email, password });

  const orgs = await listAll(client, '/organisations?all=true');
  const clientOrg = orgs.find((o) => o.type === 'client' && key(o.name) === key(CLIENT));
  const contractors = new Map(orgs.filter((o) => o.type === 'contractor').map((o) => [key(o.name), o]));
  const people = new Map((await listAll(client, '/users')).map((u) => [String(u.email).toLowerCase(), u]));
  const existing = new Set((await listAll(client, '/projects')).map((p) => String(p.reference).toUpperCase()));

  const errors = [];
  if (!clientOrg) {
    const clients = orgs.filter((o) => o.type === 'client').map((o) => o.name);
    errors.push(`No client organisation is called "${CLIENT}". Clients that exist: ${clients.join(', ') || 'none'}`);
  }
  const skip = [];
  const create = [];
  for (const row of rows) {
    if (existing.has(row.reference)) {
      skip.push(row);
      continue;
    }
    const manager = people.get(row.manager);
    const contractor = row.contractor ? contractors.get(key(row.contractor)) : undefined;
    if (!manager) errors.push(`${row.reference}: no person has the email ${row.manager}`);
    else if (manager.status === 'disabled') errors.push(`${row.reference}: ${row.manager} is disabled`);
    if (row.contractor && !contractor) errors.push(`${row.reference}: no contractor organisation is called "${row.contractor}"`);
    if (manager && (!row.contractor || contractor)) create.push({ row, manager, contractor });
  }

  console.log(`Already in the database (skipped): ${skip.length}`);
  for (const r of skip) console.log(`  = ${r.reference}  ${r.name}`);
  console.log(`To create: ${create.length}${errors.length > 0 ? ' (only if every problem below is fixed)' : ''}`);
  for (const { row, manager, contractor } of create) {
    console.log(`  + ${row.reference}  ${row.name}  | ${row.county || 'no county'} | PM ${manager.fullName}${contractor ? ` | ${contractor.name}` : ' | no contractor'}`);
  }
  if (errors.length > 0) {
    console.log(`\nProblems (${errors.length}). Nothing will be created until these are fixed:`);
    for (const e of errors) console.log(`  ! ${e}`);
    process.exit(1);
  }
  if (!APPLY) {
    console.log('\nNothing was created. If this is right, run again with --apply.');
    return;
  }

  let created = 0;
  const failed = [];
  for (const { row, manager, contractor } of create) {
    const body = { reference: row.reference, name: row.name, clientOrganisationId: clientOrg.id, projectManagerUserId: manager.id };
    if (contractor) body.contractorOrganisationId = contractor.id;
    if (row.county) body.county = row.county;
    if (row.phase) body.lifecyclePhase = row.phase;
    if (row.budget) body.budget = Number(row.budget);
    try {
      await client.call('POST', '/projects', body);
      created += 1;
    } catch (error) {
      failed.push(`${row.reference}: ${error.message}`);
    }
  }
  console.log(`\nCreated ${created} of ${create.length}.`);
  if (failed.length > 0) {
    console.log('Failed:');
    for (const f of failed) console.log(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(`\nStopped: ${error.message}`);
  process.exit(1);
});
