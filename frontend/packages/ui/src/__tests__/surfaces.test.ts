// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../contrast';
import { CANVAS_SURFACES, getCanvasSurface, surfaceForBackground } from '../surfaces';

const tokensCss = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

function surfaceBlock(id: string): Record<string, string> {
  const start = tokensCss.indexOf(`[data-canvas-surface='${id}']`);
  if (start < 0) throw new Error(`No tokens.css block for ${id}`);
  const body = tokensCss.slice(tokensCss.indexOf('{', start) + 1, tokensCss.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--cat-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]?.trim()]),
  );
}

describe('canvas surfaces (ADR-017, master-product-definition §3.3)', () => {
  it('are exactly Paper, Graphite and Chalkboard with the approved values', () => {
    expect(CANVAS_SURFACES.map((s) => [s.id, s.background, s.defaultInk, s.tone])).toEqual([
      ['paper', '#ffffff', '#111827', 'light'],
      ['graphite', '#1a1f25', '#f1f4f7', 'dark'],
      ['chalkboard', '#1f3b2d', '#f3f0e2', 'dark'],
    ]);
  });

  it('are frozen data', () => {
    expect(Object.isFrozen(CANVAS_SURFACES)).toBe(true);
    for (const s of CANVAS_SURFACES) expect(Object.isFrozen(s)).toBe(true);
  });

  it.each(CANVAS_SURFACES)('$id matches its tokens.css block', (s) => {
    const css = surfaceBlock(s.id);
    expect(css['canvas-bg']).toBe(s.background);
    expect(css['canvas-pattern']).toBe(s.pattern);
    expect(css['canvas-ink']).toBe(s.defaultInk);
  });

  it.each([
    ['paper', 17.7],
    ['graphite', 15.0],
    ['chalkboard', 10.7],
  ] as const)('%s default ink is %s:1, at least 7:1 (readable across a room)', (id, figure) => {
    const s = getCanvasSurface(id);
    const ratio = contrastRatio(s.defaultInk, s.background);
    expect(ratio).toBeGreaterThanOrEqual(7);
    expect(ratio).toBeCloseTo(figure, 1);
  });

  it('finds a preset from a stored background colour, in either case', () => {
    expect(surfaceForBackground('#FFFFFF')?.id).toBe('paper');
    expect(surfaceForBackground('#1F3B2D')?.id).toBe('chalkboard');
    expect(surfaceForBackground('#123456')).toBeUndefined();
    expect(() => getCanvasSurface('slate' as never)).toThrow(/Unknown canvas surface/);
  });
});
