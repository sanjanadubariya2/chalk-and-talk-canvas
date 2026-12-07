// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Read from disk: Vitest does not return CSS source for ?raw imports.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const accessCss = read('../styles/access.css');

describe('access.css (A1-T18)', () => {
  it('is loaded by the shared preset', () => {
    expect(read('../tailwind.css')).toContain("@import './styles/access.css';");
  });

  it('styles every access attribute that apps/web sets', () => {
    for (const attr of [
      'data-high-contrast',
      'data-easy-read',
      'data-reduce-motion',
      'data-low-power',
    ]) {
      expect(accessCss, attr).toContain(`[${attr}]`);
    }
  });

  it('builds high contrast from theme tokens, so it holds in Light and Dark', () => {
    expect(accessCss).toMatch(/--cat-text-muted:\s*var\(--cat-text\)/);
    expect(accessCss).toMatch(/--cat-text-subtle:\s*var\(--cat-text\)/);
    expect(accessCss).toMatch(/--cat-border:\s*var\(--cat-border-strong\)/);
    expect(read('../styles/base.css')).toContain('var(--cat-focus-width, 2px)');
  });

  it('stops motion for reduce motion and low power, and only removes effects in low power', () => {
    expect(accessCss).toMatch(
      /:is\(\[data-reduce-motion\], \[data-low-power\]\)[^{]*\{[^}]*--cat-duration-fast: 0ms/,
    );
    expect(accessCss).toMatch(/\[data-low-power\][^{]*\{[^}]*--cat-shadow-xs: none/);
  });
});
