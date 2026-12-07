/**
 * The edges of a solid in model space, each marked visible or hidden for a view direction.
 *
 * Every solid here is convex. For a convex solid seen in parallel projection, a point on an edge
 * is hidden exactly when no surface meeting at that point faces the viewer. So:
 * - a polyhedron edge is hidden when both of its faces point away from the viewer;
 * - a point on a circular rim is hidden when its cap and the curved surface next to it both point
 *   away;
 * - silhouette lines (cylinder and cone generators, the outline of a sphere) are always visible.
 * Faces seen exactly edge-on count as facing the viewer, so their edges are drawn solid.
 * `solids.test.ts` checks every edge against an independent inside-the-solid test.
 */
import type { SolidShape } from './data';
import { add3, cross3, dot3, length3, normalize3, scale3, sub3, v3, type Vec3 } from './projection';

export interface Edge3D {
  readonly points: readonly Vec3[];
  readonly hidden: boolean;
}

export interface Polyhedron {
  readonly vertices: readonly Vec3[];
  /** Vertex indices of each face, in order round the face (either direction). */
  readonly faces: readonly (readonly number[])[];
}

/** Segments for a full circle. Bounded, so a render never draws more than a few hundred points. */
export const CIRCLE_SEGMENTS = 96;
const FACING_EPS = 1e-9;
const TAU = 2 * Math.PI;

/** Regular polygon with a horizontal bottom edge: [cos, sin] pairs scaled to the circumradius. */
export function regularPolygon(sides: number, edge: number): [number, number][] {
  const radius = edge / (2 * Math.sin(Math.PI / sides));
  const start = -Math.PI / 2 - Math.PI / sides;
  return Array.from({ length: sides }, (_, k) => {
    const a = start + (TAU * k) / sides;
    return [radius * Math.cos(a), radius * Math.sin(a)];
  });
}

function cuboid(w: number, h: number, d: number): Polyhedron {
  const vertices: Vec3[] = [];
  for (const x of [-w / 2, w / 2])
    for (const y of [-h / 2, h / 2]) for (const z of [-d / 2, d / 2]) vertices.push(v3(x, y, z));
  // Index = 4·xi + 2·yi + zi.
  return {
    vertices,
    faces: [
      [0, 1, 3, 2], // x = -w/2
      [4, 5, 7, 6], // x = +w/2
      [0, 1, 5, 4], // y = -h/2
      [2, 3, 7, 6], // y = +h/2
      [0, 2, 6, 4], // z = -d/2 (front)
      [1, 3, 7, 5], // z = +d/2 (back)
    ],
  };
}

/** Cross-section in the x-y plane facing the viewer, extruded away from the viewer along z. */
function prism(sides: number, edge: number, length: number): Polyhedron {
  const polygon = regularPolygon(sides, edge);
  const vertices = [
    ...polygon.map(([x, y]) => v3(x, y, -length / 2)),
    ...polygon.map(([x, y]) => v3(x, y, length / 2)),
  ];
  const ring = polygon.map((_, k) => k);
  const faces: number[][] = [ring, ring.map((k) => k + sides)];
  for (let k = 0; k < sides; k++) {
    const k1 = (k + 1) % sides;
    faces.push([k, k1, k1 + sides, k + sides]);
  }
  return { vertices, faces };
}

/** Base in the horizontal plane with one edge towards the viewer; apex above its centre. */
function pyramid(sides: number, edge: number, height: number): Polyhedron {
  const polygon = regularPolygon(sides, edge);
  const vertices = [...polygon.map(([x, z]) => v3(x, -height / 2, z)), v3(0, height / 2, 0)];
  const faces: number[][] = [polygon.map((_, k) => k)];
  for (let k = 0; k < sides; k++) faces.push([k, (k + 1) % sides, sides]);
  return { vertices, faces };
}

function octahedron(edge: number): Polyhedron {
  const a = edge / Math.SQRT2;
  const vertices = [
    v3(a, 0, 0),
    v3(-a, 0, 0),
    v3(0, a, 0),
    v3(0, -a, 0),
    v3(0, 0, a),
    v3(0, 0, -a),
  ];
  const faces: number[][] = [];
  for (const x of [0, 1]) for (const y of [2, 3]) for (const z of [4, 5]) faces.push([x, y, z]);
  return { vertices, faces };
}

/** The mesh of a polyhedral solid, or `null` for curved solids. */
export function polyhedronFor(shape: SolidShape): Polyhedron | null {
  switch (shape.kind) {
    case 'cube':
      return cuboid(shape.edge, shape.edge, shape.edge);
    case 'cuboid':
      return cuboid(shape.width, shape.height, shape.depth);
    case 'prism':
      return prism(shape.sides, shape.edge, shape.length);
    case 'pyramid':
      return pyramid(shape.sides, shape.edge, shape.height);
    case 'octahedron':
      return octahedron(shape.edge);
    default:
      return null;
  }
}

function at(vertices: readonly Vec3[], i: number | undefined): Vec3 {
  const p = i === undefined ? undefined : vertices[i];
  if (p === undefined) throw new Error(`vertex ${String(i)} is missing`);
  return p;
}

/** Outward unit normal of a face (Newell's method, then turned away from the centroid). */
export function faceNormal(poly: Polyhedron, face: readonly number[]): Vec3 {
  let n = v3(0, 0, 0);
  let c = v3(0, 0, 0);
  face.forEach((i, k) => {
    const p = at(poly.vertices, i);
    const q = at(poly.vertices, face[(k + 1) % face.length]);
    n = add3(
      n,
      v3((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y)),
    );
    c = add3(c, p);
  });
  const solidCentre = scale3(
    poly.vertices.reduce((s, p) => add3(s, p), v3(0, 0, 0)),
    1 / poly.vertices.length,
  );
  const outward = sub3(scale3(c, 1 / face.length), solidCentre);
  const unit = normalize3(n);
  return dot3(unit, outward) < 0 ? scale3(unit, -1) : unit;
}

function polyhedronEdges(poly: Polyhedron, toViewer: Vec3): Edge3D[] {
  const facing = poly.faces.map((f) => dot3(faceNormal(poly, f), toViewer) > -FACING_EPS);
  const edges = new Map<string, { a: number; b: number; seen: boolean }>();
  poly.faces.forEach((face, fi) => {
    face.forEach((i, k) => {
      const j = face[(k + 1) % face.length];
      if (j === undefined) return;
      const a = Math.min(i, j);
      const b = Math.max(i, j);
      const key = `${a}-${b}`;
      const seen = facing[fi] === true;
      const prev = edges.get(key);
      edges.set(key, { a, b, seen: (prev?.seen ?? false) || seen });
    });
  });
  return [...edges.values()].map(({ a, b, seen }) => ({
    points: [at(poly.vertices, a), at(poly.vertices, b)],
    hidden: !seen,
  }));
}

type Visibility = 'visible' | 'hidden' | null;

/**
 * Samples `curve` over [t0, t1] and splits it into runs of the same visibility. `breaks` are the
 * parameters where visibility changes, so runs end exactly there. `null` leaves a part out.
 */
function curveRuns(
  curve: (t: number) => Vec3,
  t0: number,
  t1: number,
  breaks: readonly number[],
  classify: (t: number) => Visibility,
  closedCurve = true,
  segments = CIRCLE_SEGMENTS,
): Edge3D[] {
  const span = t1 - t0;
  const ts = Array.from({ length: segments + 1 }, (_, i) => t0 + (span * i) / segments);
  for (const b of breaks) {
    const t = t0 + ((((b - t0) % span) + span) % span);
    if (t > t0 && t < t1) ts.push(t);
  }
  ts.sort((a, b) => a - b);
  const runs: { points: Vec3[]; hidden: boolean; start: number; end: number }[] = [];
  let open = false;
  let prevT: number | undefined;
  for (const t of ts) {
    if (prevT !== undefined && t - prevT > 1e-12) {
      const cls = classify((prevT + t) / 2);
      const hidden = cls === 'hidden';
      const last = runs[runs.length - 1];
      if (cls === null) {
        open = false;
      } else if (open && last?.hidden === hidden) {
        last.points.push(curve(t));
        last.end = t;
      } else {
        runs.push({ points: [curve(prevT), curve(t)], hidden, start: prevT, end: t });
        open = true;
      }
    }
    prevT = t;
  }
  // A closed curve: join the run that ends at t1 to the one that starts at t0.
  const first = runs[0];
  const last = runs[runs.length - 1];
  if (
    closedCurve &&
    runs.length > 1 &&
    first !== undefined &&
    last !== undefined &&
    first.start === t0 &&
    last.end === t1 &&
    first.hidden === last.hidden
  ) {
    runs.pop();
    first.points.unshift(...last.points.slice(0, -1));
  }
  return runs.map(({ points, hidden }) => ({ points, hidden }));
}

/** Two unit vectors perpendicular to `v` and to each other. */
function perpendicularBasis(v: Vec3): [Vec3, Vec3] {
  const helper = Math.abs(v.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  const e1 = normalize3(cross3(v, helper));
  return [e1, cross3(v, e1)];
}

const circleXZ =
  (r: number, y: number) =>
  (t: number): Vec3 =>
    v3(r * Math.cos(t), y, r * Math.sin(t));

function curvedEdges(shape: SolidShape, v: Vec3): Edge3D[] {
  // Horizontal part of the view direction: a curved side faces the viewer at angle t when
  // cos(t)·vx + sin(t)·vz > 0, that is within ±90° of phi.
  const horizontal = Math.hypot(v.x, v.z);
  const phi = Math.atan2(v.z, v.x);
  const sideFacing = (t: number): number => Math.cos(t) * v.x + Math.sin(t) * v.z;
  const halfTurn = [phi - Math.PI / 2, phi + Math.PI / 2];
  const upFacing = v.y > -FACING_EPS;
  const downFacing = -v.y > -FACING_EPS;
  const vis = (seen: boolean): Visibility => (seen ? 'visible' : 'hidden');

  switch (shape.kind) {
    case 'cylinder': {
      const { radius: r, height: h } = shape;
      const edges = [
        ...curveRuns(circleXZ(r, h / 2), 0, TAU, halfTurn, (t) =>
          vis(upFacing || sideFacing(t) > 0),
        ),
        ...curveRuns(circleXZ(r, -h / 2), 0, TAU, halfTurn, (t) =>
          vis(downFacing || sideFacing(t) > 0),
        ),
      ];
      if (horizontal > FACING_EPS) {
        for (const t of halfTurn)
          edges.push({ points: [circleXZ(r, -h / 2)(t), circleXZ(r, h / 2)(t)], hidden: false });
      }
      return edges;
    }
    case 'cone': {
      const { radius: r, height: h } = shape;
      // Outward normal of the side at angle t: (h·cos t, r, h·sin t).
      const sideNormalFacing = (t: number): number => h * sideFacing(t) + r * v.y;
      const c = horizontal > FACING_EPS ? (-r * v.y) / (h * horizontal) : Infinity;
      const tangents = Math.abs(c) < 1 ? [phi - Math.acos(c), phi + Math.acos(c)] : [];
      const apex = v3(0, h / 2, 0);
      const base = circleXZ(r, -h / 2);
      return [
        ...curveRuns(base, 0, TAU, tangents, (t) => vis(downFacing || sideNormalFacing(t) > 0)),
        ...tangents.map((t) => ({ points: [base(t), apex], hidden: false })),
      ];
    }
    case 'sphere': {
      const r = shape.radius;
      const [e1, e2] = perpendicularBasis(v);
      const outline = (t: number): Vec3 =>
        add3(scale3(e1, r * Math.cos(t)), scale3(e2, r * Math.sin(t)));
      return [
        ...curveRuns(outline, 0, TAU, [], () => 'visible'),
        ...curveRuns(circleXZ(r, 0), 0, TAU, halfTurn, (t) => vis(sideFacing(t) > 0)),
      ];
    }
    case 'hemisphere': {
      const r = shape.radius;
      const [e1, e2] = perpendicularBasis(v);
      const outline = (t: number): Vec3 =>
        add3(scale3(e1, r * Math.cos(t)), scale3(e2, r * Math.sin(t)));
      // The outline of the dome is the part of the sphere's outline above the base plane.
      const cut = Math.atan2(-e1.y, e2.y);
      return [
        ...curveRuns(outline, 0, TAU, [cut, cut + Math.PI], (t) =>
          outline(t).y > 1e-12 * r ? 'visible' : null,
        ),
        ...curveRuns(circleXZ(r, 0), 0, TAU, halfTurn, (t) => vis(downFacing || sideFacing(t) > 0)),
      ];
    }
    default:
      return [];
  }
}

/** Edges of the solid, each visible or hidden when seen from `toViewer`. */
export function solidEdges(shape: SolidShape, toViewer: Vec3): Edge3D[] {
  const v = normalize3(toViewer);
  if (length3(v) === 0 || !Number.isFinite(length3(v))) return [];
  const poly = polyhedronFor(shape);
  return poly ? polyhedronEdges(poly, v) : curvedEdges(shape, v);
}
