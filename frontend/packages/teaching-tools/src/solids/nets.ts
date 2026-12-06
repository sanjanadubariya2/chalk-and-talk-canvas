/**
 * Nets of solids, flat in drawing space (x right, y down), in the solid's own units.
 *
 * Polyhedral nets are built face by face. Each face is attached to an earlier one along a shared
 * edge with exactly the same endpoints, so fold lines are found by matching edges: an edge two
 * faces share is a fold, and every other edge is a cut. A valid net of F faces has F − 1 folds,
 * and `solids.test.ts` checks this, the total area and that no faces overlap.
 *
 * The cylinder and cone nets are a rectangle or sector with circles that touch it at a point, so
 * they have no fold lines.
 */
import type { Vec2 } from '@cat/contracts';
import { add, len, mid, scale, sub } from '@cat/canvas-engine';
import type { SolidShape } from './data';
import { CIRCLE_SEGMENTS, regularPolygon } from './edges';

export type LineRole = 'visible' | 'hidden' | 'fold';

export interface DrawnLine {
  readonly points: readonly Vec2[];
  readonly role: LineRole;
}

export interface FlatDrawing {
  /** Plain polylines; a closed outline repeats its first point at the end. */
  readonly lines: readonly DrawnLine[];
  /** Filled regions: net faces, or the outline of a solid. They do not overlap. */
  readonly faces: readonly (readonly Vec2[])[];
}

const TAU = 2 * Math.PI;
const p = (x: number, y: number): Vec2 => ({ x, y });

function rect(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)];
}

/** Unit normal of a→b that points away from `away`. */
function outwardNormal(a: Vec2, b: Vec2, away: Vec2): Vec2 {
  const d = sub(b, a);
  const n = scale({ x: -d.y, y: d.x }, 1 / len(d));
  const m = mid(a, b);
  return n.x * (m.x - away.x) + n.y * (m.y - away.y) >= 0 ? n : scale(n, -1);
}

/** Regular `sides`-gon on edge a–b, on the side away from `away`. Keeps `a` and `b` exactly. */
function polygonOnEdge(a: Vec2, b: Vec2, sides: number, away: Vec2): Vec2[] {
  const edge = len(sub(b, a));
  const apothem = edge / (2 * Math.tan(Math.PI / sides));
  const centre = add(mid(a, b), scale(outwardNormal(a, b, away), apothem));
  const radius = len(sub(a, centre));
  const a0 = Math.atan2(a.y - centre.y, a.x - centre.x);
  const a1 = Math.atan2(b.y - centre.y, b.x - centre.x);
  let step = a1 - a0;
  while (step > Math.PI) step -= TAU;
  while (step <= -Math.PI) step += TAU;
  const rest = Array.from({ length: sides - 2 }, (_, k) => {
    const t = a0 + step * (k + 2);
    return p(centre.x + radius * Math.cos(t), centre.y + radius * Math.sin(t));
  });
  return [a, b, ...rest];
}

/** Triangle on edge a–b with its apex `height` away from the edge, on the side away from `away`. */
function triangleOnEdge(a: Vec2, b: Vec2, height: number, away: Vec2): Vec2[] {
  return [a, b, add(mid(a, b), scale(outwardNormal(a, b, away), height))];
}

const pointKey = (q: Vec2): string => `${q.x.toFixed(9)},${q.y.toFixed(9)}`;

/** Folds are the edges two faces share; every other face edge is a cut. */
export function polygonNet(faces: readonly (readonly Vec2[])[]): FlatDrawing {
  const edges = new Map<string, { a: Vec2; b: Vec2; count: number }>();
  for (const face of faces) {
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length];
      if (b === undefined) return;
      const ka = pointKey(a);
      const kb = pointKey(b);
      const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const prev = edges.get(key);
      edges.set(key, { a, b, count: (prev?.count ?? 0) + 1 });
    });
  }
  const lines: DrawnLine[] = [...edges.values()].map(({ a, b, count }) => ({
    points: [a, b],
    role: count > 1 ? 'fold' : 'visible',
  }));
  return { lines, faces };
}

function circle(centre: Vec2, r: number): Vec2[] {
  return Array.from({ length: CIRCLE_SEGMENTS }, (_, k) => {
    const t = (TAU * k) / CIRCLE_SEGMENTS;
    return p(centre.x + r * Math.cos(t), centre.y + r * Math.sin(t));
  });
}

const closed = (points: readonly Vec2[]): Vec2[] => {
  const first = points[0];
  return first === undefined ? [] : [...points, first];
};

function outlinesOnly(faces: Vec2[][]): FlatDrawing {
  return { faces, lines: faces.map((f) => ({ points: closed(f), role: 'visible' as const })) };
}

function cuboidNet(w: number, h: number, d: number): FlatDrawing {
  return polygonNet([
    rect(0, d, d, d + h), // left
    rect(d, d, d + w, d + h), // front
    rect(d + w, d, 2 * d + w, d + h), // right
    rect(2 * d + w, d, 2 * d + 2 * w, d + h), // back
    rect(d, 0, d + w, d), // top
    rect(d, d + h, d + w, 2 * d + h), // bottom
  ]);
}

function prismNet(sides: number, edge: number, length: number): FlatDrawing {
  const faces: Vec2[][] = [];
  for (let i = 0; i < sides; i++) faces.push(rect(i * edge, 0, (i + 1) * edge, length));
  const i = Math.floor((sides - 1) / 2);
  const x0 = i * edge;
  const x1 = (i + 1) * edge;
  const centre = p((x0 + x1) / 2, length / 2);
  faces.push(polygonOnEdge(p(x0, 0), p(x1, 0), sides, centre));
  faces.push(polygonOnEdge(p(x0, length), p(x1, length), sides, centre));
  return polygonNet(faces);
}

function pyramidNet(sides: number, edge: number, height: number): FlatDrawing {
  const base = regularPolygon(sides, edge).map(([x, y]) => p(x, -y));
  const apothem = edge / (2 * Math.tan(Math.PI / sides));
  const slant = Math.hypot(height, apothem);
  const faces: Vec2[][] = [base];
  base.forEach((a, k) => {
    const b = base[(k + 1) % sides];
    if (b !== undefined) faces.push(triangleOnEdge(a, b, slant, p(0, 0)));
  });
  return polygonNet(faces);
}

function octahedronNet(edge: number): FlatDrawing {
  const centre = p(0, 0);
  // Four faces round one vertex, opening upwards, then one face on each of their outer edges.
  const rays = Array.from({ length: 5 }, (_, k) => {
    const t = (-7 * Math.PI) / 6 + (k * Math.PI) / 3;
    return p(edge * Math.cos(t), edge * Math.sin(t));
  });
  const faces: Vec2[][] = [];
  const height = (edge * Math.sqrt(3)) / 2;
  for (let k = 0; k < 4; k++) {
    const a = rays[k];
    const b = rays[k + 1];
    if (a === undefined || b === undefined) continue;
    faces.push([centre, a, b]);
    faces.push(triangleOnEdge(a, b, height, centre));
  }
  return polygonNet(faces);
}

function cylinderNet(r: number, h: number): FlatDrawing {
  const w = TAU * r;
  return outlinesOnly([rect(0, 0, w, h), circle(p(w / 2, -r), r), circle(p(w / 2, h + r), r)]);
}

function coneNet(r: number, h: number): FlatDrawing {
  const slant = Math.hypot(r, h);
  const sweep = (TAU * r) / slant;
  const steps = Math.max(8, Math.ceil((CIRCLE_SEGMENTS * sweep) / TAU));
  const start = Math.PI / 2 - sweep / 2;
  const arc = Array.from({ length: steps + 1 }, (_, k) => {
    const t = start + (sweep * k) / steps;
    return p(slant * Math.cos(t), slant * Math.sin(t));
  });
  return outlinesOnly([[p(0, 0), ...arc], circle(p(0, slant + r), r)]);
}

/** The net of a solid, or `null` for a sphere or hemisphere. */
export function solidNet(shape: SolidShape): FlatDrawing | null {
  switch (shape.kind) {
    case 'cube':
      return cuboidNet(shape.edge, shape.edge, shape.edge);
    case 'cuboid':
      return cuboidNet(shape.width, shape.height, shape.depth);
    case 'prism':
      return prismNet(shape.sides, shape.edge, shape.length);
    case 'pyramid':
      return pyramidNet(shape.sides, shape.edge, shape.height);
    case 'octahedron':
      return octahedronNet(shape.edge);
    case 'cylinder':
      return cylinderNet(shape.radius, shape.height);
    case 'cone':
      return coneNet(shape.radius, shape.height);
    case 'sphere':
    case 'hemisphere':
      return null;
  }
}
