// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { localBox } from '../geometry/element-geometry';
import { boxCenter, rotateAbout } from '../math/geometry';
import type { Element } from '../model/types';
import { rect, stroke, testGeometry, text, uid } from '../test-support/fixtures';
import {
  handlePositions,
  hitTestHandles,
  moveLeaves,
  resizeFrame,
  rotateLeaves,
  scaleLeaves,
  selectionFrame,
  supportsFreeAspect,
} from './transform';
import { must } from '../util/must';

const g = testGeometry;
const apply = (el: Element, u: { changes: object }) => ({ ...el, ...u.changes }) as Element;

describe('selection frame and handles', () => {
  it('single element: own box and rotation; multiple: axis-aligned union', () => {
    const a = rect(uid('a'), { rotation: 0.3 });
    expect(selectionFrame([a], g)).toEqual({
      box: { x: 0, y: 0, width: 100, height: 50 },
      rotation: 0.3,
    });
    const b = rect(uid('b'), { x: 200 });
    expect(selectionFrame([rect(uid('a')), b], g)).toEqual({
      box: { x: 0, y: 0, width: 300, height: 50 },
      rotation: 0,
    });
  });

  it('handles rotate with the frame and are hit-testable', () => {
    const frame = { box: { x: 0, y: 0, width: 100, height: 100 }, rotation: Math.PI / 2 };
    const pos = handlePositions(frame, 20);
    // nw corner (0,0) rotated 90° clockwise about (50,50) lands at (100,0).
    expect(pos.nw.x).toBeCloseTo(100);
    expect(pos.nw.y).toBeCloseTo(0);
    expect(hitTestHandles(frame, pos.se, 4, 20)).toBe('se');
    expect(hitTestHandles(frame, pos.rotate, 4, 20)).toBe('rotate');
    expect(hitTestHandles(frame, { x: 50, y: 50 }, 4, 20)).toBeNull();
  });

  describe('44 × 44 px touch targets (ADR-025)', () => {
    const frame = { box: { x: 0, y: 0, width: 200, height: 200 }, rotation: 0 };

    it('a target is a square of side 2 × halfSize centred on the handle', () => {
      expect(hitTestHandles(frame, { x: 200 + 21.9, y: 200 + 21.9 }, 22, 44)).toBe('se');
      expect(hitTestHandles(frame, { x: 200 + 22.1, y: 200 }, 22, 44)).toBeNull();
      expect(hitTestHandles(frame, { x: 200 - 21.9, y: 200 - 21.9 }, 22, 44)).toBe('se');
      expect(hitTestHandles(frame, { x: 100 + 21, y: -21 }, 22, 44)).toBe('n');
    });

    it('scales with zoom: the caller passes 22 / zoom world units', () => {
      const zoom = 4;
      expect(hitTestHandles(frame, { x: 205, y: 205 }, 22 / zoom, 44 / zoom)).toBe('se');
      expect(hitTestHandles(frame, { x: 206, y: 200 }, 22 / zoom, 44 / zoom)).toBeNull();
    });

    it('the top-edge and rotate targets do not overlap at the default offset', () => {
      expect(hitTestHandles(frame, { x: 100, y: -21 }, 22, 44)).toBe('n');
      expect(hitTestHandles(frame, { x: 100, y: -23 }, 22, 44)).toBe('rotate');
      expect(hitTestHandles(frame, { x: 100, y: -66 }, 22, 44)).toBe('rotate');
      expect(hitTestHandles(frame, { x: 100, y: -67 }, 22, 44)).toBeNull();
    });

    it('targets follow the frame rotation', () => {
      const rotated = { ...frame, rotation: Math.PI / 4 };
      const se = handlePositions(rotated, 44).se;
      const c = boxCenter(rotated.box);
      // 20 units further out along the frame's own x axis: inside the square target.
      const outward = rotateAbout({ x: 220, y: 200 }, c, rotated.rotation);
      expect(se.x).toBeCloseTo(rotateAbout({ x: 200, y: 200 }, c, rotated.rotation).x);
      expect(hitTestHandles(rotated, outward, 22, 44)).toBe('se');
    });

    it('overlapping targets resolve to the nearest handle', () => {
      const small = { box: { x: 0, y: 0, width: 30, height: 30 }, rotation: 0 };
      expect(hitTestHandles(small, { x: 31, y: -2 }, 22, 44)).toBe('ne');
      expect(hitTestHandles(small, { x: 15, y: -3 }, 22, 44)).toBe('n');
      expect(hitTestHandles(small, { x: 33, y: 16 }, 22, 44)).toBe('e');
    });

    it('the middle of a small selection stays a move target', () => {
      const small = { box: { x: 0, y: 0, width: 30, height: 30 }, rotation: 0 };
      expect(hitTestHandles(small, { x: 15, y: 15 }, 22, 44)).toBeNull();
      // Inside, a target reaches inward a quarter of the side (7.5), not 22.
      expect(hitTestHandles(small, { x: 7, y: 7 }, 22, 44)).toBe('nw');
      expect(hitTestHandles(small, { x: 11, y: 11 }, 22, 44)).toBeNull();
      // On a large selection the full 22 reaches inward.
      expect(hitTestHandles(frame, { x: 21, y: 21 }, 22, 44)).toBe('nw');
    });
  });
});

describe('resize', () => {
  it('keeps the opposite corner fixed for an unrotated frame', () => {
    const frame = { box: { x: 0, y: 0, width: 100, height: 50 }, rotation: 0 };
    expect(resizeFrame(frame, 'se', { x: 200, y: 150 }).box).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 150,
    });
    expect(resizeFrame(frame, 'nw', { x: -50, y: -50 }).box).toEqual({
      x: -50,
      y: -50,
      width: 150,
      height: 100,
    });
    expect(resizeFrame(frame, 'e', { x: 300, y: 999 }).box).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 50,
    });
  });

  it('keeps the opposite corner fixed in world space for a rotated frame', () => {
    const frame = { box: { x: 0, y: 0, width: 100, height: 50 }, rotation: 0.7 };
    const c = boxCenter(frame.box);
    const nwWorld = rotateAbout({ x: 0, y: 0 }, c, 0.7);
    const target = rotateAbout({ x: 180, y: 90 }, c, 0.7);
    const next = resizeFrame(frame, 'se', target);
    expect(next.box.width).toBeCloseTo(180);
    expect(next.box.height).toBeCloseTo(90);
    const nwAfter = rotateAbout({ x: next.box.x, y: next.box.y }, boxCenter(next.box), 0.7);
    expect(nwAfter.x).toBeCloseTo(nwWorld.x);
    expect(nwAfter.y).toBeCloseTo(nwWorld.y);
  });

  it('keepAspect, fromCenter and minimum size (no flipping)', () => {
    const frame = { box: { x: 0, y: 0, width: 100, height: 50 }, rotation: 0 };
    expect(resizeFrame(frame, 'se', { x: 300, y: 60 }, { keepAspect: true }).box).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 150,
    });
    expect(resizeFrame(frame, 'e', { x: 150, y: 0 }, { fromCenter: true }).box).toEqual({
      x: -50,
      y: 0,
      width: 200,
      height: 50,
    });
    const crushed = resizeFrame(frame, 'se', { x: -500, y: -500 }).box;
    expect(crushed.x).toBe(0);
    expect(crushed.width).toBe(1);
  });

  it('scales shapes and strokes (points, size) and keeps them normalised', () => {
    const r = rect(uid('r'), { x: 0, y: 0, width: 100, height: 50 });
    const s = stroke(uid('s'), { x: 100, y: 50, points: [0, 0, 0.3, 100, 50, 0.9], size: 4 });
    const from = must(selectionFrame([r, s], g));
    const to = resizeFrame(from, 'se', { x: 400, y: 200 }); // 2× both axes
    const [ur, us] = scaleLeaves([r, s], from, to, g);
    const r2 = apply(r, must(ur));
    const s2 = apply(s, must(us));
    expect(localBox(r2, g)).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    expect(s2).toMatchObject({ x: 200, y: 100, points: [0, 0, 0.3, 200, 100, 0.9], size: 8 });
  });

  it('text corner resize scales font size; e/w resize changes only the wrap width', () => {
    const t = text(uid('t'), { fontSize: 20 }); // measured 50×25
    const from = must(selectionFrame([t], g));
    const big = must(
      scaleLeaves(
        [t],
        from,
        resizeFrame(from, 'se', { x: 100, y: 50 }, { keepAspect: true }),
        g,
      )[0],
    );
    expect(big.changes).toMatchObject({ fontSize: 40, x: 0, y: 0 });
    const wide = must(
      scaleLeaves([t], from, resizeFrame(from, 'e', { x: 150, y: 0 }), g, {
        textWidthOnly: true,
      })[0],
    );
    expect(wide.changes).toMatchObject({ width: 150, x: 0 });
    expect('fontSize' in wide.changes).toBe(false);
  });

  it('forces uniform scaling when a leaf is rotated relative to the frame', () => {
    const frame = { box: { x: 0, y: 0, width: 10, height: 10 }, rotation: 0 };
    expect(
      supportsFreeAspect(frame, [rect(uid('a')), rect(uid('b'), { rotation: Math.PI / 2 })]),
    ).toBe(true);
    expect(supportsFreeAspect(frame, [rect(uid('a'), { rotation: 0.4 })])).toBe(false);
  });
});

describe('move and rotate', () => {
  it('moves leaves by a world delta', () => {
    expect(must(moveLeaves([rect(uid('a'), { x: 5, y: 5 })], { x: 10, y: -5 })[0]).changes).toEqual(
      {
        x: 15,
        y: 0,
      },
    );
  });

  it('rotates leaves about the pivot and accumulates their own rotation', () => {
    const a = rect(uid('a'), { x: 0, y: 0, width: 20, height: 20 }); // centre (10,10)
    const [u] = rotateLeaves([a], { x: 110, y: 10 }, Math.PI, g);
    const a2 = apply(a, must(u));
    expect(a2.x).toBeCloseTo(200);
    expect(a2.y).toBeCloseTo(0);
    expect(Math.abs(a2.rotation)).toBeCloseTo(Math.PI);
  });
});
