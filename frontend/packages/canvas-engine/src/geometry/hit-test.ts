import {
  boxContainsBox,
  boxContainsPoint,
  boxCorners,
  boxesIntersect,
  distToPolyline,
  expandBox,
  pointInPolygon,
  segmentDistance,
  type Box,
  type Vec2,
} from '../math/geometry';
import type { Element, ShapeElement } from '../model/types';
import {
  linePoints,
  localBox,
  shapeContours,
  strokePoints,
  toLocalFrame,
  worldBounds,
  type GeometryContext,
} from './element-geometry';
import { guarded } from '../util/guarded';
import { must } from '../util/must';

/**
 * Precise point hit-test. `p` is in world space; `tolerance` is in world units (convert a
 * screen slop with `screenToWorldDistance`). Groups are never hit directly; selection maps a
 * member hit to its group. This function ignores `locked`; callers decide policy.
 */
export function hitTestElement(
  el: Element,
  p: Vec2,
  tolerance: number,
  ctx: GeometryContext,
): boolean {
  if (el.type === 'group') return false;
  const local = toLocalFrame(el, p, ctx);
  switch (el.type) {
    case 'stroke': {
      const pts = strokePoints(el);
      return distToPolyline(local, pts) <= el.size / 2 + tolerance;
    }
    case 'line':
      return distToPolyline(local, linePoints(el)) <= el.stroke.width / 2 + tolerance;
    case 'shape':
      return hitTestShape(el, local, tolerance);
    case 'custom': {
      // Plugins get the point relative to the element's x, y, rotation removed: the frame they
      // draw in (plugin-api.md §4.1).
      const r = ctx.customElement?.(el);
      if (r?.model.hitTest) {
        const hit = guarded(() =>
          r.model.hitTest?.(r.element, { x: local.x - el.x, y: local.y - el.y }, tolerance),
        );
        if (hit !== undefined) return hit;
      }
      const b = localBox(el, ctx);
      return b !== null && boxContainsPoint(expandBox(b, tolerance), local);
    }
    case 'text':
    case 'image': {
      const b = localBox(el, ctx);
      return b !== null && boxContainsPoint(expandBox(b, tolerance), local);
    }
  }
}

function hitTestShape(el: ShapeElement, local: Vec2, tolerance: number): boolean {
  const strokeHalf = el.stroke ? el.stroke.width / 2 : 0;
  // Filled, labelled or fully invisible shapes are hit anywhere inside. An unfilled outline
  // shape is hit only near its outline, so ink drawn inside a box stays selectable.
  const interiorHits = el.fill !== null || el.label !== undefined || el.stroke === null;
  if (interiorHits && insideShape(el, local)) return true;
  return shapeContours(el).some(
    (contour) => distToPolyline(local, contour, true) <= strokeHalf + tolerance,
  );
}

function insideShape(el: ShapeElement, local: Vec2): boolean {
  if (el.shape === 'ellipse') {
    const rx = el.width / 2;
    const ry = el.height / 2;
    if (rx === 0 || ry === 0) return false;
    const nx = (local.x - (el.x + rx)) / rx;
    const ny = (local.y - (el.y + ry)) / ry;
    return nx * nx + ny * ny <= 1;
  }
  // Even-odd over every contour, so the hole of a `ring` is not inside.
  return shapeContours(el).filter((contour) => pointInPolygon(local, contour)).length % 2 === 1;
}

export type MarqueeMode = 'contain' | 'intersect';

/**
 * Marquee test. `contain`: the element's world bounds lie fully inside the marquee (default
 * for drag-select). `intersect`: any visible part touches the marquee; for strokes and lines
 * this is precise against the polyline, otherwise it uses world bounds.
 */
export function marqueeHitsElement(
  el: Element,
  marquee: Box,
  mode: MarqueeMode,
  ctx: GeometryContext,
): boolean {
  const bounds = worldBounds(el, ctx);
  if (!bounds) return false;
  if (mode === 'contain') return boxContainsBox(marquee, bounds);
  if (!boxesIntersect(marquee, bounds)) return false;
  if (el.type !== 'stroke' && el.type !== 'line') return true;
  // Precise: marquee corners in the element's local frame form a (possibly rotated) polygon.
  const poly = boxCorners(marquee).map((c) => toLocalFrame(el, c, ctx));
  const pts = el.type === 'stroke' ? strokePoints(el) : linePoints(el);
  const pad = el.type === 'stroke' ? el.size / 2 : el.stroke.width / 2;
  if (pts.some((p) => pointInPolygon(p, poly))) return true;
  for (let i = 1; i < pts.length; i++) {
    for (let j = 0; j < 4; j++) {
      if (
        segmentDistance(must(pts[i - 1]), must(pts[i]), must(poly[j]), must(poly[(j + 1) % 4])) <=
        pad
      )
        return true;
    }
  }
  return false;
}

/**
 * Does the eraser's swept path segment `a`–`b` (world space, radius `radius` in world units)
 * touch this stroke? The v1 eraser deletes whole strokes only (schema §4.1).
 */
export function eraserSegmentHitsStroke(
  el: Element,
  a: Vec2,
  b: Vec2,
  radius: number,
  ctx: GeometryContext,
): boolean {
  if (el.type !== 'stroke') return false;
  const la = toLocalFrame(el, a, ctx);
  const lb = toLocalFrame(el, b, ctx);
  const pts = strokePoints(el);
  const reach = el.size / 2 + radius;
  if (pts.length === 1) return segmentDistance(la, lb, must(pts[0]), must(pts[0])) <= reach;
  for (let i = 1; i < pts.length; i++) {
    if (segmentDistance(la, lb, must(pts[i - 1]), must(pts[i])) <= reach) return true;
  }
  return false;
}

/** Sort comparator for paint order (fractional index ascending, id as a stable tiebreak). */
export function comparePaintOrder(a: Element, b: Element): number {
  if (a.index < b.index) return -1;
  if (a.index > b.index) return 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Pick the top-most element at `p` among `candidates` (normally from the spatial index).
 * Locked elements are skipped unless `includeLocked`.
 */
export function pickTopmost(
  candidates: readonly Element[],
  p: Vec2,
  tolerance: number,
  ctx: GeometryContext,
  options: { includeLocked?: boolean; filter?: (el: Element) => boolean } = {},
): Element | null {
  const sorted = [...candidates].sort(comparePaintOrder);
  for (let i = sorted.length - 1; i >= 0; i--) {
    const el = must(sorted[i]);
    if (el.locked && !options.includeLocked) continue;
    if (options.filter && !options.filter(el)) continue;
    if (hitTestElement(el, p, tolerance, ctx)) return el;
  }
  return null;
}
