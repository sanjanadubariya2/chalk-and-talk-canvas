import { add, dot, fromAngle, perp, scale, sub, type Vec2 } from '../transitional/vec2';

/**
 * Set square (A4-T2): a right-angled triangle with a 45°-45° or 30°-60° shape.
 *
 * `origin` is the right-angle corner. `angle` is the world direction of the first leg (radians,
 * clockwise on screen). The second leg runs a quarter turn clockwise from the first. `size` is the
 * first leg's length in world units; the second is `size` (45°) or `size · tan 30°` (30°-60°).
 */
export type SetSquareKind = '45' | '30-60';

export interface SetSquarePose {
  readonly origin: Vec2;
  readonly angle: number;
  readonly size: number;
  readonly kind: SetSquareKind;
}

/** Length of the second leg. */
export const setSquareSecondLeg = (p: Pick<SetSquarePose, 'size' | 'kind'>): number =>
  p.kind === '45' ? p.size : p.size * Math.tan(Math.PI / 6);

/** Corners: the right angle, the end of the first leg, the end of the second leg. */
export function setSquareCorners(p: SetSquarePose): [Vec2, Vec2, Vec2] {
  const u = fromAngle(p.angle);
  const v = perp(u);
  return [
    p.origin,
    add(p.origin, scale(u, p.size)),
    add(p.origin, scale(v, setSquareSecondLeg(p))),
  ];
}

/** A straight measuring edge, from `a` to `b`. */
export interface Edge {
  readonly a: Vec2;
  readonly b: Vec2;
}

/** The three edges: first leg, hypotenuse, second leg. */
export function setSquareEdges(p: SetSquarePose): [Edge, Edge, Edge] {
  const [o, a, b] = setSquareCorners(p);
  return [
    { a: o, b: a },
    { a, b },
    { a: b, b: o },
  ];
}

export interface EdgeProjection {
  /** Closest point on the segment. */
  readonly point: Vec2;
  /** Distance from the point to the segment's line. */
  readonly offset: number;
  /** True when the projection falls between the ends. */
  readonly within: boolean;
}

export function projectOntoEdge(edge: Edge, p: Vec2): EdgeProjection {
  const d = sub(edge.b, edge.a);
  const length = Math.hypot(d.x, d.y);
  if (length === 0) {
    return { point: edge.a, offset: Math.hypot(p.x - edge.a.x, p.y - edge.a.y), within: false };
  }
  const u = scale(d, 1 / length);
  const rel = sub(p, edge.a);
  const t = dot(rel, u);
  const clamped = Math.min(Math.max(t, 0), length);
  return {
    point: add(edge.a, scale(u, clamped)),
    offset: Math.abs(dot(rel, perp(u))),
    within: t >= 0 && t <= length,
  };
}

/**
 * The edge `p` is nearest to, if it lies alongside one within `tolerance` world units.
 * Returns the edge's index and the snapped point.
 */
export function nearestEdge(
  edges: readonly Edge[],
  p: Vec2,
  tolerance: number,
): { readonly index: number; readonly point: Vec2 } | null {
  let best: { index: number; point: Vec2; offset: number } | null = null;
  edges.forEach((edge, index) => {
    const proj = projectOntoEdge(edge, p);
    if (!proj.within || proj.offset > tolerance) return;
    if (!best || proj.offset < best.offset)
      best = { index, point: proj.point, offset: proj.offset };
  });
  const found = best as { index: number; point: Vec2; offset: number } | null;
  return found ? { index: found.index, point: found.point } : null;
}
