// A1-T4 acceptance: the shell route's initial JavaScript is at most 250 kB gzip. "Initial" means
// the scripts index.html loads and everything they import statically; lazy chunks (the canvas
// and its renderer, the dev gallery) are not counted. Runs after `vite build`, so CI measures it.
import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { gzipSync } from 'node:zlib';

const BUDGET = 250 * 1024;
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');

const entries = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="\/([^"]+\.js)"/g)].map(
  (m) => m[1],
);
if (entries.length === 0) throw new Error('No scripts found in dist/index.html');

const seen = new Set();
const queue = [...entries];
while (queue.length > 0) {
  const file = queue.pop();
  if (seen.has(file)) continue;
  seen.add(file);
  const code = readFileSync(join(dist, file), 'utf8');
  // Static imports only: `import … from "./x.js"`, `import "./x.js"` and `export … from "./x.js"`.
  for (const m of code.matchAll(
    /(?:^|[;\n}])\s*(?:import|export)\s*(?:[^'"()]*?\bfrom\s*)?["'](\.{1,2}\/[^"']+\.js)["']/g,
  )) {
    queue.push(posix.join(posix.dirname(file), m[1]));
  }
}

let total = 0;
for (const file of [...seen].sort()) {
  const size = gzipSync(readFileSync(join(dist, file))).length;
  total += size;
  console.log(`${(size / 1024).toFixed(1).padStart(8)} kB  ${file}`);
}
const verdict = total <= BUDGET ? 'within' : 'OVER';
console.log(
  `${(total / 1024).toFixed(1).padStart(8)} kB  initial JS (gzip), ${verdict} the ${BUDGET / 1024} kB budget`,
);
if (total > BUDGET) process.exit(1);
