/**
 * Built-in 3D models (A4-T4, version 1): generated in code from parameters, with no model files,
 * so there is nothing to fetch or license. Pure data; `scene.ts` turns a spec into Three.js
 * objects. Units are arbitrary; every model is framed by its bounding radius.
 */

export type Vec3 = readonly [number, number, number];

export type Part =
  | {
      readonly kind: 'box';
      readonly size: Vec3;
      readonly at?: Vec3;
      readonly color: string;
      readonly edges?: boolean;
    }
  | {
      /** A cylinder, prism (`segments` sides), cone or pyramid (`top` 0). */
      readonly kind: 'cylinder';
      readonly top: number;
      readonly bottom: number;
      readonly height: number;
      readonly segments: number;
      readonly at?: Vec3;
      readonly color: string;
      readonly edges?: boolean;
    }
  | {
      readonly kind: 'sphere';
      readonly radius: number;
      /** Fraction of the sphere from the top: 1 whole, 0.5 hemisphere. */
      readonly portion?: number;
      readonly at?: Vec3;
      readonly color: string;
      readonly edges?: boolean;
    }
  | {
      readonly kind: 'polyhedron';
      readonly shape: 'tetrahedron' | 'octahedron' | 'dodecahedron' | 'icosahedron';
      readonly radius: number;
      readonly color: string;
      readonly edges?: boolean;
    }
  | {
      /** A bond: a thin cylinder from `from` to `to`. */
      readonly kind: 'rod';
      readonly from: Vec3;
      readonly to: Vec3;
      readonly radius: number;
      readonly color: string;
    }
  | {
      /** A flat ring round the y axis (Saturn). */
      readonly kind: 'ring';
      readonly inner: number;
      readonly outer: number;
      readonly tilt: number;
      readonly color: string;
    }
  | {
      /** Latitude and longitude lines on a sphere, every `step` degrees, plus marked circles. */
      readonly kind: 'graticule';
      readonly radius: number;
      readonly step: number;
      readonly marked: readonly { readonly latitude: number; readonly color: string }[];
      readonly color: string;
    };

export interface ModelSpec {
  readonly id: string;
  readonly group: 'solid' | 'molecule' | 'planet' | 'globe';
  /** Short name, as in "3D model: methane". */
  readonly name: string;
  /** Plain-language detail for `describe`. */
  readonly detail: string;
  readonly parts: readonly Part[];
}

// ---------------------------------------------------------------------------------------------
// Solids
// ---------------------------------------------------------------------------------------------

const SOLID = '#93C5FD';
const solid = (id: string, name: string, detail: string, part: Part): ModelSpec => ({
  id,
  group: 'solid',
  name,
  detail,
  parts: [part],
});

const prism = (n: number) =>
  solid(
    `prism-${n}`,
    `${POLYGON[n] ?? `${n}-sided`} prism`,
    `${n + 2} faces, ${3 * n} edges, ${2 * n} vertices`,
    { kind: 'cylinder', top: 1, bottom: 1, height: 1.6, segments: n, color: SOLID, edges: true },
  );
const pyramid = (n: number) =>
  solid(
    `pyramid-${n}`,
    `${POLYGON[n] ?? `${n}-sided`} pyramid`,
    `${n + 1} faces, ${2 * n} edges, ${n + 1} vertices`,
    { kind: 'cylinder', top: 0, bottom: 1.2, height: 1.6, segments: n, color: SOLID, edges: true },
  );
const POLYGON: Readonly<Record<number, string>> = {
  3: 'Triangular',
  4: 'Square',
  5: 'Pentagonal',
  6: 'Hexagonal',
};

const SOLIDS: readonly ModelSpec[] = [
  solid('cube', 'Cube', '6 square faces, 12 edges, 8 vertices', {
    kind: 'box',
    size: [1.6, 1.6, 1.6],
    color: SOLID,
    edges: true,
  }),
  solid('cuboid', 'Cuboid', '6 rectangular faces, 12 edges, 8 vertices', {
    kind: 'box',
    size: [2.4, 1.2, 1.4],
    color: SOLID,
    edges: true,
  }),
  ...[3, 4, 5, 6].map(prism),
  ...[3, 4, 5, 6].map(pyramid),
  solid('cylinder', 'Cylinder', '2 circular faces and a curved surface', {
    kind: 'cylinder',
    top: 1,
    bottom: 1,
    height: 1.8,
    segments: 48,
    color: SOLID,
  }),
  solid('cone', 'Cone', 'a circular base and a curved surface meeting at the apex', {
    kind: 'cylinder',
    top: 0,
    bottom: 1.1,
    height: 1.8,
    segments: 48,
    color: SOLID,
  }),
  solid('sphere', 'Sphere', 'one curved surface, every point the same distance from the centre', {
    kind: 'sphere',
    radius: 1.2,
    color: SOLID,
  }),
  solid('hemisphere', 'Hemisphere', 'half a sphere: a flat circular face and a curved surface', {
    kind: 'sphere',
    radius: 1.3,
    portion: 0.5,
    color: SOLID,
  }),
  solid('tetrahedron', 'Tetrahedron', '4 triangular faces, 6 edges, 4 vertices', {
    kind: 'polyhedron',
    shape: 'tetrahedron',
    radius: 1.3,
    color: SOLID,
    edges: true,
  }),
  solid('octahedron', 'Octahedron', '8 triangular faces, 12 edges, 6 vertices', {
    kind: 'polyhedron',
    shape: 'octahedron',
    radius: 1.3,
    color: SOLID,
    edges: true,
  }),
  solid('dodecahedron', 'Dodecahedron', '12 pentagonal faces, 30 edges, 20 vertices', {
    kind: 'polyhedron',
    shape: 'dodecahedron',
    radius: 1.3,
    color: SOLID,
    edges: true,
  }),
  solid('icosahedron', 'Icosahedron', '20 triangular faces, 30 edges, 12 vertices', {
    kind: 'polyhedron',
    shape: 'icosahedron',
    radius: 1.3,
    color: SOLID,
    edges: true,
  }),
];

// ---------------------------------------------------------------------------------------------
// Molecules: ball-and-stick from built-in atoms (CPK colours) and bonds. Positions in ångströms.
// ---------------------------------------------------------------------------------------------

export const ELEMENTS = {
  H: { name: 'hydrogen', color: '#F5F5F5', radius: 0.25 },
  C: { name: 'carbon', color: '#404040', radius: 0.4 },
  N: { name: 'nitrogen', color: '#3050F8', radius: 0.4 },
  O: { name: 'oxygen', color: '#FF0D0D', radius: 0.4 },
  Na: { name: 'sodium', color: '#AB5CF2', radius: 0.45 },
  Cl: { name: 'chlorine', color: '#1FF01F', radius: 0.55 },
} as const;
export type ElementSymbol = keyof typeof ELEMENTS;

interface Atom {
  readonly el: ElementSymbol;
  readonly at: Vec3;
}

function molecule(
  id: string,
  name: string,
  detail: string,
  atoms: readonly Atom[],
  bonds: readonly (readonly [number, number, (1 | 2 | 3)?])[],
): ModelSpec {
  const parts: Part[] = atoms.map((a) => ({
    kind: 'sphere',
    radius: ELEMENTS[a.el].radius,
    at: a.at,
    color: ELEMENTS[a.el].color,
  }));
  for (const [i, j, order = 1] of bonds) {
    const a = atoms[i];
    const b = atoms[j];
    if (!a || !b) throw new Error(`bad bond ${i}-${j} in ${id}`);
    // Double and triple bonds: parallel rods, offset sideways.
    const offsets = order === 1 ? [0] : order === 2 ? [-0.08, 0.08] : [-0.12, 0, 0.12];
    const side = sideways(a.at, b.at);
    for (const o of offsets) {
      parts.push({
        kind: 'rod',
        from: add3(a.at, scale3(side, o)),
        to: add3(b.at, scale3(side, o)),
        radius: 0.07,
        color: '#9CA3AF',
      });
    }
  }
  return { id, group: 'molecule', name, detail, parts };
}

const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale3 = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
/** A unit vector perpendicular to a→b (for drawing double bonds side by side). */
function sideways(a: Vec3, b: Vec3): Vec3 {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ref: Vec3 = Math.abs(d[2]) < 0.9 * Math.hypot(...d) ? [0, 0, 1] : [1, 0, 0];
  const c: Vec3 = [
    d[1] * ref[2] - d[2] * ref[1],
    d[2] * ref[0] - d[0] * ref[2],
    d[0] * ref[1] - d[1] * ref[0],
  ];
  const len = Math.hypot(...c);
  return [c[0] / len, c[1] / len, c[2] / len];
}

const TET = 1.09 / Math.sqrt(3); // C–H 1.09 Å along tetrahedral directions

const MOLECULES: readonly ModelSpec[] = [
  molecule(
    'water',
    'water',
    '1 oxygen atom bonded to 2 hydrogen atoms, at an angle of about 104.5°',
    [
      { el: 'O', at: [0, 0, 0] },
      { el: 'H', at: [0.757, 0.586, 0] },
      { el: 'H', at: [-0.757, 0.586, 0] },
    ],
    [
      [0, 1],
      [0, 2],
    ],
  ),
  molecule(
    'carbon-dioxide',
    'carbon dioxide',
    '1 carbon atom with a double bond to each of 2 oxygen atoms, in a straight line',
    [
      { el: 'C', at: [0, 0, 0] },
      { el: 'O', at: [1.16, 0, 0] },
      { el: 'O', at: [-1.16, 0, 0] },
    ],
    [
      [0, 1, 2],
      [0, 2, 2],
    ],
  ),
  molecule(
    'methane',
    'methane',
    '1 carbon atom bonded to 4 hydrogen atoms, arranged as a tetrahedron',
    [
      { el: 'C', at: [0, 0, 0] },
      { el: 'H', at: [TET, TET, TET] },
      { el: 'H', at: [-TET, -TET, TET] },
      { el: 'H', at: [-TET, TET, -TET] },
      { el: 'H', at: [TET, -TET, -TET] },
    ],
    [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
    ],
  ),
  molecule(
    'ammonia',
    'ammonia',
    '1 nitrogen atom bonded to 3 hydrogen atoms, a triangular pyramid',
    [
      { el: 'N', at: [0, 0.38, 0] },
      { el: 'H', at: [0.94, 0, 0] },
      { el: 'H', at: [-0.47, 0, 0.814] },
      { el: 'H', at: [-0.47, 0, -0.814] },
    ],
    [
      [0, 1],
      [0, 2],
      [0, 3],
    ],
  ),
  molecule(
    'ethane',
    'ethane',
    '2 carbon atoms joined by a single bond, each bonded to 3 hydrogen atoms',
    [
      { el: 'C', at: [-0.77, 0, 0] },
      { el: 'C', at: [0.77, 0, 0] },
      { el: 'H', at: [-1.16, 1.03, 0] },
      { el: 'H', at: [-1.16, -0.51, 0.89] },
      { el: 'H', at: [-1.16, -0.51, -0.89] },
      { el: 'H', at: [1.16, -1.03, 0] },
      { el: 'H', at: [1.16, 0.51, 0.89] },
      { el: 'H', at: [1.16, 0.51, -0.89] },
    ],
    [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [1, 5],
      [1, 6],
      [1, 7],
    ],
  ),
  molecule(
    'ethene',
    'ethene',
    '2 carbon atoms joined by a double bond, each bonded to 2 hydrogen atoms, all in one plane',
    [
      { el: 'C', at: [-0.67, 0, 0] },
      { el: 'C', at: [0.67, 0, 0] },
      { el: 'H', at: [-1.23, 0.93, 0] },
      { el: 'H', at: [-1.23, -0.93, 0] },
      { el: 'H', at: [1.23, 0.93, 0] },
      { el: 'H', at: [1.23, -0.93, 0] },
    ],
    [
      [0, 1, 2],
      [0, 2],
      [0, 3],
      [1, 4],
      [1, 5],
    ],
  ),
  (() => {
    const atoms: Atom[] = [];
    const bonds: [number, number, (1 | 2)?][] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      atoms.push({ el: 'C', at: [1.39 * Math.cos(a), 1.39 * Math.sin(a), 0] });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      atoms.push({ el: 'H', at: [2.48 * Math.cos(a), 2.48 * Math.sin(a), 0] });
      bonds.push([i, (i + 1) % 6, i % 2 === 0 ? 2 : 1], [i, i + 6]);
    }
    return molecule(
      'benzene',
      'benzene',
      'a ring of 6 carbon atoms with alternating single and double bonds, each bonded to 1 hydrogen atom',
      atoms,
      bonds,
    );
  })(),
  (() => {
    const atoms: Atom[] = [];
    const bonds: [number, number][] = [];
    const index = (x: number, y: number, z: number) => (x * 3 + y) * 3 + z;
    for (let x = 0; x < 3; x++)
      for (let y = 0; y < 3; y++)
        for (let z = 0; z < 3; z++)
          atoms.push({
            el: (x + y + z) % 2 === 0 ? 'Na' : 'Cl',
            at: [(x - 1) * 1.4, (y - 1) * 1.4, (z - 1) * 1.4],
          });
    for (let x = 0; x < 3; x++)
      for (let y = 0; y < 3; y++)
        for (let z = 0; z < 3; z++) {
          if (x < 2) bonds.push([index(x, y, z), index(x + 1, y, z)]);
          if (y < 2) bonds.push([index(x, y, z), index(x, y + 1, z)]);
          if (z < 2) bonds.push([index(x, y, z), index(x, y, z + 1)]);
        }
    return molecule(
      'sodium-chloride-lattice',
      'sodium chloride lattice',
      'a cube of alternating sodium and chloride ions, each surrounded by 6 of the other kind',
      atoms,
      bonds,
    );
  })(),
];

// ---------------------------------------------------------------------------------------------
// Planets and the Moon: flat colours, no photographic textures. Each is framed on its own.
// ---------------------------------------------------------------------------------------------

const planet = (id: string, name: string, color: string, detail: string, extra: Part[] = []) => ({
  id,
  group: 'planet' as const,
  name,
  detail,
  parts: [{ kind: 'sphere' as const, radius: 1.2, color }, ...extra],
});

const PLANETS: readonly ModelSpec[] = [
  planet('sun', 'the Sun', '#FDB813', 'the star at the centre of the Solar System'),
  planet('mercury', 'Mercury', '#9CA3AF', 'the smallest planet and the closest to the Sun'),
  planet('venus', 'Venus', '#E8C27A', 'the second planet from the Sun, covered in thick cloud'),
  planet('earth', 'Earth', '#3B82F6', 'the third planet from the Sun, our home'),
  planet('moon', 'the Moon', '#D1D5DB', 'Earth’s only natural satellite'),
  planet('mars', 'Mars', '#C1440E', 'the fourth planet from the Sun, the red planet'),
  planet('jupiter', 'Jupiter', '#D8A47F', 'the largest planet, a gas giant'),
  planet('saturn', 'Saturn', '#E3C98C', 'the sixth planet from the Sun, with bright rings', [
    { kind: 'ring', inner: 1.5, outer: 2.4, tilt: 26.7, color: '#CDB68A' },
  ]),
  planet('uranus', 'Uranus', '#9BD8E0', 'an ice giant that spins on its side'),
  planet('neptune', 'Neptune', '#3F5DD8', 'the eighth and farthest planet from the Sun'),
];

const GLOBE: ModelSpec = {
  id: 'globe-graticule',
  group: 'globe',
  name: 'globe with latitude and longitude',
  detail: 'lines every 15 degrees, with the equator, the tropics and the polar circles marked',
  parts: [
    { kind: 'sphere', radius: 1.2, color: '#DBEAFE' },
    {
      kind: 'graticule',
      radius: 1.205,
      step: 15,
      color: '#64748B',
      marked: [
        { latitude: 0, color: '#DC2626' },
        { latitude: 23.44, color: '#D97706' },
        { latitude: -23.44, color: '#D97706' },
        { latitude: 66.56, color: '#2563EB' },
        { latitude: -66.56, color: '#2563EB' },
      ],
    },
  ],
};

export const BUILTIN_MODELS: readonly ModelSpec[] = [...SOLIDS, ...MOLECULES, ...PLANETS, GLOBE];

export const BUILTIN_MODEL_IDS = BUILTIN_MODELS.map((m) => m.id) as readonly string[];

const BY_ID = new Map(BUILTIN_MODELS.map((m) => [m.id, m]));

export function builtinModel(id: string): ModelSpec | undefined {
  return BY_ID.get(id);
}

/** Radius of a sphere round the origin that contains every part (for framing the camera). */
export function boundingRadius(spec: ModelSpec): number {
  let r = 0;
  const reach = (at: Vec3 | undefined, extent: number) => {
    const d = at ? Math.hypot(at[0], at[1], at[2]) : 0;
    r = Math.max(r, d + extent);
  };
  for (const p of spec.parts) {
    switch (p.kind) {
      case 'box':
        reach(p.at, Math.hypot(...p.size) / 2);
        break;
      case 'cylinder':
        reach(p.at, Math.hypot(Math.max(p.top, p.bottom), p.height / 2));
        break;
      case 'sphere':
        reach(p.at, p.radius);
        break;
      case 'polyhedron':
        reach(undefined, p.radius);
        break;
      case 'rod':
        reach(p.from, p.radius);
        reach(p.to, p.radius);
        break;
      case 'ring':
        reach(undefined, p.outer);
        break;
      case 'graticule':
        reach(undefined, p.radius);
        break;
    }
  }
  return r || 1;
}
