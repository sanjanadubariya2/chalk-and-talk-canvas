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
