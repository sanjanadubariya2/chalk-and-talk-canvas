// @vitest-environment node
/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BUILT_IN_HANDWRITING_FONTS } from '../handwriting';
import { UI_TYPEFACES } from '../typefaces';

// ADR-015: Atkinson Hyperlegible Next and Bricolage Grotesque, self-hosted, only the defined weights.
const require = createRequire(import.meta.url);
const srcDir = path.dirname(fileURLToPath(new URL('../index.ts', import.meta.url)));
const workspaceRoot = path.resolve(srcDir, '..', '..', '..');
const fontsCss = readFileSync(path.join(srcDir, 'fonts.css'), 'utf8');
const tokensCss = readFileSync(path.join(srcDir, 'styles', 'tokens.css'), 'utf8');

const imports = [...fontsCss.matchAll(/^@import\s+'([^']+)';/gm)].map((m) => m[1] ?? '');

/**
 * Package names allowed to provide fonts anywhere in the workspace: the two UI typefaces and the
 * bundled board handwriting fonts (ADR-016), which are content fonts, not UI typefaces.
 */
const ALLOWED_FONT_PACKAGES = new Set<string>([
  ...Object.values(UI_TYPEFACES).map((t) => t.package),
  ...BUILT_IN_HANDWRITING_FONTS.map((f) => f.package),
]);

describe('UI typefaces (ADR-015)', () => {
  it('fonts.css loads exactly the weights the design system defines', () => {
    const expected = Object.values(UI_TYPEFACES).flatMap((t) => [
      ...t.weights.map((w) => `${t.package}/${w}.css`),
      ...t.italicWeights.map((w) => `${t.package}/${w}-italic.css`),
    ]);
    expect([...imports].sort()).toEqual([...expected].sort());
  });

  it.each(imports)('%s resolves to a bundled file (no CDN)', (spec) => {
    expect(spec).not.toMatch(/^https?:|^\/\//);
    expect(existsSync(require.resolve(spec))).toBe(true);
  });

  it.each(imports)('%s declares the expected family', (spec) => {
    const css = readFileSync(require.resolve(spec), 'utf8');
    const families = new Set([...css.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]));
    const typeface = Object.values(UI_TYPEFACES).find((t) => spec.startsWith(`${t.package}/`));
    expect([...families]).toEqual([typeface?.family]);
  });

  it('the body and heading tokens lead with the ADR-015 families', () => {
    const flat = tokensCss.replace(/\n\s*/g, ' ');
    expect(/--cat-font-sans:\s*'([^']+)'/.exec(flat)?.[1]).toBe(UI_TYPEFACES.body.family);
    expect(/--cat-font-heading:\s*'([^']+)'/.exec(flat)?.[1]).toBe(UI_TYPEFACES.heading.family);
  });
});

describe('no other typeface reaches the build', () => {
  const manifests = [
    'package.json',
    'e2e/package.json',
    ...['apps', 'packages'].flatMap((group) =>
      readdirSync(path.join(workspaceRoot, group)).map((name) =>
        path.join(group, name, 'package.json'),
      ),
    ),
  ].filter((m) => existsSync(path.join(workspaceRoot, m)));

  it.each(manifests)('%s depends on no other font package', (manifest) => {
    const pkg = JSON.parse(readFileSync(path.join(workspaceRoot, manifest), 'utf8')) as Record<
      string,
      Record<string, string> | undefined
    >;
    const deps = Object.keys({ ...pkg['dependencies'], ...pkg['devDependencies'] });
    const fonts = deps.filter((d) => /^@fontsource(-variable)?\//.test(d));
    expect(fonts.filter((d) => !ALLOWED_FONT_PACKAGES.has(d))).toEqual([]);
  });

  it('no source, stylesheet or HTML file references a font CDN or a superseded typeface', () => {
    const banned =
      /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit|@fontsource(-variable)?\/(inter|plus-jakarta-sans)\b|'Inter( Variable)?'|Plus Jakarta Sans/;
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', 'dist', '__tests__'].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(css|html|tsx?)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
          if (banned.test(readFileSync(full, 'utf8'))) offenders.push(full);
        }
      }
    };
    for (const group of ['apps', 'packages']) walk(path.join(workspaceRoot, group));
    expect(offenders).toEqual([]);
  });
});
