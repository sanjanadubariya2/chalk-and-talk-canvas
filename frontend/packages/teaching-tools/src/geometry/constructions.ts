import {
  intersectLines,
  type Line,
  midpoint,
  polygonArea,
  radToDeg,
} from '../transitional/engine-geometry';
import { angleAtVertex } from './angles';
import {
  add,
  cross,
  distance,
  dot,
  length,
  normalize,
  perp,
  scale,
  sub,
  type Vec2,
} from '../transitional/vec2';
import {
  CONTACT_TOLERANCE,
  DEGENERATE_AREA,
  TANGENT_RELATIVE_TOLERANCE,
  ZERO_LENGTH,
} from '../shared/tolerances';

/**
 * Teaching constructions (Agent 4, ADR-012): classic straight-edge-and-compass
 * constructions and triangle measurements. All functions are pure and return null
 * (or an empty list) for degenerate input instead of NaN.
 *
 * Generic primitives they build on (line intersection, polygon area, vector maths)
 * belong to Agent 2 and come from `../transitional/` until A2-T3 publishes them.
 */

export interface Circle {
  readonly center: Vec2;
  readonly radius: number;
}

/** Perpendicular bisector of a–b. Null if a = b. */
export function perpendicularBisector(a: Vec2, b: Vec2): Line | null {
  const ab = sub(b, a);
  if (ab.x === 0 && ab.y === 0) return null;
  return { point: midpoint(a, b), direction: perp(ab) };
}

/** Line through `p` perpendicular to a–b. */
export function perpendicularThrough(p: Vec2, a: Vec2, b: Vec2): Line | null {
  const ab = sub(b, a);
  if (ab.x === 0 && ab.y === 0) return null;
  return { point: p, direction: perp(ab) };
}

/** Line through `p` parallel to a–b. */
export function parallelThrough(p: Vec2, a: Vec2, b: Vec2): Line | null {
  const ab = sub(b, a);
  if (ab.x === 0 && ab.y === 0) return null;
  return { point: p, direction: ab };
}

/** Bisector of angle a–vertex–b (the interior one). Null if degenerate or the rays are opposite. */
export function angleBisector(a: Vec2, vertex: Vec2, b: Vec2): Line | null {
  const u = normalize(sub(a, vertex));
  const v = normalize(sub(b, vertex));
  if (!u || !v) return null;
  const dir = add(u, v);
  if (length(dir) < ZERO_LENGTH) {
    // Straight angle: the bisector is perpendicular to the line.
    return { point: vertex, direction: perp(u) };
  }
  return { point: vertex, direction: dir };
}

/** Intersections of two circles: 0, 1 (tangent) or 2 points. Coincident circles return []. */
export function intersectCircles(c1: Circle, c2: Circle): Vec2[] {
  const d = distance(c1.center, c2.center);
  if (d === 0) return [];
  if (
    d > c1.radius + c2.radius + CONTACT_TOLERANCE ||
    d < Math.abs(c1.radius - c2.radius) - CONTACT_TOLERANCE
  )
    return [];
  const a = (c1.radius ** 2 - c2.radius ** 2 + d ** 2) / (2 * d);
  const h2 = c1.radius ** 2 - a ** 2;
  const dir = scale(sub(c2.center, c1.center), 1 / d);
  const base = add(c1.center, scale(dir, a));
  if (h2 <= TANGENT_RELATIVE_TOLERANCE * Math.max(1, c1.radius ** 2)) return [base];
  const h = Math.sqrt(h2);
  const off = scale(perp(dir), h);
  return [add(base, off), sub(base, off)];
}

/** Intersections of an infinite line with a circle: 0, 1 or 2 points, ordered along the line direction. */
export function intersectLineCircle(line: Line, circle: Circle): Vec2[] {
  const dir = normalize(line.direction);
  if (!dir) return [];
  const foot = add(line.point, scale(dir, dot(sub(circle.center, line.point), dir)));
  const d = distance(foot, circle.center);
  if (d > circle.radius + CONTACT_TOLERANCE) return [];
  const h2 = circle.radius ** 2 - d ** 2;
  if (h2 <= TANGENT_RELATIVE_TOLERANCE * Math.max(1, circle.radius ** 2)) return [foot];
  const h = Math.sqrt(h2);
  return [sub(foot, scale(dir, h)), add(foot, scale(dir, h))];
}

/**
 * Construct triangle ABC from base A–B and side lengths |AC| and |BC| (SSS), as
 * with a compass. C is placed on the counter-clockwise (on-screen "left") side of
 * A→B unless `side` is 'clockwise'. Null if the triangle inequality fails.
 */
export function triangleFromSides(
  a: Vec2,
  b: Vec2,
  lengthAC: number,
  lengthBC: number,
  side: 'counterclockwise' | 'clockwise' = 'counterclockwise',
): Vec2 | null {
  const c = distance(a, b);
  if (c === 0 || lengthAC <= 0 || lengthBC <= 0) return null;
  if (lengthAC + lengthBC <= c || lengthAC + c <= lengthBC || lengthBC + c <= lengthAC) return null;
  const points = intersectCircles({ center: a, radius: lengthAC }, { center: b, radius: lengthBC });
  const ab = sub(b, a);
  // Counter-clockwise on screen (y-down) means negative cross product.
  const wantNegative = side === 'counterclockwise';
  return points.find((p) => cross(ab, sub(p, a)) < 0 === wantNegative) ?? null;
}

/** Vertices of a regular polygon. `rotation` is the world angle of the first vertex. */
export function regularPolygon(
  center: Vec2,
  radius: number,
  sides: number,
  rotation = -Math.PI / 2,
): Vec2[] {
  if (!Number.isInteger(sides) || sides < 3 || radius <= 0) return [];
  const pts: Vec2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotation + (2 * Math.PI * i) / sides;
    pts.push({ x: center.x + radius * Math.cos(a), y: center.y + radius * Math.sin(a) });
  }
  return pts;
}

/** Circle through three points. Null if they are collinear. */
export function circumcircle(a: Vec2, b: Vec2, c: Vec2): Circle | null {
  const l1 = perpendicularBisector(a, b);
  const l2 = perpendicularBisector(b, c);
  if (!l1 || !l2) return null;
  const center = intersectLines(l1, l2);
  return center ? { center, radius: distance(center, a) } : null;
}

/** Inscribed circle of triangle abc. Null if degenerate. */
export function incircle(a: Vec2, b: Vec2, c: Vec2): Circle | null {
  const la = distance(b, c);
  const lb = distance(a, c);
  const lc = distance(a, b);
  const p = la + lb + lc;
  const area = polygonArea([a, b, c]);
  if (p === 0 || area < DEGENERATE_AREA) return null;
  return {
    center: { x: (la * a.x + lb * b.x + lc * c.x) / p, y: (la * a.y + lb * b.y + lc * c.y) / p },
    radius: (2 * area) / p,
  };
}

/** Interior angles of triangle abc in degrees, at a, b and c respectively. */
export function triangleAngles(a: Vec2, b: Vec2, c: Vec2): [number, number, number] | null {
  const A = angleAtVertex(b, a, c);
  const B = angleAtVertex(a, b, c);
  const C = angleAtVertex(a, c, b);
  if (A === null || B === null || C === null || polygonArea([a, b, c]) < DEGENERATE_AREA)
    return null;
  return [radToDeg(A), radToDeg(B), radToDeg(C)];
}
