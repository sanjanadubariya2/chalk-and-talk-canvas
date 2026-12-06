// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { line, rect, stroke, testGeometry, text, uid } from '../test-support/fixtures';
import type { CustomElement, ShapeElement } from '../model/types';
import {
  localBox,
  shapeContours,
  shapeOutline,
  worldBounds,
  type GeometryContext,
} from './element-geometry';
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
    // Plugins get the point relative to the element's x, y (plugin-api.md §4.1).
    const moved = { ...c, x: 200, y: 100 };
    const ctx: GeometryContext = {
      ...g,
      customElement: (el) =>
        el.customType === 'test/circle'
          ? { model: { hitTest: (_el, p) => Math.hypot(p.x - 50, p.y - 50) <= 50 }, element: el }
          : null,
    };
    expect(hitTestElement(moved, { x: 202, y: 102 }, 0, ctx)).toBe(false);
    expect(hitTestElement(moved, { x: 250, y: 150 }, 0, ctx)).toBe(true);
    // A throwing plugin falls back to the box instead of breaking hit-testing.
    const throwing: GeometryContext = {
      ...g,
      customElement: (el) => ({
        model: {
          hitTest: () => {
            throw new Error('plugin bug');
          },
          getBounds: () => {
            throw new Error('plugin bug');
          },
        },
        element: el,
      }),
    };
    expect(hitTestElement(moved, { x: 202, y: 102 }, 0, throwing)).toBe(true);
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

describe('shape kinds (CR-A1-5a/5c outlines)', () => {
  const box = { x: 100, y: 200, width: 120, height: 80 };
  const filled = (shape: ShapeElement['shape'], extra: Partial<ShapeElement> = {}) =>
    rect(uid('k'), { ...box, shape, fill: { color: '#FF0000' }, stroke: null, ...extra });
  const area = (pts: { x: number; y: number }[]) =>
    Math.abs(
      pts.reduce((a, p, i) => {
        const q = must(pts[(i + 1) % pts.length]);
        return a + p.x * q.y - q.x * p.y;
      }, 0) / 2,
    );

  const KINDS: ShapeElement['shape'][] = [
    'rounded-rectangle',
    'right-triangle',
    'parallelogram',
    'trapezium',
    'kite',
    'semicircle',
    'sector',
    'ring',
    'heart',
    'cross',
    'block-arrow',
    'cloud',
    'speech-bubble',
    'sticky-note',
  ];

  it.each(KINDS)('%s has its own outline inside the box, with real area', (shape) => {
    const contours = shapeContours(filled(shape));
    const outer = must(contours[0]);
    const rectangle = shapeContours(filled('rectangle'))[0];
    expect(outer).not.toEqual(rectangle);
    expect(area(outer)).toBeGreaterThan(0.15 * box.width * box.height);
    for (const p of contours.flat()) {
      expect(p.x).toBeGreaterThanOrEqual(box.x - 1e-9);
      expect(p.x).toBeLessThanOrEqual(box.x + box.width + 1e-9);
      expect(p.y).toBeGreaterThanOrEqual(box.y - 1e-9);
      expect(p.y).toBeLessThanOrEqual(box.y + box.height + 1e-9);
    }
  });

  it('hit-testing follows the real outline, not the box', () => {
    const corner = { x: box.x + 1, y: box.y + 1 }; // inside the box, outside most outlines
    const hit = (shape: ShapeElement['shape'], p: { x: number; y: number }, extra = {}) =>
      hitTestElement(filled(shape, extra), p, 0, g);
    for (const shape of ['heart', 'cross', 'kite', 'cloud', 'semicircle', 'trapezium'] as const)
      expect(hit(shape, corner)).toBe(false);
    expect(hit('rounded-rectangle', corner)).toBe(false);
    expect(hit('rounded-rectangle', corner, { cornerRadius: 0 })).toBe(true);
    expect(hit('cross', { x: 160, y: 240 })).toBe(true);
    expect(hit('right-triangle', { x: 105, y: 275 })).toBe(true);
    expect(hit('right-triangle', { x: 215, y: 205 })).toBe(false);
  });

  it('a ring has a hole: its centre is not part of the shape', () => {
    const centre = { x: 160, y: 240 };
    expect(shapeContours(filled('ring'))).toHaveLength(2);
    expect(hitTestElement(filled('ring'), centre, 0, g)).toBe(false);
    expect(hitTestElement(filled('ring'), { x: 105, y: 240 }, 0, g)).toBe(true);
    expect(hitTestElement(filled('ring', { innerRatio: 0.1 }), { x: 140, y: 240 }, 0, g)).toBe(
      true,
    );
  });

  it('a sector sweeps clockwise from 12 o’clock by `sweep`', () => {
    const quarter = filled('sector'); // default π/2: the top-right quarter
    expect(hitTestElement(quarter, { x: 180, y: 220 }, 0, g)).toBe(true);
    expect(hitTestElement(quarter, { x: 140, y: 260 }, 0, g)).toBe(false);
    const half = filled('sector', { sweep: Math.PI });
    expect(hitTestElement(half, { x: 180, y: 260 }, 0, g)).toBe(true);
    expect(hitTestElement(half, { x: 140, y: 260 }, 0, g)).toBe(false);
  });

  it('an unfilled outline shape is hit near every contour (the ring’s inner edge too)', () => {
    const ring = rect(uid('r'), { ...box, shape: 'ring', fill: null });
    // Inner contour: radius 0.5 × (60, 40) around (160, 240) → (190, 240) on the right.
    expect(hitTestElement(ring, { x: 190, y: 240 }, 1, g)).toBe(true);
    expect(hitTestElement(ring, { x: 175, y: 240 }, 1, g)).toBe(false);
  });

  it('shapeOutline is the outer contour', () => {
    expect(shapeOutline(filled('ring'))).toEqual(shapeContours(filled('ring'))[0]);
  });
});
