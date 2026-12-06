import {
  boxCenter,
  boxFromPoints,
  expandBox,
  rotateAbout,
  rotatedBoxBounds,
  unionBoxes,
  type Box,
  type Vec2,
} from '../math/geometry';
import type {
  CustomElement,
  Element,
  ElementId,
  LineElement,
  ShapeElement,
  StrokeElement,
  TextElement,
} from '../model/types';
import { must } from '../util/must';

/**
 * Text layout is renderer-specific (fonts, kerning, wrapping), so the engine never guesses it.
 * The renderer, or a DOM measurer in the React binding, supplies this. Tests pass a fixed
 * measurer.
 */
export type TextMeasurer = (el: TextElement) => { width: number; height: number };

/**
 * Geometry a plugin contributes for its custom element type. This is the geometry subset of
 * `CustomElementDefinition` (module-boundaries §3.1). The plugin API itself is defined in A2-T3
 * and needs Architect approval; this internal shape is what the engine consumes.
 *
 * `getBounds` returns the element's UNROTATED local box in world coordinates, consistent with
 * `x/y/width/height`. Open question for the plugin API review: whether plugins may return
 * bounds larger than width/height, e.g. for labels that overflow.
 */
export interface CustomGeometry {
  getBounds?(el: CustomElement): Box;
  /** `point` is in the element's unrotated local frame, in world units. */
  hitTest?(el: CustomElement, point: Vec2, tolerance: number): boolean;
}

export interface GeometryContext {
  measureText: TextMeasurer;
  customGeometry?: (customType: string) => CustomGeometry | undefined;
}

/** Points stored flattened as [x,y,p,...] (stroke) or [x,y,...] (line), relative to (x,y). */
export function unflattenPoints(flat: readonly number[], stride: 2 | 3, ox = 0, oy = 0): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i + 1 < flat.length; i += stride) {
    out.push({ x: ox + must(flat[i]), y: oy + must(flat[i + 1]) });
  }
  return out;
}

export function strokePoints(el: StrokeElement): Vec2[] {
  return unflattenPoints(el.points, 3, el.x, el.y);
}

export function linePoints(el: LineElement): Vec2[] {
  return el.curve === 'smooth'
    ? sampleCatmullRom(unflattenPoints(el.points, 2, el.x, el.y))
    : unflattenPoints(el.points, 2, el.x, el.y);
}

/**
 * Centripetal-free uniform Catmull–Rom sampling through the control points. Renderers draw
 * `curve: 'smooth'` lines from this same polyline, so what you see is what hit-testing uses.
 */
export function sampleCatmullRom(pts: readonly Vec2[], segments = 12): Vec2[] {
  if (pts.length < 3) return pts.map((p) => ({ ...p }));
  const out: Vec2[] = [{ ...must(pts[0]) }];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? must(pts[i]);
    const p1 = must(pts[i]);
    const p2 = must(pts[i + 1]);
    const p3 = pts[i + 2] ?? p2;
    for (let s = 1; s <= segments; s++) {
      const t = s / segments;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

/**
 * Outline polygon for a shape, in its unrotated local frame (world units, offset by x/y).
 * Renderers must draw shapes from this function so rendering and hit-testing agree.
 * Ellipses are approximated by `ellipseSegments` vertices (used for outline distance only;
 * interior tests use the exact equation).
 */
export function shapeOutline(el: ShapeElement, ellipseSegments = 64): Vec2[] {
  const { x, y, width: w, height: h } = el;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const regular = (n: number, rx: number, ry: number, start = -Math.PI / 2): Vec2[] =>
    Array.from({ length: n }, (_, i) => {
      const a = start + (i * 2 * Math.PI) / n;
      return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
    });
  switch (el.shape) {
    case 'polygon':
      return regular(Math.min(12, Math.max(3, el.sides ?? 6)), w / 2, h / 2);
    case 'ellipse':
      return regular(ellipseSegments, w / 2, h / 2, 0);
    case 'diamond':
      return [
        { x: cx, y },
        { x: x + w, y: cy },
        { x: cx, y: y + h },
        { x, y: cy },
      ];
    case 'triangle':
      return [
        { x: cx, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ];
    case 'star': {
      const outer = regular(5, w / 2, h / 2);
      const inner = regular(5, w / 4, h / 4, -Math.PI / 2 + Math.PI / 5);
      return outer.flatMap((p, i) => [p, must(inner[i])]);
    }
    // 'rectangle', and every kind added by CR-A1-5a/5c whose exact outline is not implemented yet.
    // Schema §4.2: a reader that does not know a kind treats it as a rectangle. Known gap.
    default:
      return [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ];
  }
}

/**
 * Unrotated local box in world coordinates: the box that `x`, `y` and `rotation` refer to.
 * Groups have no local box of their own; this returns `null` for them.
 */
export function localBox(el: Element, ctx: GeometryContext): Box | null {
  switch (el.type) {
    case 'stroke':
      return boxFromPoints(strokePoints(el));
    case 'line':
      return boxFromPoints(unflattenPoints(el.points, 2, el.x, el.y));
    case 'shape':
    case 'image':
      return { x: el.x, y: el.y, width: el.width, height: el.height };
    case 'custom': {
      const custom = ctx.customGeometry?.(el.customType)?.getBounds?.(el);
      return custom ?? { x: el.x, y: el.y, width: el.width, height: el.height };
    }
    case 'text': {
      const m = ctx.measureText(el);
      return { x: el.x, y: el.y, width: el.width ?? m.width, height: m.height };
    }
    case 'group':
      return null;
  }
}

/** Extra world-space padding drawn outside the local box (ink width, outline width). */
export function visualPadding(el: Element): number {
  switch (el.type) {
    case 'stroke':
      return el.size / 2;
    case 'line':
      // Arrowheads extend about 2 stroke widths past the end point.
      return (
        el.stroke.width / 2 +
        (el.startArrow !== 'none' || el.endArrow !== 'none' ? el.stroke.width * 2 : 0)
      );
    case 'shape':
      return el.stroke ? el.stroke.width / 2 : 0;
    default:
      return 0;
  }
}

/** Centre of rotation: centre of the unrotated local box (schema §2). */
export function rotationCenter(el: Element, ctx: GeometryContext): Vec2 | null {
  const b = localBox(el, ctx);
  return b ? boxCenter(b) : null;
}

/**
 * Axis-aligned world bounds including visual padding and rotation. This is what the
 * spatial index stores and what culling uses. Groups resolve to the union of their members.
 */
export function worldBounds(
  el: Element,
  ctx: GeometryContext,
  elements?: Readonly<Record<ElementId, Element>>,
): Box | null {
  if (el.type === 'group') {
    if (!elements) return null;
    const members = Object.values(elements).filter((m) => m.groupId === el.id);
    return unionBoxes(members.map((m) => worldBounds(m, ctx)).filter((b): b is Box => b !== null));
  }
  const b = localBox(el, ctx);
  if (!b) return null;
  // Rotate the padded box about the UNPADDED centre (same centre since padding is uniform).
  return rotatedBoxBounds(expandBox(b, visualPadding(el)), el.rotation);
}

/** Map a world point into the element's unrotated local frame. */
export function toLocalFrame(el: Element, p: Vec2, ctx: GeometryContext): Vec2 {
  if (el.rotation === 0) return p;
  const c = rotationCenter(el, ctx);
  return c ? rotateAbout(p, c, -el.rotation) : p;
}

/** Map a point from the element's unrotated local frame into world space. */
export function fromLocalFrame(el: Element, p: Vec2, ctx: GeometryContext): Vec2 {
  if (el.rotation === 0) return p;
  const c = rotationCenter(el, ctx);
  return c ? rotateAbout(p, c, el.rotation) : p;
}
