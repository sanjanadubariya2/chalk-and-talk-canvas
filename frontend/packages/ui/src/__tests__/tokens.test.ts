// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../contrast';

// Read from disk: Vitest does not return CSS source for ?raw imports.
const tokensCss = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

/** Collects the custom properties declared in the first block whose selector starts with `selector`. */
function block(selector: string): Record<string, string> {
  const start = tokensCss.indexOf(selector);
  if (start < 0) throw new Error(`No block for ${selector}`);
  const open = tokensCss.indexOf('{', start);
  const close = tokensCss.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const m of tokensCss.slice(open + 1, close).matchAll(/--cat-([\w-]+):\s*([^;]+);/g)) {
    if (m[1] && m[2]) out[m[1]] = m[2].trim();
  }
  return out;
}

const light = block(':root {');
const darkExplicit = block(":root[data-theme='dark']");
const darkSystem = block(':root:not([data-theme])');
const themes: Record<string, Record<string, string>> = {
  light,
  dark: { ...light, ...darkExplicit },
};

// [foreground, background, minimum]. 4.5 for text, 3 for non-text UI (WCAG 2.2 AA 1.4.3 and 1.4.11).
const PAIRS: [string, string, number][] = [
  ['text', 'surface', 4.5],
  ['text', 'bg', 4.5],
  ['text-muted', 'surface', 4.5],
  ['text-muted', 'hover', 4.5],
  ['text-subtle', 'surface', 4.5],
  ['text-subtle', 'bg', 4.5],
  ['text-subtle', 'surface-sunken', 4.5],
  ['on-primary', 'primary', 4.5],
  ['on-primary', 'primary-hover', 4.5],
  ['primary-text', 'primary-subtle', 4.5],
  ['primary-text', 'surface', 4.5],
  ['on-danger', 'danger', 4.5],
  ['danger', 'surface', 4.5],
  ['warning', 'warning-subtle', 4.5],
  ['success', 'success-subtle', 4.5],
  ['info', 'info-subtle', 4.5],
  ['surface', 'text', 4.5], // tooltips: surface-coloured text on a text-coloured chip
  ['border-strong', 'surface', 3],
  ['focus', 'surface', 3],
  ['focus', 'bg', 3],
  ['primary', 'surface', 3],
];

const color = (t: Record<string, string>, key: string) => {
  const v = t[key];
  if (!v) throw new Error(`Missing token --cat-${key}`);
  return v;
};

describe('design tokens: WCAG 2.2 AA contrast in the Light and Dark appearances', () => {
  for (const [name, t] of Object.entries(themes)) {
    it.each(PAIRS)(`${name}: %s on %s meets %s:1`, (fg, bg, min) => {
      expect(contrastRatio(color(t, fg), color(t, bg))).toBeGreaterThanOrEqual(min);
    });
  }

  it('Auto on a dark system uses exactly the Dark values', () => {
    expect(darkSystem).toEqual(darkExplicit);
  });
});
