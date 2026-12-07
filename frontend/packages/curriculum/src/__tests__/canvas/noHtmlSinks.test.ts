// @vitest-environment node
/// <reference types="node" />
/**
 * Untrusted content (plugin-api.md §1.6, module-boundaries §3.1): no production source in this
 * package uses an HTML sink, and the canvas element code never builds a URL itself.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(full);
    return /\.tsx?$/u.test(entry.name) ? [full] : [];
  });
}

const SINKS =
  /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|dangerouslySetInnerHTML|srcdoc|createContextualFragment|DOMParser)\b/u;

describe('untrusted content', () => {
  const files = sources(SRC);

  it('finds the package sources', () => {
    expect(files.some((f) => f.endsWith(path.join('canvas', 'pdfPagePlugin.ts')))).toBe(true);
  });

  it('uses no HTML sink anywhere in src/', () => {
    const offenders = files.filter((f) => SINKS.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('canvas element code gets asset URLs only from RenderContext.assetUrl', () => {
    const canvasFiles = files.filter((f) => f.includes(`${path.sep}canvas${path.sep}`));
    for (const f of canvasFiles) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/\/api\/v1\/|https?:\/\/|fetch\(/u);
    }
  });
});
