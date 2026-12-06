// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  applyPinch,
  applyWheel,
  panBy,
  screenToWorld,
  visibleWorldBox,
  worldToScreen,
  zoomBy,
  zoomTo,
  zoomToFit,
  type Viewport,
} from './viewport';

const vp: Viewport = { x: 100, y: -50, zoom: 2 };

describe('viewport transforms', () => {
  it('screen ↔ world round-trips', () => {
    const w = { x: 123.4, y: -56.7 };
    const s = worldToScreen(vp, w);
    const back = screenToWorld(vp, s);
    expect(back.x).toBeCloseTo(w.x);
    expect(back.y).toBeCloseTo(w.y);
    expect(screenToWorld(vp, { x: 0, y: 0 })).toEqual({ x: 100, y: -50 });
    expect(screenToWorld(vp, { x: 20, y: 20 })).toEqual({ x: 110, y: -40 });
  });

  it('pans by a screen delta (content follows the finger)', () => {
    const next = panBy(vp, { x: 20, y: 0 });
    expect(next.x).toBe(90); // dragging right reveals content to the left
    expect(worldToScreen(next, { x: 110, y: 0 }).x).toBe(
      worldToScreen(vp, { x: 110, y: 0 }).x + 20,
    );
  });

  it('keeps the anchor point fixed while zooming and clamps zoom', () => {
    const anchor = { x: 300, y: 200 };
    const before = screenToWorld(vp, anchor);
    const next = zoomBy(vp, 1.7, anchor);
    const after = screenToWorld(next, anchor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(zoomTo(vp, 100, anchor).zoom).toBe(8);
    expect(zoomTo(vp, 0.0001, anchor, { min: 0.25, max: 4 }).zoom).toBe(0.25);
  });

  it('zoom-to-fit centres content and never zooms in past 1 by default', () => {
    const size = { width: 1000, height: 800 };
    const fit = zoomToFit({ x: 0, y: 0, width: 2000, height: 400 }, size, { padding: 0 });
    expect(fit.zoom).toBeCloseTo(0.5);
    const centre = screenToWorld(fit, { x: 500, y: 400 });
    expect(centre.x).toBeCloseTo(1000);
    expect(centre.y).toBeCloseTo(200);
    expect(zoomToFit({ x: 0, y: 0, width: 10, height: 10 }, size).zoom).toBe(1);
    const vis = visibleWorldBox(fit, size);
    expect(vis.width).toBeCloseTo(2000);
  });

  it('wheel pans; ctrl+wheel (and trackpad pinch) zooms about the pointer', () => {
    const base = {
      deltaX: 0,
      deltaY: 100,
      deltaMode: 0 as const,
      ctrlKey: false,
      metaKey: false,
      screen: { x: 50, y: 50 },
    };
    const panned = applyWheel(vp, base);
    expect(panned.zoom).toBe(2);
    expect(panned.y).toBeCloseTo(-50 + 100 / 2);
    const zoomed = applyWheel(vp, { ...base, ctrlKey: true });
    expect(zoomed.zoom).toBeLessThan(2); // wheel down = zoom out
    const a = screenToWorld(vp, base.screen);
    const b = screenToWorld(zoomed, base.screen);
    expect(b.x).toBeCloseTo(a.x);
    // Line-mode deltas are scaled to pixels.
    expect(applyWheel(vp, { ...base, deltaY: 3, deltaMode: 1 }).y).toBeCloseTo(-50 + 48 / 2);
  });

  it('pinch: zoom follows finger distance and content follows the midpoint', () => {
    const start = {
      viewport: { x: 0, y: 0, zoom: 1 },
      a: { x: 100, y: 100 },
      b: { x: 200, y: 100 },
    };
    const next = applyPinch(start, { x: 50, y: 100 }, { x: 250, y: 100 });
    expect(next.zoom).toBeCloseTo(2);
    // World point that was under the start midpoint (150,100) stays under the new midpoint.
    const w = screenToWorld(next, { x: 150, y: 100 });
    expect(w.x).toBeCloseTo(150);
    const moved = applyPinch(start, { x: 110, y: 120 }, { x: 210, y: 120 });
    expect(moved.zoom).toBeCloseTo(1);
    expect(screenToWorld(moved, { x: 160, y: 120 }).x).toBeCloseTo(150);
  });
});
