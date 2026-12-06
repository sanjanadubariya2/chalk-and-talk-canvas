// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { line, rect, stroke, testGeometry, text, uid } from '../test-support/fixtures';
import type { CustomElement, ShapeElement } from '../model/types';
import { localBox, shapeOutline, worldBounds, type GeometryContext } from './element-geometry';
import {
  eraserSegmentHitsStroke,
  hitTestElement,
  marqueeHitsElement,
  pickTopmost,
} from './hit-test';
import { must } from '../util/must';

const g = testGeometry;

describe('element geometry', () => {
  it('stroke local box comes from relative points; bounds include half the ink width', () => {
    const s = stroke(uid('s'), { x: 10, y: 20, points: [0, 0, 0.5, 50, 30, 0.5], size: 10 });
    expect(localBox(s, g)).toEqual({ x: 10, y: 20, width: 50, height: 30 });
    expect(worldBounds(s, g)).toEqual({ x: 5, y: 15, width: 60, height: 40 });
  });

  it('rotated bounds grow to cover the rotated box', () => {
    const r = rect(uid('r'), {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      rotation: Math.PI / 4,
      stroke: null,
      fill: { color: '#FF0000' },
    });
    const b = must(worldBounds(r, g));
    expect(b.width).toBeCloseTo(100 * Math.SQRT2);
    expect(b.x + b.width / 2).toBeCloseTo(50);
  });

  it('text uses the injected measurer unless it has a fixed width', () => {
    expect(localBox(text(uid('t'), { fontSize: 20 }), g)).toEqual({
      x: 0,
      y: 0,
      width: 50,
      height: 25,
    });
    expect(must(localBox(text(uid('t'), { width: 200 }), g)).width).toBe(200);
  });

  it('group bounds are the union of members; groups are not hit-testable', () => {
    const grp = {
      id: uid('g'),
      type: 'group' as const,
      pageId: uid('p'),
      index: 'a',
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
    };
    const a = rect(uid('a'), { groupId: uid('g'), stroke: null, fill: { color: '#000000' } });
    const b = rect(uid('b'), {
      groupId: uid('g'),
      x: 200,
      stroke: null,
      fill: { color: '#000000' },
    });
    expect(worldBounds(grp, g, { g: grp, a, b })).toEqual({ x: 0, y: 0, width: 300, height: 50 });
    expect(hitTestElement(grp, { x: 10, y: 10 }, 5, g)).toBe(false);
  });

  it('builds outlines for every shape kind inside the shape box', () => {
    for (const shape of [
      'rectangle',
      'ellipse',
      'triangle',
      'diamond',
      'star',
      'polygon',
    ] as const) {
      const el = rect(uid('s'), {
        shape,
        x: 10,
        y: 10,
        width: 80,
        height: 40,
        sides: 5,
      }) as ShapeElement;
      const pts = shapeOutline(el);
      expect(pts.length).toBeGreaterThanOrEqual(3);
      for (const p of pts) {
        expect(p.x).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(p.x).toBeLessThanOrEqual(90 + 1e-9);
        expect(p.y).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(p.y).toBeLessThanOrEqual(50 + 1e-9);
      }
    }
  });
});

describe('hit testing', () => {
  it('strokes: hit within half width plus tolerance of the polyline', () => {
    const s = stroke(uid('s'), { points: [0, 0, 0.5, 100, 0, 0.5], size: 4 });
    expect(hitTestElement(s, { x: 50, y: 2 }, 0, g)).toBe(true);
    expect(hitTestElement(s, { x: 50, y: 5 }, 0, g)).toBe(false);
    expect(hitTestElement(s, { x: 50, y: 5 }, 3, g)).toBe(true);
    const dot = stroke(uid('d'), { x: 10, y: 10, points: [0, 0, 0.5] });
    expect(hitTestElement(dot, { x: 11, y: 10 }, 0, g)).toBe(true);
  });

  it('unfilled shapes hit on the outline only; filled shapes hit inside', () => {
    const outline = rect(uid('o'), { width: 100, height: 100 });
    expect(hitTestElement(outline, { x: 50, y: 50 }, 2, g)).toBe(false);
    expect(hitTestElement(outline, { x: 50, y: 1 }, 2, g)).toBe(true);
    const filled = rect(uid('f'), { width: 100, height: 100, fill: { color: '#FFFFFF' } });
    expect(hitTestElement(filled, { x: 50, y: 50 }, 0, g)).toBe(true);
    const ell = rect(uid('e'), {
      shape: 'ellipse',
      width: 100,
      height: 50,
      fill: { color: '#FFFFFF' },
    });
    expect(hitTestElement(ell, { x: 50, y: 25 }, 0, g)).toBe(true);
    expect(hitTestElement(ell, { x: 2, y: 2 }, 0, g)).toBe(false); // corner of the box, outside the ellipse
  });

  it('respects rotation about the local box centre', () => {
    // A thin 100×10 bar rotated 90° stands vertically around its centre (50, 5).
    const bar = rect(uid('b'), {
      width: 100,
      height: 10,
      rotation: Math.PI / 2,
      stroke: null,
      fill: { color: '#000000' },
    });
    expect(hitTestElement(bar, { x: 50, y: 50 }, 0, g)).toBe(true);
    expect(hitTestElement(bar, { x: 90, y: 5 }, 0, g)).toBe(false);
  });

  it('lines: hit along the segment', () => {
    const l = line(uid('l'), { points: [0, 0, 100, 100] });
    expect(hitTestElement(l, { x: 50, y: 51 }, 1, g)).toBe(true);
    expect(hitTestElement(l, { x: 50, y: 70 }, 1, g)).toBe(false);
  });

  it('custom elements use plugin geometry when provided, else their box', () => {
    const c: CustomElement = {
      id: uid('c'),
      type: 'custom',
      pageId: uid('p'),
      index: 'a',
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
      customType: 'test/circle',
      customVersion: 1,
      width: 100,
      height: 100,
      data: {},
    };
    expect(hitTestElement(c, { x: 2, y: 2 }, 0, g)).toBe(true);
    const ctx: GeometryContext = {
      ...g,
      customGeometry: (t) =>
        t === 'test/circle'
          ? { hitTest: (_el, p) => Math.hypot(p.x - 50, p.y - 50) <= 50 }
          : undefined,
    };
    expect(hitTestElement(c, { x: 2, y: 2 }, 0, ctx)).toBe(false);
    expect(hitTestElement(c, { x: 50, y: 50 }, 0, ctx)).toBe(true);
  });

  it('picks the top-most element by fractional index and skips locked ones', () => {
    const below = rect(uid('below'), { index: 'a0', fill: { color: '#000000' } });
    const above = rect(uid('above'), { index: 'a1', fill: { color: '#000000' } });
    expect(pickTopmost([above, below], { x: 10, y: 10 }, 0, g)?.id).toBe(uid('above'));
    expect(pickTopmost([{ ...above, locked: true }, below], { x: 10, y: 10 }, 0, g)?.id).toBe(
      uid('below'),
    );
  });

  it('marquee: contain vs precise intersect for strokes', () => {
    const diag = stroke(uid('s'), { points: [0, 0, 0.5, 100, 100, 0.5], size: 2 });
    expect(
      marqueeHitsElement(diag, { x: -10, y: -10, width: 200, height: 200 }, 'contain', g),
    ).toBe(true);
    expect(marqueeHitsElement(diag, { x: 0, y: 0, width: 50, height: 50 }, 'contain', g)).toBe(
      false,
    );
    // Corner region that the bounds cover but the diagonal never crosses.
    expect(marqueeHitsElement(diag, { x: 70, y: 0, width: 30, height: 20 }, 'intersect', g)).toBe(
      false,
    );
    expect(marqueeHitsElement(diag, { x: 40, y: 40, width: 20, height: 20 }, 'intersect', g)).toBe(
      true,
    );
  });

  it('eraser segments hit strokes they sweep across, not other element types', () => {
    const s = stroke(uid('s'), { points: [0, 0, 0.5, 100, 0, 0.5], size: 2 });
    expect(eraserSegmentHitsStroke(s, { x: 50, y: -20 }, { x: 50, y: 20 }, 1, g)).toBe(true);
    expect(eraserSegmentHitsStroke(s, { x: 50, y: 10 }, { x: 60, y: 10 }, 2, g)).toBe(false);
    expect(eraserSegmentHitsStroke(rect(uid('r')), { x: 0, y: 0 }, { x: 10, y: 0 }, 5, g)).toBe(
      false,
    );
  });
});
