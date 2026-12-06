import { describe, expect, it } from 'vitest';
import {
  SOLID_KINDS,
  SOLID_PROJECTIONS,
  SolidDataSchema,
  defaultSolidData,
  describeSolid,
  type SolidData,
  type SolidShape,
} from './data';
import { convexHull, drawSolid, drawingContains, fitDrawing } from './drawing';
import { faceNormal, polyhedronFor, solidEdges, type Edge3D, type Polyhedron } from './edges';
import { solidNet, type FlatDrawing } from './nets';
import { add3, dot3, projectionFor, scale3, sub3, v3, type Vec3 } from './projection';

/** Every solid in every size we test: each kind, and every polygon count for prisms and pyramids. */
const SHAPES: SolidShape[] = [
  { kind: 'cube', edge: 4 },
  { kind: 'cuboid', width: 6, height: 4, depth: 3 },
  { kind: 'cuboid', width: 2, height: 7, depth: 5 },
  ...[3, 4, 5, 6, 7, 8, 10].map((sides): SolidShape => ({
    kind: 'prism',
    sides,
    edge: 3,
    length: 6,
  })),
  ...[3, 4, 5, 6, 7, 8, 10].map((sides): SolidShape => ({
    kind: 'pyramid',
    sides,
    edge: 4,
    height: 5,
  })),
  { kind: 'pyramid', sides: 4, edge: 8, height: 1 },
  { kind: 'octahedron', edge: 4 },
  { kind: 'cylinder', radius: 2, height: 5 },
  { kind: 'cylinder', radius: 5, height: 1 },
  { kind: 'cone', radius: 2, height: 5 },
  { kind: 'cone', radius: 6, height: 1 },
  { kind: 'sphere', radius: 3 },
  { kind: 'hemisphere', radius: 3 },
];

const label = (s: SolidShape): string => JSON.stringify(s);

// ------------------------------------------------------------------------------------------------
// Independent inside tests. A point on an edge is hidden exactly when a tiny step from it towards
// the viewer goes into the solid; a visible point's step stays outside.
// ------------------------------------------------------------------------------------------------

/**
 * Signed, distance-like: negative inside the solid, positive outside. Points within `TIE` of the
 * surface are ties (for example on a face seen exactly edge-on) and are not asserted.
 */
function insidePolyhedron(poly: Polyhedron, q: Vec3): number {
  const centre = scale3(
    poly.vertices.reduce((s, p) => add3(s, p), v3(0, 0, 0)),
    1 / poly.vertices.length,
  );
  return Math.max(
    ...poly.faces.map((face) => {
      const p0 = poly.vertices[face[0] ?? -1];
      const p1 = poly.vertices[face[1] ?? -1];
      const p2 = poly.vertices[face[2] ?? -1];
      if (!p0 || !p1 || !p2) throw new Error('bad face');
      // Plane through three vertices, oriented so the centre is on the negative side.
      const a = sub3(p1, p0);
      const b = sub3(p2, p0);
      let n = v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
      if (dot3(n, sub3(centre, p0)) > 0) n = scale3(n, -1);
      return dot3(n, sub3(q, p0)) / Math.hypot(n.x, n.y, n.z);
    }),
  );
}

function signedInside(shape: SolidShape, q: Vec3): number {
  const poly = polyhedronFor(shape);
  if (poly) return insidePolyhedron(poly, q);
  const radial = Math.hypot(q.x, q.z);
  const centre = Math.hypot(q.x, q.y, q.z);
  switch (shape.kind) {
    case 'cylinder':
      return Math.max(radial - shape.radius, Math.abs(q.y) - shape.height / 2);
    case 'cone': {
      const h = shape.height;
      return Math.max(-h / 2 - q.y, radial - (shape.radius * (h / 2 - q.y)) / h);
    }
    case 'sphere':
      return centre - shape.radius;
    case 'hemisphere':
      return Math.max(centre - shape.radius, -q.y);
    default:
      throw new Error(`no inside test for ${shape.kind}`);
  }
}

// Far below the step (1e-5) but far above rounding error, so tangent points on a silhouette still count.
const TIE = 1e-13;
const inside = (shape: SolidShape, q: Vec3): boolean => signedInside(shape, q) < 0;

/**
 * Points on an edge away from its ends: the midpoint of a straight edge, or the sampled points
 * inside a curved run (a chord's midpoint would lie inside a curved solid).
 */
function samples(edge: Edge3D): Vec3[] {
  const [a, b] = edge.points;
  if (edge.points.length === 2 && a && b) return [scale3(add3(a, b), 0.5)];
  return edge.points.slice(1, -1);
}

describe('projection presets', () => {
  it.each(SOLID_PROJECTIONS)(
    '%s: moving towards the viewer does not move the drawing',
    (preset) => {
      const pr = projectionFor(preset);
      expect(Math.hypot(pr.toViewer.x, pr.toViewer.y, pr.toViewer.z)).toBeCloseTo(1, 12);
      for (const q of [v3(1, 2, 3), v3(-4, 0.5, 7), v3(0, 0, 0)]) {
        const a = pr.project(q);
        const b = pr.project(add3(q, scale3(pr.toViewer, 5)));
        expect(b.x).toBeCloseTo(a.x, 9);
        expect(b.y).toBeCloseTo(a.y, 9);
      }
    },
  );

  it.each(SOLID_PROJECTIONS)('%s: the viewer is in front, above and to the right', (preset) => {
    const v = projectionFor(preset).toViewer;
    expect(v.x).toBeGreaterThan(0);
    expect(v.y).toBeGreaterThan(0);
    expect(v.z).toBeLessThan(0);
  });

  it('up is drawn up (y-down canvas) and right is drawn right', () => {
    for (const preset of SOLID_PROJECTIONS) {
      const pr = projectionFor(preset);
      expect(pr.project(v3(0, 1, 0)).y).toBeLessThan(0);
      expect(pr.project(v3(1, 0, 0)).x).toBeGreaterThan(0);
    }
  });

  it('isometric draws the three axes at 120° with equal foreshortening', () => {
    const pr = projectionFor('isometric');
    const axes = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)].map((a) => pr.project(a));
    const lengths = axes.map((a) => Math.hypot(a.x, a.y));
    for (const l of lengths) expect(l).toBeCloseTo(Math.sqrt(2 / 3), 12);
    const angle = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      (Math.acos((a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y))) * 180) /
      Math.PI;
    // The three edges at the near corner: x, y and -z (towards the viewer).
    const [x, y, z] = axes;
    if (!x || !y || !z) throw new Error('axes');
    const nz = { x: -z.x, y: -z.y };
    expect(angle(x, y)).toBeCloseTo(120, 9);
    expect(angle(y, nz)).toBeCloseTo(120, 9);
    expect(angle(x, nz)).toBeCloseTo(120, 9);
  });

  it('oblique draws the front face true to size and depth at half length, 45°', () => {
    const pr = projectionFor('oblique');
    expect(pr.project(v3(3, 2, 0))).toEqual({ x: 3, y: -2 });
    const d = pr.project(v3(0, 0, 2));
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 12);
    expect(d.x).toBeCloseTo(-d.y, 12);
  });
});

describe('hidden edges: checked against an inside-the-solid test for every solid and preset', () => {
  for (const shape of SHAPES) {
    it.each(SOLID_PROJECTIONS)(`${label(shape)} %s`, (preset) => {
      const v = projectionFor(preset).toViewer;
      const edges = solidEdges(shape, v);
      expect(edges.length).toBeGreaterThan(0);
      const size = 10;
      const step = scale3(v, 1e-6 * size);
      let checked = 0;
      let total = 0;
      for (const edge of edges) {
        for (const q of samples(edge)) {
          total++;
          const s = signedInside(shape, add3(q, step));
          if (Math.abs(s) <= TIE) continue;
          expect(s < 0, `${edge.hidden ? 'hidden' : 'visible'} at ${JSON.stringify(q)}`).toBe(
            edge.hidden,
          );
          checked++;
        }
      }
      // Ties are rare: faces seen exactly edge-on, or points right next to a silhouette.
      expect(checked).toBeGreaterThan(total * 0.8);
    });
  }
});

describe('hidden edges: known counts', () => {
  const hiddenCount = (shape: SolidShape, preset: (typeof SOLID_PROJECTIONS)[number]) =>
    solidEdges(shape, projectionFor(preset).toViewer).filter((e) => e.hidden).length;

  it.each(SOLID_PROJECTIONS)(
    'cube and cuboid (%s): 3 of 12 edges hidden, at the far corner',
    (preset) => {
      for (const shape of [SHAPES[0], SHAPES[1]] as SolidShape[]) {
        const v = projectionFor(preset).toViewer;
        const edges = solidEdges(shape, v);
        expect(edges).toHaveLength(12);
        const hidden = edges.filter((e) => e.hidden);
        expect(hidden).toHaveLength(3);
        // All three meet at the vertex farthest from the viewer: left, bottom, back.
        for (const e of hidden) {
          const far = e.points.find((q) => q.x < 0 && q.y < 0 && q.z > 0);
          expect(far, JSON.stringify(e.points)).toBeDefined();
        }
      }
    },
  );

  it.each(SOLID_PROJECTIONS)('triangular prism (%s): 9 edges', (preset) => {
    const shape: SolidShape = { kind: 'prism', sides: 3, edge: 4, length: 6 };
    expect(solidEdges(shape, projectionFor(preset).toViewer)).toHaveLength(9);
    expect(hiddenCount(shape, preset)).toBeGreaterThanOrEqual(1);
  });

  it.each(SOLID_PROJECTIONS)(
    'square pyramid (%s): the back and left base edges and the edge between them are hidden',
    (preset) => {
      const shape: SolidShape = { kind: 'pyramid', sides: 4, edge: 4, height: 5 };
      const hidden = solidEdges(shape, projectionFor(preset).toViewer).filter((e) => e.hidden);
      expect(hidden).toHaveLength(3);
      // All meet at the back-left base corner.
      for (const e of hidden)
        expect(e.points.some((q) => q.x < 0 && q.y < 0 && q.z > 0)).toBe(true);
      expect(hidden.filter((e) => e.points.every((q) => q.y < 0))).toHaveLength(2);
    },
  );

  it('octahedron: 12 edges, some hidden in every preset', () => {
    for (const preset of SOLID_PROJECTIONS) {
      const shape: SolidShape = { kind: 'octahedron', edge: 4 };
      expect(solidEdges(shape, projectionFor(preset).toViewer)).toHaveLength(12);
      expect(hiddenCount(shape, preset)).toBeGreaterThan(0);
    }
  });

  it('cylinder: the top rim is all visible; the back half of the bottom rim is hidden', () => {
    for (const preset of SOLID_PROJECTIONS) {
      const shape: SolidShape = { kind: 'cylinder', radius: 2, height: 5 };
      const edges = solidEdges(shape, projectionFor(preset).toViewer);
      const topHidden = edges.filter((e) => e.hidden && e.points.some((q) => q.y > 0));
      expect(topHidden).toHaveLength(0);
      const bottomHidden = edges.filter((e) => e.hidden);
      expect(bottomHidden).toHaveLength(1);
      // Exactly half the circle: from one silhouette line to the other.
      const hiddenRun = bottomHidden[0]?.points ?? [];
      const first = hiddenRun[0];
      const last = hiddenRun[hiddenRun.length - 1];
      if (!first || !last) throw new Error('empty run');
      expect(Math.hypot(first.x + last.x, first.z + last.z)).toBeLessThan(1e-9);
      // Two silhouette lines.
      expect(edges.filter((e) => e.points.length === 2 && !e.hidden)).toHaveLength(2);
    }
  });

  it('cone: two silhouette lines when the apex is outside the base outline, none when inside', () => {
    const tall: SolidShape = { kind: 'cone', radius: 2, height: 5 };
    const flat: SolidShape = { kind: 'cone', radius: 6, height: 1 };
    for (const preset of SOLID_PROJECTIONS) {
      const v = projectionFor(preset).toViewer;
      expect(solidEdges(tall, v).filter((e) => e.points.length === 2)).toHaveLength(2);
      const flatLines = solidEdges(flat, v).filter((e) => e.points.length === 2);
      // A flat cone seen from above: the apex projects inside the base, so its side is all seen.
      expect(flatLines).toHaveLength(0);
      expect(solidEdges(flat, v).every((e) => !e.hidden)).toBe(true);
    }
  });

  it('sphere: an all-visible outline and an equator whose back half is hidden', () => {
    for (const preset of SOLID_PROJECTIONS) {
      const edges = solidEdges({ kind: 'sphere', radius: 3 }, projectionFor(preset).toViewer);
      expect(edges.filter((e) => e.hidden)).toHaveLength(1);
      expect(edges.filter((e) => !e.hidden)).toHaveLength(2);
    }
  });

  it('runs on a closed curve are joined across the start of the circle', () => {
    for (const preset of SOLID_PROJECTIONS) {
      const edges = solidEdges(
        { kind: 'cylinder', radius: 2, height: 5 },
        projectionFor(preset).toViewer,
      );
      // Top rim (1) + bottom rim visible (1) and hidden (1) + 2 silhouette lines.
      expect(edges).toHaveLength(5);
    }
  });
});

describe('face normals', () => {
  it('point outwards for every polyhedron', () => {
    for (const shape of SHAPES) {
      const poly = polyhedronFor(shape);
      if (!poly) continue;
      for (const face of poly.faces) {
        const n = faceNormal(poly, face);
        const p = poly.vertices[face[0] ?? -1];
        if (!p) throw new Error('face');
        expect(inside(shape, add3(p, scale3(n, 1e-6))), label(shape)).toBe(false);
      }
    }
  });
});

// ------------------------------------------------------------------------------------------------
// Nets
// ------------------------------------------------------------------------------------------------

function polygonArea(points: readonly { x: number; y: number }[]): number {
  let s = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    if (q) s += p.x * q.y - q.x * p.y;
  });
  return Math.abs(s) / 2;
}

function surfaceArea(shape: SolidShape): number {
  const ngon = (n: number, s: number) => (n * s * s) / (4 * Math.tan(Math.PI / n));
  switch (shape.kind) {
    case 'cube':
      return 6 * shape.edge ** 2;
    case 'cuboid':
      return (
        2 * (shape.width * shape.height + shape.width * shape.depth + shape.height * shape.depth)
      );
    case 'prism':
      return 2 * ngon(shape.sides, shape.edge) + shape.sides * shape.edge * shape.length;
    case 'pyramid': {
      const apothem = shape.edge / (2 * Math.tan(Math.PI / shape.sides));
      const slant = Math.hypot(shape.height, apothem);
      return ngon(shape.sides, shape.edge) + (shape.sides * shape.edge * slant) / 2;
    }
    case 'octahedron':
      return 2 * Math.sqrt(3) * shape.edge ** 2;
    case 'cylinder':
      return 2 * Math.PI * shape.radius * (shape.radius + shape.height);
    case 'cone':
      return Math.PI * shape.radius * (shape.radius + Math.hypot(shape.radius, shape.height));
    default:
      return NaN;
  }
}

const centroid = (f: readonly { x: number; y: number }[]) => ({
  x: f.reduce((s, p) => s + p.x, 0) / f.length,
  y: f.reduce((s, p) => s + p.y, 0) / f.length,
});

describe('nets', () => {
  const netShapes = SHAPES.filter((s) => s.kind !== 'sphere' && s.kind !== 'hemisphere');

  it.each(netShapes.map((s) => [label(s), s] as const))(
    '%s: area equals the surface area',
    (_, shape) => {
      const net = solidNet(shape);
      if (!net) throw new Error('no net');
      const area = net.faces.reduce((s, f) => s + polygonArea(f), 0);
      const curved = shape.kind === 'cylinder' || shape.kind === 'cone';
      // Curved nets are sampled polygons (96 segments per circle): within 0.2 %.
      expect(Math.abs(area - surfaceArea(shape)) / surfaceArea(shape)).toBeLessThan(
        curved ? 2e-3 : 1e-9,
      );
    },
  );

  it.each(netShapes.filter((s) => polyhedronFor(s)).map((s) => [label(s), s] as const))(
    '%s: one face per solid face, F − 1 dashed folds, no overlaps',
    (_, shape) => {
      const net = solidNet(shape) as FlatDrawing;
      const poly = polyhedronFor(shape) as Polyhedron;
      expect(net.faces).toHaveLength(poly.faces.length);
      const folds = net.lines.filter((l) => l.role === 'fold');
      expect(folds).toHaveLength(poly.faces.length - 1);
      // Cut edges + 2 × folds = every face edge.
      const faceEdges = net.faces.reduce((s, f) => s + f.length, 0);
      const cuts = net.lines.filter((l) => l.role === 'visible').length;
      expect(cuts + 2 * folds.length).toBe(faceEdges);
      // No overlap: no face's centroid lies inside another face.
      net.faces.forEach((f, i) => {
        const c = centroid(f);
        net.faces.forEach((g, j) => {
          if (i !== j)
            expect(drawingContains({ lines: [], faces: [g] }, c, 0), `${i} in ${j}`).toBe(false);
        });
      });
    },
  );

  it('faces of the net match the solid faces in size (square pyramid)', () => {
    const net = solidNet({ kind: 'pyramid', sides: 4, edge: 4, height: 5 }) as FlatDrawing;
    const areas = net.faces.map(polygonArea).sort((a, b) => a - b);
    const slant = Math.hypot(5, 2);
    for (const a of areas.slice(0, 4)) expect(a).toBeCloseTo((4 * slant) / 2, 9);
    expect(areas[4]).toBeCloseTo(16, 9);
  });

  it('spheres and hemispheres have no net', () => {
    expect(solidNet({ kind: 'sphere', radius: 1 })).toBeNull();
    expect(solidNet({ kind: 'hemisphere', radius: 1 })).toBeNull();
  });

  it('cylinder and cone nets have no fold lines', () => {
    for (const shape of [
      SHAPES.find((s) => s.kind === 'cylinder'),
      SHAPES.find((s) => s.kind === 'cone'),
    ]) {
      const net = shape && solidNet(shape);
      expect(net?.lines.every((l) => l.role === 'visible')).toBe(true);
    }
  });
});

// ------------------------------------------------------------------------------------------------
// Data schema
// ------------------------------------------------------------------------------------------------

describe('data schema (version 1)', () => {
  it.each(SOLID_KINDS)('default %s data is valid and survives a JSON round trip', (kind) => {
    const data = defaultSolidData(kind);
    const parsed = SolidDataSchema.safeParse(JSON.parse(JSON.stringify(data)));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toEqual(data);
  });

  const base = defaultSolidData('cube');
  const bad: [string, unknown][] = [
    ['a net of a sphere', { ...base, shape: { kind: 'sphere', radius: 1 }, view: 'net' }],
    ['an unknown kind', { ...base, shape: { kind: 'torus', radius: 1 } }],
    ['extra fields', { ...base, html: '<b>x</b>' }],
    ['extra shape fields', { ...base, shape: { kind: 'cube', edge: 1, url: 'javascript:x' } }],
    ['a bad colour', { ...base, strokeColor: 'red' }],
    ['a zero dimension', { ...base, shape: { kind: 'cube', edge: 0 } }],
    ['a NaN dimension', { ...base, shape: { kind: 'cube', edge: NaN } }],
    ['an infinite dimension', { ...base, shape: { kind: 'cube', edge: Infinity } }],
    ['too large a dimension', { ...base, shape: { kind: 'cube', edge: 1e6 } }],
    ['2 sides', { ...base, shape: { kind: 'prism', sides: 2, edge: 1, length: 1 } }],
    ['11 sides', { ...base, shape: { kind: 'pyramid', sides: 11, edge: 1, height: 1 } }],
    ['fractional sides', { ...base, shape: { kind: 'prism', sides: 3.5, edge: 1, length: 1 } }],
    ['an aspect over 100', { ...base, shape: { kind: 'cylinder', radius: 0.01, height: 2 } }],
    ['a thick stroke', { ...base, strokeWidth: 50 }],
    ['an unknown projection', { ...base, projection: 'perspective' }],
    ['a missing field', { shape: base.shape }],
    ['not an object', 'cube'],
  ];
  it.each(bad)('rejects %s', (_, data) => {
    expect(SolidDataSchema.safeParse(data).success).toBe(false);
  });

  it('describes the solid in plain text', () => {
    expect(describeSolid(defaultSolidData('cuboid'))).toBe(
      'Cuboid 6 by 4 by 3, oblique drawing, hidden edges dashed',
    );
    expect(describeSolid({ ...defaultSolidData('prism'), view: 'net' })).toBe(
      'Net of a triangular prism, edge 4, length 6',
    );
    expect(describeSolid({ ...defaultSolidData('pyramid'), showHiddenEdges: false })).toBe(
      'Square-based pyramid, edge 4, height 5, oblique drawing, hidden edges not shown',
    );
  });
});

// ------------------------------------------------------------------------------------------------
// Drawing and fitting
// ------------------------------------------------------------------------------------------------

describe('drawing', () => {
  const all = (d: FlatDrawing) => [...d.lines.flatMap((l) => l.points), ...d.faces.flat()];

  it('leaves hidden edges out when showHiddenEdges is false', () => {
    const data: SolidData = defaultSolidData('cube');
    expect(drawSolid(data).lines.filter((l) => l.role === 'hidden')).toHaveLength(3);
    expect(
      drawSolid({ ...data, showHiddenEdges: false }).lines.filter((l) => l.role === 'hidden'),
    ).toHaveLength(0);
  });

  it('fits inside the box with padding, keeping proportions', () => {
    for (const kind of SOLID_KINDS) {
      for (const view of ['solid', 'net'] as const) {
        const data = defaultSolidData(kind, view);
        const fitted = fitDrawing(drawSolid(data), 300, 200, 4);
        for (const q of all(fitted)) {
          expect(q.x).toBeGreaterThanOrEqual(4 - 1e-9);
          expect(q.x).toBeLessThanOrEqual(296 + 1e-9);
          expect(q.y).toBeGreaterThanOrEqual(4 - 1e-9);
          expect(q.y).toBeLessThanOrEqual(196 + 1e-9);
        }
        const xs = all(fitted).map((q) => q.x);
        const ys = all(fitted).map((q) => q.y);
        const filledW = Math.max(...xs) - Math.min(...xs);
        const filledH = Math.max(...ys) - Math.min(...ys);
        expect(Math.max(filledW / 292, filledH / 192)).toBeCloseTo(1, 9);
      }
    }
  });

  it('the outline of a cube is the convex hull of its corners (a hexagon in isometric)', () => {
    const d = drawSolid({ ...defaultSolidData('cube'), projection: 'isometric' });
    expect(d.faces[0]).toHaveLength(6);
  });

  it('convexHull drops interior and collinear points', () => {
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
      { x: 1, y: 1 },
    ]);
    expect(hull).toHaveLength(4);
  });

  it('is bounded: every drawing has at most a few hundred points', () => {
    for (const kind of SOLID_KINDS)
      for (const view of ['solid', 'net'] as const)
        expect(all(drawSolid(defaultSolidData(kind, view))).length).toBeLessThan(1000);
  });
});
