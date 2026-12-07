/**
 * A4-T4 bundle budget. Three.js must stay out of the shell's initial bundle: it is reached only
 * through the dynamic `import('three')` in `scene.ts`, so bundlers put it in its own chunk that is
 * fetched the first time a model is drawn. The code that registering the plugin pulls in eagerly
 * (everything statically reachable from `index.ts`, without Three.js) has a size budget.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const here = import.meta.dirname;
const packageSrc = resolve(here, '..');

/** Source bytes, before minifying, that registering the plugin may add to the initial bundle. */
const EAGER_SOURCE_BUDGET_BYTES = 80_000;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? sources(join(dir, d.name))
      : /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name)
        ? [join(dir, d.name)]
        : [],
  );

/** Static, value-level import specifiers (type-only imports are erased). */
function staticImports(code: string): string[] {
  const out: string[] = [];
  const re = /^\s*(import|export)\s+(type\s+)?[^;]*?from\s+'([^']+)'/gms;
  for (const m of code.matchAll(re)) {
    if (m[2] || !m[3]) continue;
    out.push(m[3]);
  }
  return out;
}

describe('model-3d bundle', () => {
  it('imports three only dynamically, and only in scene.ts', () => {
    for (const file of sources(packageSrc)) {
      const code = readFileSync(file, 'utf8');
      const name = file.slice(packageSrc.length + 1).replaceAll('\\', '/');
      expect(
        staticImports(code).filter((s) => s === 'three' || s.startsWith('three/')),
        name,
      ).toEqual([]);
      const dynamic = [...code.matchAll(/import\(\s*'(three[^']*)'\s*\)/g)].map((m) => m[1]);
      expect(dynamic, name).toEqual(name === 'model-3d/scene.ts' ? ['three'] : []);
    }
  });

  it('keeps the eagerly loaded model-3d code within the budget', () => {
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const spec of staticImports(readFileSync(file, 'utf8'))) {
        if (!spec.startsWith('.')) continue;
        const base = resolve(dirname(file), spec);
        const next = [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find((f) => {
          try {
            readFileSync(f);
            return true;
          } catch {
            return false;
          }
        });
        if (next) visit(next);
      }
    };
    visit(join(here, 'index.ts'));
    const bytes = [...seen].reduce((sum, f) => sum + readFileSync(f).length, 0);
    expect([...seen].every((f) => f.startsWith(here))).toBe(true);
    expect(bytes).toBeLessThan(EAGER_SOURCE_BUDGET_BYTES);
  });
});
