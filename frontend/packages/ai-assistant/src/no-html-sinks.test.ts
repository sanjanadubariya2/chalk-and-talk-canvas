// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * AI output is untrusted input (CLAUDE.md §4). The package renders it only as React text and
 * elements built by `SafeMarkdown`, so no source file may use an HTML or code-execution sink.
 * The behavioural XSS tests are in `ui/ui.test.tsx`; this guard stops a sink being added later.
 * A workspace lint rule (`react/no-danger`) would cover the same; root lint config is Agent 1's.
 */
const SRC = path.dirname(fileURLToPath(import.meta.url));
const SELF = path.basename(fileURLToPath(import.meta.url));

const SINKS: readonly [string, RegExp][] = [
  ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML\s*[=:]/u],
  ['innerHTML or outerHTML assignment', /\.(?:inner|outer)HTML\s*[+]?=/u],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\s*\(/u],
  ['document.write', /\bdocument\.write(?:ln)?\s*\(/u],
  ['createContextualFragment', /\bcreateContextualFragment\s*\(/u],
  ['DOMParser', /\bnew\s+DOMParser\s*\(/u],
  ['eval', /(?<![.\w])eval\s*\(/u],
  ['new Function', /\bnew\s+Function\s*\(/u],
  ['srcdoc', /\bsrcDoc\s*=|\bsrcdoc\s*=/u],
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/u.test(name) && name !== SELF ? [full] : [];
  });
}

describe('no HTML sinks for untrusted AI output', () => {
  it('finds the package sources', () => {
    expect(sourceFiles(SRC).some((f) => f.endsWith('SafeMarkdown.tsx'))).toBe(true);
  });

  it('no source file uses an HTML or code-execution sink', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const source = readFileSync(file, 'utf8');
      for (const [name, re] of SINKS) {
        if (re.test(source)) offenders.push(`${path.relative(SRC, file)}: ${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
