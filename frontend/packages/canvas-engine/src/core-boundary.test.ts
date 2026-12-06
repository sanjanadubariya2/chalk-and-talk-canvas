// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The engine core (everything in `src/` except `src/view/`) must stay renderer-independent:
 * no React, no PixiJS or Konva, no view-layer import (engine-architecture §1, A2-T2 acceptance).
 * The core tsconfig (no DOM lib) blocks DOM types; this test blocks the imports a lib setting
 * cannot see. A workspace lint rule for the same is requested from Agent 1 (CR-A2-4).
 */
const SRC = path.dirname(fileURLToPath(import.meta.url));
const FORBIDDEN = [
  /^react(-dom)?(\/|$)/u,
  /^pixi\.js(\/|$)/u,
  /^konva(\/|$)/u,
  /(^|\/)view(\/|$)/u,
  /(^|\/)spike(\/|$)/u,
];

function coreFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'view' ? [] : coreFiles(full);
    return /\.tsx?$/u.test(name) ? [full] : [];
  });
}

describe('core boundary', () => {
  it('core modules import no React, renderer or view code', () => {
    const offenders: string[] = [];
    for (const file of coreFiles(SRC)) {
      const source = readFileSync(file, 'utf8');
      for (const m of source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/gu)) {
        const spec = m[1] ?? '';
        if (FORBIDDEN.some((re) => re.test(spec)))
          offenders.push(`${path.relative(SRC, file)} → ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('finds the core files it checks', () => {
    expect(coreFiles(SRC).length).toBeGreaterThan(20);
  });
});

/**
 * Untrusted content (plugin-api.md §1.6, binding): document text, plugin data and AI proposals
 * never reach an HTML sink. No engine source (core or view, tests excluded) may use one; text
 * goes through `textContent` or canvas text. A workspace lint rule for the plugin packages is
 * requested from Agent 1.
 */
const HTML_SINKS =
  /\b(?:innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|srcdoc|createContextualFragment|DOMParser)\b|\bdocument\.write(?:ln)?\b/u;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/u.test(name) && !/\.test\.tsx?$/u.test(name) ? [full] : [];
  });
}

describe('untrusted content', () => {
  it('no engine source uses an HTML sink', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      readFileSync(file, 'utf8')
        .split(/\r?\n/u)
        .forEach((line, i) => {
          if (HTML_SINKS.test(line)) offenders.push(`${path.relative(SRC, file)}:${i + 1}`);
        });
    }
    expect(offenders).toEqual([]);
  });

  it('the scan sees the view layer too, and the pattern catches each sink', () => {
    expect(sourceFiles(SRC).some((f) => f.includes(`${path.sep}view${path.sep}`))).toBe(true);
    for (const line of [
      'el.innerHTML = x',
      'el.outerHTML = x',
      "el.insertAdjacentHTML('beforeend', x)",
      'document.write(x)',
      '<div dangerouslySetInnerHTML={{ __html: x }} />',
      'frame.srcdoc = x',
      'range.createContextualFragment(x)',
      'new DOMParser()',
    ]) {
      expect(HTML_SINKS.test(line), line).toBe(true);
    }
    expect(HTML_SINKS.test('el.textContent = x')).toBe(false);
  });
});
