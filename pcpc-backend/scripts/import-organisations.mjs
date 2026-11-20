/* global process, console */
// Adds organisations (for example the contractors) from a CSV, through the real API, so every rule and audit entry applies.
//   node scripts/import-organisations.mjs --api https://pcpc-api.pleng.net/api/v1 --file scripts/data/contractors.csv --type contractor
// Without --apply it only CHECKS and reports: nothing is created. Add --apply to create them.
// The CSV has a header row with a "name" column. The sign-in is asked for here, so no password is typed into your shell history.
// Safe to repeat: a name that already exists (any capitals) is skipped, never duplicated.
import { readFileSync } from 'node:fs';
import { Client, ask, clean, key, parseCsv } from './lib/import-tools.mjs';

const TYPES = ['client', 'contractor', 'other'];

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : (process.argv[i + 1] ?? fallback);
}
const API = (arg('api', '') ?? '').replace(/\/+$/, '');
const FILE = arg('file', '');
const TYPE = arg('type', 'contractor');
const APPLY = process.argv.includes('--apply');

if (!API || !FILE || !TYPES.includes(TYPE)) {
  console.error(`Usage: node scripts/import-organisations.mjs --api <https://.../api/v1> --file <file.csv> [--type ${TYPES.join('|')}] [--apply]`);
  process.exit(2);
}

function readNames(path) {
  const rows = parseCsv(readFileSync(path, 'utf8'));
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const column = header.indexOf('name');
  if (column === -1) throw new Error('The CSV needs a header row with a "name" column');
  const seen = new Map();
  const problems = [];
  rows.slice(1).forEach((cells, index) => {
    const name = clean(cells[column] ?? '');
    const line = index + 2;
    if (name.length < 2 || name.length > 200) return problems.push(`line ${line}: the name must be 2 to 200 characters ("${name}")`);
    if (seen.has(key(name))) return problems.push(`line ${line}: "${name}" is listed twice (also on line ${seen.get(key(name)).line})`);
    seen.set(key(name), { line, name });
  });
  return { names: [...seen.values()].map((v) => v.name), problems };
}

async function main() {
  const { names, problems } = readNames(FILE);
  if (problems.length > 0) {
    console.error('The file has problems. Fix them, then run again:');
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`\nServer: ${API}\nFile:   ${FILE} (${names.length} names, type: ${TYPE})\nMode:   ${APPLY ? 'APPLY (will create)' : 'CHECK ONLY (creates nothing)'}\n`);

  const client = new Client(API);
  const email = process.env.IMPORT_EMAIL ?? (await ask('Sign in as (email): ', false));
  const password = process.env.IMPORT_PASSWORD ?? (await ask('Password: ', true));
  if (!email || !password) {
    throw new Error('No email or password was read. In Git Bash the prompt cannot read typing: set IMPORT_EMAIL and IMPORT_PASSWORD first (see the usage note) and run again');
  }
  await client.call('POST', '/auth/login', { email, password });

  const existing = new Map();
  for (let offset = 0; ; offset += 200) {
    const page = await client.call('GET', `/organisations?all=true&limit=200&offset=${offset}`);
    for (const org of page) existing.set(key(org.name), org);
    if (page.length < 200) break;
  }

  const toCreate = names.filter((n) => !existing.has(key(n)));
  const already = names.filter((n) => existing.has(key(n)));
  console.log(`Already in the database (skipped): ${already.length}`);
  for (const n of already) console.log(`  = ${n}  [${existing.get(key(n)).type}${existing.get(key(n)).isActive === false ? ', switched off' : ''}]`);
  console.log(`To create: ${toCreate.length}`);
  for (const n of toCreate) console.log(`  + ${n}`);

  if (!APPLY) {
    console.log('\nNothing was created. If this is right, run again with --apply.');
    return;
  }
  let created = 0;
  const failed = [];
  for (const name of toCreate) {
    try {
      await client.call('POST', '/organisations', { name, type: TYPE });
      created += 1;
    } catch (error) {
      failed.push(`${name}: ${error.message}`);
    }
  }
  console.log(`\nCreated ${created} of ${toCreate.length}.`);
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
