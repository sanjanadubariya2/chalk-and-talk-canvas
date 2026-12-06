// Extracts the labelled fixtures from the AI contract proposal (the single source of truth).
// A fixture is a fenced block that follows `<!-- fixture: <name> ... -->` with no other fixture
// marker in between. Used by tests (via src/test-support) and by generate-demo-recordings.mjs.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolved with node:path because test environments such as jsdom replace the global URL.
export const CONTRACT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../docs/api-contracts/ai/ai-contract-proposal.md',
);

/** @param {string} markdown @returns {Map<string, { lang: string, body: string, invalid: boolean }>} */
export function extractFixtures(markdown) {
  const text = markdown.replace(/\r\n/g, '\n');
  const marker = /<!-- fixture: (\S+)([^>]*)-->/g;
  const markers = [...text.matchAll(marker)];
  const fixtures = new Map();
  markers.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < markers.length ? (markers[i + 1]?.index ?? text.length) : text.length;
    const section = text.slice(start, end);
    const fence = /```(\w*)\n([\s\S]*?)```/.exec(section);
    if (!fence) return; // defined by reference only (for example event.proposal)
    const name = m[1] ?? '';
    fixtures.set(name, {
      lang: fence[1] ?? '',
      body: fence[2] ?? '',
      invalid: name.includes('.invalid.') || /\(invalid/.test(m[2] ?? ''),
    });
  });
  return fixtures;
}

export function loadContractFixtures() {
  return extractFixtures(readFileSync(CONTRACT_PATH, 'utf8'));
}
