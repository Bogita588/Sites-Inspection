// Copies the files the PDF reader loads at run time (its worker, its image decoders and its standard fonts) into public/pdfjs, so the app
// serves them itself and a PDF opens with no outside service. Runs after every install; the copies are not kept in git.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', 'pdfjs-dist');
const target = join(root, 'public', 'pdfjs');

if (!existsSync(source)) {
  console.log('pdfjs-dist is not installed; skipping the PDF reader files.');
  process.exit(0);
}
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(join(source, 'legacy', 'build', 'pdf.worker.min.mjs'), join(target, 'pdf.worker.min.mjs'));
cpSync(join(source, 'wasm'), join(target, 'wasm'), { recursive: true });
cpSync(join(source, 'standard_fonts'), join(target, 'standard_fonts'), { recursive: true });
console.log('PDF reader files copied to public/pdfjs.');
