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
 * Outline polygon for a shape, in its unrotated local frame (world units, offset by x/y): the
 * outer contour of `shapeContours`. Ellipses are approximated by `ellipseSegments` vertices
 * (used for outline distance only; interior tests use the exact equation).
 */
export function shapeOutline(el: ShapeElement, ellipseSegments = 64): Vec2[] {
  return must(shapeContours(el, ellipseSegments)[0]);
}

/** Default corner radius for `rounded-rectangle` and `sticky-note` (schema §4.2). */
export const DEFAULT_CORNER_RATIO = 0.12;
/** Default `sector` sweep and `ring` inner ratio (schema §4.2). */
export const DEFAULT_SECTOR_SWEEP = Math.PI / 2;
export const DEFAULT_RING_INNER_RATIO = 0.5;

/**
 * Closed contours of a shape in its unrotated local frame (world units, offset by x/y), filled
 * with the even-odd rule: the first is the outer contour; any further ones are holes (`ring`).
 * Every point lies inside the element's box. Renderers draw shapes from this function and
 * hit-testing uses it, so what is drawn is what can be clicked.
 */
export function shapeContours(el: ShapeElement, ellipseSegments = 64): Vec2[][] {
  const { x, y, width: w, height: h } = el;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const regular = (n: number, rx: number, ry: number, start = -Math.PI / 2): Vec2[] =>
    Array.from({ length: n }, (_, i) => {
      const a = start + (i * 2 * Math.PI) / n;
      return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
    });
  /** Points (x+u·w, y+v·h) from unit-box coordinates. */
  const unit = (...uv: [number, number][]): Vec2[] =>
    uv.map(([u, v]) => ({ x: x + u * w, y: y + v * h }));
  const radius = Math.min(
    el.cornerRadius ?? DEFAULT_CORNER_RATIO * Math.min(w, h),
    Math.min(w, h) / 2,
  );

  switch (el.shape) {
    case 'polygon':
      return [regular(Math.min(12, Math.max(3, el.sides ?? 6)), w / 2, h / 2)];
    case 'ellipse':
      return [regular(ellipseSegments, w / 2, h / 2, 0)];
    case 'diamond':
      return [unit([0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5])];
    case 'triangle':
      return [unit([0.5, 0], [1, 1], [0, 1])];
    case 'star': {
      const outer = regular(5, w / 2, h / 2);
      const inner = regular(5, w / 4, h / 4, -Math.PI / 2 + Math.PI / 5);
      return [outer.flatMap((p, i) => [p, must(inner[i])])];
    }
    case 'rounded-rectangle':
    case 'sticky-note':
      return [roundedRect(x, y, w, h, radius)];
    case 'right-triangle':
      // Right angle at the bottom-left corner.
      return [unit([0, 0], [1, 1], [0, 1])];
    case 'parallelogram':
      return [unit([0.25, 0], [1, 0], [0.75, 1], [0, 1])];
    case 'trapezium':
      // Parallel sides top and bottom; the top is the shorter one.
      return [unit([0.25, 0], [0.75, 0], [1, 1], [0, 1])];
    case 'kite':
      return [unit([0.5, 0], [1, 0.35], [0.5, 1], [0, 0.35])];
    case 'semicircle': {
      // Flat side along the bottom edge, arc through the top-centre.
      const n = Math.max(8, Math.round(ellipseSegments / 2));
      return [
        Array.from({ length: n + 1 }, (_, i) => {
          const a = Math.PI + (i * Math.PI) / n;
          return { x: cx + (w / 2) * Math.cos(a), y: y + h + h * Math.sin(a) };
        }),
      ];
    }
    case 'sector': {
      // Wedge of the inscribed ellipse, starting at 12 o'clock and sweeping clockwise.
      const sweep = el.sweep ?? DEFAULT_SECTOR_SWEEP;
      const n = Math.max(2, Math.ceil((ellipseSegments * sweep) / (2 * Math.PI)));
      const arc = Array.from({ length: n + 1 }, (_, i) => {
        const a = -Math.PI / 2 + (i * sweep) / n;
        return { x: cx + (w / 2) * Math.cos(a), y: cy + (h / 2) * Math.sin(a) };
      });
      return [sweep >= 2 * Math.PI - 1e-9 ? arc.slice(0, -1) : [{ x: cx, y: cy }, ...arc]];
    }
    case 'ring': {
      const k = el.innerRatio ?? DEFAULT_RING_INNER_RATIO;
      return [
        regular(ellipseSegments, w / 2, h / 2, 0),
        regular(ellipseSegments, (k * w) / 2, (k * h) / 2, 0),
      ];
    }
    case 'heart':
      return [heart(x, y, w, h, ellipseSegments)];
    case 'cross': {
      const a = 1 / 3;
      const b = 2 / 3;
      return [
        unit(
          [a, 0],
          [b, 0],
          [b, a],
          [1, a],
          [1, b],
          [b, b],
          [b, 1],
          [a, 1],
          [a, b],
          [0, b],
          [0, a],
          [a, a],
        ),
      ];
    }
    case 'block-arrow': {
      // Pointing right: shaft half the height, head 40% of the width.
      const head = 0.6;
      return [
        unit([0, 0.25], [head, 0.25], [head, 0], [1, 0.5], [head, 1], [head, 0.75], [0, 0.75]),
      ];
    }
    case 'cloud':
      return [cloud(cx, cy, w / 2, h / 2, ellipseSegments)];
    case 'speech-bubble':
      return [speechBubble(x, y, w, h)];
    // 'rectangle'. Schema §4.2: a reader that does not know a kind treats it as a rectangle.
    default:
      return [unit([0, 0], [1, 0], [1, 1], [0, 1])];
  }
}

const CORNER_STEPS = 8;

/** Clockwise from the top-left, corners rounded with radius `r`. */
function roundedRect(x: number, y: number, w: number, h: number, r: number): Vec2[] {
  if (r <= 0)
    return [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
  const corners: [number, number, number][] = [
    [x + w - r, y + r, -Math.PI / 2], // top-right: from 12 to 3 o'clock
    [x + w - r, y + h - r, 0], // bottom-right
    [x + r, y + h - r, Math.PI / 2], // bottom-left
    [x + r, y + r, Math.PI], // top-left
  ];
  return corners.flatMap(([ccx, ccy, start]) =>
    Array.from({ length: CORNER_STEPS + 1 }, (_, i) => {
      const a = start + (i * Math.PI) / 2 / CORNER_STEPS;
      return { x: ccx + r * Math.cos(a), y: ccy + r * Math.sin(a) };
    }),
  );
}

/** The classic parametric heart, scaled to fill the box. */
function heart(x: number, y: number, w: number, h: number, segments: number): Vec2[] {
  const raw = Array.from({ length: segments }, (_, i) => {
    const t = (i * 2 * Math.PI) / segments;
    return {
      x: 16 * Math.sin(t) ** 3,
      y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
    };
  });
  const b = boxFromPoints(raw);
  return raw.map((p) => ({
    x: x + ((p.x - b.x) / b.width) * w,
    y: y + ((p.y - b.y) / b.height) * h,
  }));
}

/** Nine outward bumps around the inscribed ellipse; the bumps touch the box. */
function cloud(cx: number, cy: number, rx: number, ry: number, segments: number): Vec2[] {
  const bumps = 9;
  const n = Math.max(bumps * 6, segments);
  return Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n;
    const k = 0.82 + 0.18 * Math.abs(Math.sin((bumps * a) / 2));
    return { x: cx + rx * k * Math.cos(a), y: cy + ry * k * Math.sin(a) };
  });
}

/** A rounded body over the top 80% of the box, with a tail down to the bottom-left. */
function speechBubble(x: number, y: number, w: number, h: number): Vec2[] {
  const bodyH = 0.8 * h;
  const r = Math.min(DEFAULT_CORNER_RATIO * Math.min(w, bodyH), Math.min(w, bodyH) / 2);
  const body = roundedRect(x, y, w, bodyH, r);
  // roundedRect runs top-right, bottom-right, bottom-left, top-left corners (9 points each):
  // the bottom edge lies between the bottom-right and bottom-left corners.
  const split = 2 * (CORNER_STEPS + 1);
  const bottom = y + bodyH;
  const tail = [
    { x: x + 0.35 * w, y: bottom },
    { x: x + 0.12 * w, y: y + h },
    { x: x + 0.2 * w, y: bottom },
  ];
  return [...body.slice(0, split), ...tail, ...body.slice(split)];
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
