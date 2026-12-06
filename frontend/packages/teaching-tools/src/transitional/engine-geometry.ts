import { add, cross, distance, dot, length, lerp, normalize, scale, sub, type Vec2 } from './vec2';
import { PARALLEL_SINE_TOLERANCE, SEGMENT_PARAMETER_TOLERANCE } from '../shared/tolerances';

/**
 * TRANSITIONAL, PACKAGE-PRIVATE generic geometry (ADR-012, module-boundaries §1.1).
 *
 * Generic canvas-geometry primitives are owned by Agent 2 (`@cat/canvas-engine`).
 * They live here only until A2-T3 publishes the approved engine export. They are
 * NOT exported from the `@cat/teaching-tools` public index (a test enforces this).
 * On adoption: delete this file and vec2.ts, and import the engine's versions.
 * Hand-off spec: docs/modules/teaching-tools/geometry-handoff.md.
 */

/**
 * Angle helpers.
 *
 * Two conventions appear in this package and are always named explicitly:
 * - **world angle**: radians, measured CLOCKWISE on screen from +x, because world
 *   space is y-down (canvas-document-schema §2). Used for poses and arcs.
 * - **reading**: what a student reads off an instrument, in degrees,
 *   COUNTER-CLOCKWISE on screen (standard maths orientation).
 */
export const TAU = Math.PI * 2;

export const degToRad = (deg: number): number => (deg * Math.PI) / 180;

export const radToDeg = (rad: number): number => (rad * 180) / Math.PI;

/** Normalise radians to [0, 2π). */
export function normalizeRadians(angle: number): number {
  const r = angle % TAU;
  const n = r < 0 ? r + TAU : r;
  return n === TAU || Object.is(n, -0) ? 0 : n;
}

/** Normalise degrees to [0, 360). */
export function normalizeDegrees(deg: number): number {
  const r = deg % 360;
  const n = r < 0 ? r + 360 : r;
  return n === 360 || Object.is(n, -0) ? 0 : n;
}

/** Shortest signed rotation from `from` to `to`, in (-π, π]. */
export function signedAngleDelta(from: number, to: number): number {
  let d = normalizeRadians(to - from);
  if (d > Math.PI) d -= TAU;
  return d;
}

/** An infinite line through `point` with (not necessarily unit) `direction`. */
export interface Line {
  readonly point: Vec2;
  readonly direction: Vec2;
}

export const midpoint = (a: Vec2, b: Vec2): Vec2 => lerp(a, b, 0.5);

export const lineThrough = (a: Vec2, b: Vec2): Line => ({ point: a, direction: sub(b, a) });

/** Intersection of two infinite lines. Null when parallel or degenerate. */
export function intersectLines(l1: Line, l2: Line): Vec2 | null {
  const denom = cross(l1.direction, l2.direction);
  if (
    denom === 0 ||
    Math.abs(denom) < PARALLEL_SINE_TOLERANCE * length(l1.direction) * length(l2.direction)
  )
    return null;
  const t = cross(sub(l2.point, l1.point), l2.direction) / denom;
  return add(l1.point, scale(l1.direction, t));
}

/** Intersection of segments a1–a2 and b1–b2 (endpoints included). Null if they do not cross or are parallel. */
export function intersectSegments(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Vec2 | null {
  const r = sub(a2, a1);
  const s = sub(b2, b1);
  const denom = cross(r, s);
  if (denom === 0) return null;
  const qp = sub(b1, a1);
  const t = cross(qp, s) / denom;
  const u = cross(qp, r) / denom;
  const tol = SEGMENT_PARAMETER_TOLERANCE;
  if (t < -tol || t > 1 + tol || u < -tol || u > 1 + tol) return null;
  return add(a1, scale(r, t));
}

/** Foot of the perpendicular from `p` onto the infinite line a–b. Null if a = b. */
export function perpendicularFoot(p: Vec2, a: Vec2, b: Vec2): Vec2 | null {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  if (len2 === 0) return null;
  return add(a, scale(ab, dot(sub(p, a), ab) / len2));
}

/** Shortest distance from `p` to the infinite line a–b. */
export function distanceToLine(p: Vec2, a: Vec2, b: Vec2): number | null {
  const foot = perpendicularFoot(p, a, b);
  return foot ? distance(p, foot) : null;
}

/** Shortest distance from `p` to segment a–b. */
export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  if (len2 === 0) return distance(p, a);
  const t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2));
  return distance(p, add(a, scale(ab, t)));
}

/**
 * Area of a simple polygon (shoelace formula), always ≥ 0.
 * Coordinates are taken relative to the first vertex so precision does not
 * depend on how far the polygon is from the world origin.
 */
export function polygonArea(points: readonly Vec2[]): number {
  const [o, ...rest] = points;
  if (o === undefined || rest.length < 2) return 0;
  let sum = 0;
  let prev: Vec2 | undefined;
  for (const p of rest) {
    if (prev !== undefined) sum += cross(sub(prev, o), sub(p, o));
    prev = p;
  }
  return Math.abs(sum) / 2;
}

/** Perimeter of a closed polygon. */
export function polygonPerimeter(points: readonly Vec2[]): number {
  const [first, ...rest] = points;
  if (first === undefined || rest.length < 1) return 0;
  let total = 0;
  let prev = first;
  for (const p of rest) {
    total += distance(prev, p);
    prev = p;
  }
  return total + distance(prev, first);
}

/** Two points far along an infinite line, for rendering it as a long segment. */
export function lineToSegment(line: Line, halfLength: number): [Vec2, Vec2] | null {
  const dir = normalize(line.direction);
  if (!dir) return null;
  return [sub(line.point, scale(dir, halfLength)), add(line.point, scale(dir, halfLength))];
}
