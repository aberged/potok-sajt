// The build must stay small: every visitor's frame loads all of it, and the
// whole app goes into a group's description. Fails past the budget.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const BUDGET = 350 * 1024;
const file = new URL('../dist/potok-build.html', import.meta.url);
const bytes = readFileSync(file);
const gzip = gzipSync(bytes).length;

console.log(`potok-build.html: ${(bytes.length / 1024).toFixed(1)} KB (${(gzip / 1024).toFixed(1)} KB gzip), budget ${BUDGET / 1024} KB`);

if (bytes.length > BUDGET) {
  console.error('Over the budget.');
  process.exit(1);
}
