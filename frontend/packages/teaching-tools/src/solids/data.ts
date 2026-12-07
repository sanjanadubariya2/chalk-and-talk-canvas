/**
 * `teaching-tools/solid` data, version 1 (ADR-022 Type 1; proposal:
 * docs/modules/teaching-tools/proposals/solid-custom-element.md).
 *
 * The data describes the solid, not its drawing. The drawing is derived from it on every render
 * and fitted into the element's box, so resizing the element never changes `data`
 * (plugin-api.md §4.1). `data` is untrusted input (plugin-api.md §1.6): it holds no text and no URLs.
 */
import { HexColorSchema } from '@cat/contracts';
import { z } from 'zod';

export const SOLID_CUSTOM_TYPE = 'teaching-tools/solid';
export const SOLID_DATA_VERSION = 1;

export const SOLID_KINDS = [
  'cube',
  'cuboid',
  'prism',
  'pyramid',
  'cylinder',
  'cone',
  'sphere',
  'hemisphere',
  'octahedron',
] as const;
export type SolidKind = (typeof SOLID_KINDS)[number];

/** Parallel projections. `oblique` is the cabinet drawing used in school textbooks. */
export const SOLID_PROJECTIONS = ['oblique', 'isometric', 'elevated'] as const;
export type SolidProjection = (typeof SOLID_PROJECTIONS)[number];

export const SOLID_VIEWS = ['solid', 'net'] as const;
export type SolidView = (typeof SOLID_VIEWS)[number];

/** Kinds with no net: a curved surface that cannot be unrolled flat. */
export const KINDS_WITHOUT_NET: readonly SolidKind[] = ['sphere', 'hemisphere'];

export const SOLID_LIMITS = {
  /** Largest dimension, in the solid's own units. */
  maxDimension: 10_000,
  /** Largest ratio between two dimensions of one solid, so the drawing stays legible. */
  maxAspect: 100,
  minSides: 3,
  maxSides: 10,
  /** World units. */
  minStrokeWidth: 0.5,
  maxStrokeWidth: 20,
} as const;

const dimension = z.number().positive().max(SOLID_LIMITS.maxDimension);
const sides = z.int().min(SOLID_LIMITS.minSides).max(SOLID_LIMITS.maxSides);

/** Dimensions per kind. Units are the solid's own; only their ratios affect the drawing. */
export const SolidShapeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('cube'), edge: dimension }),
  z.strictObject({
    kind: z.literal('cuboid'),
    width: dimension,
    height: dimension,
    depth: dimension,
  }),
  /** A right prism whose cross-section (facing the viewer) is a regular polygon. */
  z.strictObject({ kind: z.literal('prism'), sides, edge: dimension, length: dimension }),
  /** A right pyramid on a regular polygon base. */
  z.strictObject({ kind: z.literal('pyramid'), sides, edge: dimension, height: dimension }),
  z.strictObject({ kind: z.literal('cylinder'), radius: dimension, height: dimension }),
  z.strictObject({ kind: z.literal('cone'), radius: dimension, height: dimension }),
  z.strictObject({ kind: z.literal('sphere'), radius: dimension }),
  z.strictObject({ kind: z.literal('hemisphere'), radius: dimension }),
  z.strictObject({ kind: z.literal('octahedron'), edge: dimension }),
]);
export type SolidShape = z.infer<typeof SolidShapeSchema>;

/** The numeric dimensions of a shape, for the aspect check and descriptions. */
export function shapeDimensions(shape: SolidShape): number[] {
  switch (shape.kind) {
    case 'cube':
    case 'octahedron':
      return [shape.edge];
    case 'cuboid':
      return [shape.width, shape.height, shape.depth];
    case 'prism':
      return [shape.edge, shape.length];
    case 'pyramid':
      return [shape.edge, shape.height];
    case 'cylinder':
    case 'cone':
      return [shape.radius, shape.height];
    case 'sphere':
    case 'hemisphere':
      return [shape.radius];
  }
}

export const SolidDataSchema = z
  .strictObject({
    shape: SolidShapeSchema,
    view: z.enum(SOLID_VIEWS),
    /** Ignored for nets, which are always drawn flat. */
    projection: z.enum(SOLID_PROJECTIONS),
    /** Draw hidden edges dashed (true) or leave them out (false). */
    showHiddenEdges: z.boolean(),
    strokeColor: HexColorSchema,
    strokeWidth: z.number().min(SOLID_LIMITS.minStrokeWidth).max(SOLID_LIMITS.maxStrokeWidth),
    fillColor: HexColorSchema.nullable(),
  })
  .check((ctx) => {
    const { shape, view } = ctx.value;
    if (view === 'net' && KINDS_WITHOUT_NET.includes(shape.kind)) {
      ctx.issues.push({
        code: 'custom',
        input: view,
        path: ['view'],
        message: `a ${shape.kind} has no net`,
      });
    }
    const dims = shapeDimensions(shape);
    if (Math.max(...dims) / Math.min(...dims) > SOLID_LIMITS.maxAspect) {
      ctx.issues.push({
        code: 'custom',
        input: shape,
        path: ['shape'],
        message: `dimensions may differ by at most a factor of ${SOLID_LIMITS.maxAspect}`,
      });
    }
  });
export type SolidData = z.infer<typeof SolidDataSchema>;

const DEFAULT_SHAPES: Readonly<Record<SolidKind, SolidShape>> = {
  cube: { kind: 'cube', edge: 4 },
  cuboid: { kind: 'cuboid', width: 6, height: 4, depth: 3 },
  prism: { kind: 'prism', sides: 3, edge: 4, length: 6 },
  pyramid: { kind: 'pyramid', sides: 4, edge: 4, height: 5 },
  cylinder: { kind: 'cylinder', radius: 2, height: 5 },
  cone: { kind: 'cone', radius: 2, height: 5 },
  sphere: { kind: 'sphere', radius: 3 },
  hemisphere: { kind: 'hemisphere', radius: 3 },
  octahedron: { kind: 'octahedron', edge: 4 },
};

/** Valid starting data for a kind: oblique drawing, hidden edges dashed, no fill. */
export function defaultSolidData(kind: SolidKind, view: SolidView = 'solid'): SolidData {
  return {
    shape: DEFAULT_SHAPES[kind],
    view: KINDS_WITHOUT_NET.includes(kind) ? 'solid' : view,
    projection: 'oblique',
    showHiddenEdges: true,
    strokeColor: '#1E1E1E',
    strokeWidth: 2,
    fillColor: null,
  };
}

const KIND_NAMES: Readonly<Record<SolidKind, string>> = {
  cube: 'Cube',
  cuboid: 'Cuboid',
  prism: 'prism',
  pyramid: 'pyramid',
  cylinder: 'Cylinder',
  cone: 'Cone',
  sphere: 'Sphere',
  hemisphere: 'Hemisphere',
  octahedron: 'Octahedron',
};

const POLYGON_NAMES: Readonly<Record<number, string>> = {
  3: 'Triangular',
  4: 'Square',
  5: 'Pentagonal',
  6: 'Hexagonal',
  7: 'Heptagonal',
  8: 'Octagonal',
  9: 'Nonagonal',
  10: 'Decagonal',
};

const n = (v: number): string => String(Number(v.toPrecision(6)));

/** Plain-text name and dimensions, such as "Triangular prism, edge 4, length 6". */
export function describeSolidShape(shape: SolidShape): string {
  switch (shape.kind) {
    case 'cube':
    case 'octahedron':
      return `${KIND_NAMES[shape.kind]}, edge ${n(shape.edge)}`;
    case 'cuboid':
      return `Cuboid ${n(shape.width)} by ${n(shape.height)} by ${n(shape.depth)}`;
    case 'prism': {
      const base = POLYGON_NAMES[shape.sides] ?? '';
      return `${base} prism, edge ${n(shape.edge)}, length ${n(shape.length)}`;
    }
    case 'pyramid': {
      const base = POLYGON_NAMES[shape.sides] ?? '';
      return `${base}-based pyramid, edge ${n(shape.edge)}, height ${n(shape.height)}`;
    }
    case 'cylinder':
    case 'cone':
      return `${KIND_NAMES[shape.kind]}, radius ${n(shape.radius)}, height ${n(shape.height)}`;
    case 'sphere':
    case 'hemisphere':
      return `${KIND_NAMES[shape.kind]}, radius ${n(shape.radius)}`;
  }
}

/** Accessible description of the whole element (plugin-api.md §4 `describe`). */
export function describeSolid(data: SolidData): string {
  const shape = describeSolidShape(data.shape);
  if (data.view === 'net') return `Net of a ${shape.charAt(0).toLowerCase()}${shape.slice(1)}`;
  const hidden = data.showHiddenEdges ? 'hidden edges dashed' : 'hidden edges not shown';
  return `${shape}, ${data.projection} drawing, ${hidden}`;
}
