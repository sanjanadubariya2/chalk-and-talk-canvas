/**
 * Canvas document schema v1: the canonical Zod schemas (docs/architecture/canvas-document-schema.md).
 *
 * This file is the single source. The TypeScript types (`types.ts`) are inferred from it, and
 * `contracts/canvas/canvas-document.schema.json` (used by the backend) is generated from it by
 * `toCanvasJsonSchema()`; a test fails if the committed JSON Schema is stale.
 *
 * Changes need a `contract-change` PR approved by the Lead Architect (CLAUDE.md §3 rule 3).
 */
import { z } from 'zod';
import { LIMITS } from './limits';

/** `#RRGGBB` (invariant 5). */
export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

/** `"<package>/<name>"`, for example `curriculum/pdf-page` (§4.7). */
export const CUSTOM_TYPE = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;

/** Element and page IDs: client-generated UUIDs, v7 preferred (§3). */
export const IdSchema = z.uuid();
export const HexColorSchema = z.string().regex(HEX_COLOR, 'must be a #RRGGBB colour');
const positive = z.number().positive();

/* ------------------------------------------------------------------ pages (§3) */

export const BACKGROUND_PATTERNS = ['none', 'grid', 'dots', 'lines', 'music-staff'] as const;

export const PageBackgroundSchema = z.strictObject({
  color: HexColorSchema,
  pattern: z.enum(BACKGROUND_PATTERNS),
  patternSpacing: z.number().min(LIMITS.minPatternSpacing).max(LIMITS.maxPatternSpacing).optional(),
  patternColor: HexColorSchema.optional(),
});

export const PageSchema = z.strictObject({
  id: IdSchema,
  title: z.string().max(LIMITS.maxPageTitle),
  background: PageBackgroundSchema,
});

/* ------------------------------------------------------------- shared parts (§4) */

export const RichTextSchema = z.strictObject({
  paragraphs: z.array(
    z.strictObject({
      runs: z.array(
        z.strictObject({
          text: z.string(),
          bold: z.boolean().optional(),
          italic: z.boolean().optional(),
          underline: z.boolean().optional(),
        }),
      ),
    }),
  ),
});

export const DASHES = ['solid', 'dashed', 'dotted'] as const;

export const StrokeStyleSchema = z.strictObject({
  color: HexColorSchema,
  width: positive,
  dash: z.enum(DASHES),
});

const elementBase = {
  id: IdSchema,
  pageId: IdSchema,
  /** Fractional index (`fractional-indexing`); unique within a page (invariant 4). */
  index: z.string().min(1),
  x: z.number(),
  y: z.number(),
  /** Radians, clockwise, about the centre of the local box. Stored at full precision (CR-A2-2). */
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
  locked: z.boolean(),
  groupId: IdSchema.optional(),
};

/* ---------------------------------------------------------------- stroke (§4.1) */

export const StrokeElementSchema = z
  .strictObject({
    ...elementBase,
    type: z.literal('stroke'),
    tool: z.enum(['pen', 'highlighter']),
    /** Flattened `[x, y, pressure]` triples, relative to (x, y); pressure 0..1. */
    points: z
      .array(z.number())
      .min(3)
      .max(LIMITS.maxStrokePoints * 3),
    color: HexColorSchema,
    size: z.number().min(LIMITS.minStrokeSize).max(LIMITS.maxStrokeSize),
    smoothing: z.number().min(0).max(1),
    /** `false` only while drawing; never persisted as `false`. */
    isComplete: z.boolean(),
  })
  .check((ctx) => {
    const p = ctx.value.points;
    if (p.length % 3 !== 0) {
      ctx.issues.push({
        code: 'custom',
        input: p,
        path: ['points'],
        message: 'points must be [x, y, pressure] triples',
      });
    } else if (p.some((v, i) => i % 3 === 2 && (v < 0 || v > 1))) {
      ctx.issues.push({
        code: 'custom',
        input: p,
        path: ['points'],
        message: 'pressure must be 0..1',
      });
    }
  });

/* ----------------------------------------------------------------- shape (§4.2) */

/**
 * Shape kinds. The first six are the original v1 set. The rest were added by CR-A1-5a and CR-A1-5c
 * (AR-T2). A reader that does not know a kind renders it as `rectangle`, keeping the fill and label.
 * Square, circle, rhombus and isosceles triangle are `rectangle`, `ellipse`, `diamond` and
 * `triangle` with suitable dimensions; they have no kinds of their own.
 */
export const SHAPE_KINDS = [
  'rectangle',
  'ellipse',
  'triangle',
  'diamond',
  'star',
  'polygon',
  // CR-A1-5a
  'rounded-rectangle',
  'right-triangle',
  'parallelogram',
  'trapezium',
  'kite',
  'semicircle',
  'sector',
  'ring',
  'heart',
  'cross',
  'block-arrow',
  'cloud',
  'speech-bubble',
  // CR-A1-5c: a sticky note is a labelled shape, not an element type of its own.
  'sticky-note',
] as const;

export const ShapeElementSchema = z
  .strictObject({
    ...elementBase,
    type: z.literal('shape'),
    shape: z.enum(SHAPE_KINDS),
    width: positive,
    height: positive,
    /** `polygon` only (required there), 3..12. */
    sides: z.int().min(3).max(12).optional(),
    /** `rounded-rectangle` and `sticky-note`: corner radius in world units. Default: 12% of the shorter side. */
    cornerRadius: z.number().min(0).optional(),
    /** `sector` only: the angle swept, radians, (0, 2π]. Default π/2. */
    sweep: z
      .number()
      .positive()
      .max(2 * Math.PI)
      .optional(),
    /** `ring` only: inner radius as a fraction of the outer radius. Default 0.5. */
    innerRatio: z.number().min(0.05).max(0.95).optional(),
    stroke: StrokeStyleSchema.nullable(),
    fill: z.strictObject({ color: HexColorSchema }).nullable(),
    /** Optional centred label. */
    label: RichTextSchema.optional(),
  })
  .check((ctx) => {
    const s = ctx.value;
    const only = (
      key: 'sides' | 'sweep' | 'innerRatio' | 'cornerRadius',
      kinds: readonly string[],
    ) => {
      if (s[key] !== undefined && !kinds.includes(s.shape)) {
        ctx.issues.push({
          code: 'custom',
          input: s[key],
          path: [key],
          message: `${key} applies only to ${kinds.join(' and ')}`,
        });
      }
    };
    if (s.shape === 'polygon' && s.sides === undefined) {
      ctx.issues.push({
        code: 'custom',
        input: s.sides,
        path: ['sides'],
        message: 'polygon shapes need sides (3..12)',
      });
    }
    only('sides', ['polygon']);
    only('sweep', ['sector']);
    only('innerRatio', ['ring']);
    only('cornerRadius', ['rounded-rectangle', 'sticky-note']);
  });

/* ------------------------------------------------------------------ line (§4.3) */

export const ARROW_HEADS = ['none', 'arrow', 'triangle', 'dot'] as const;

/** Units a measured line can show (CR-A1-5d). 1 world unit = 1 CSS px = 1/96 in. */
export const MEASURE_UNITS = ['cm', 'mm', 'in'] as const;

export const LineMeasureSchema = z.strictObject({
  unit: z.enum(MEASURE_UNITS),
  /** Decimal places shown, 0..2. Default 1. */
  decimals: z.int().min(0).max(2).optional(),
});

export const LineElementSchema = z
  .strictObject({
    ...elementBase,
    type: z.literal('line'),
    /** Flattened `[x, y]` pairs, relative to (x, y); at least 2 points. */
    points: z.array(z.number()).min(4),
    curve: z.enum(['straight', 'smooth']),
    stroke: StrokeStyleSchema,
    startArrow: z.enum(ARROW_HEADS),
    endArrow: z.enum(ARROW_HEADS),
    /**
     * Measured line (CR-A1-5d): the renderer labels the line with its length in this unit. The
     * label is derived from the geometry, never stored, so it cannot go stale.
     */
    measure: LineMeasureSchema.optional(),
  })
  .check((ctx) => {
    if (ctx.value.points.length % 2 !== 0) {
      ctx.issues.push({
        code: 'custom',
        input: ctx.value.points,
        path: ['points'],
        message: 'points must be [x, y] pairs',
      });
    }
  });

/* ------------------------------------------------------------------ text (§4.4) */

/**
 * `handwriting` is print handwriting; `cursive` is joined handwriting (CR-A1-4, ADR-016). A reader
 * that does not know a value falls back to `handwriting`.
 */
export const FONT_FAMILIES = ['sans', 'serif', 'mono', 'handwriting', 'cursive'] as const;

export const TextElementSchema = z.strictObject({
  ...elementBase,
  type: z.literal('text'),
  text: RichTextSchema,
  /** `null` means auto-width. */
  width: positive.nullable(),
  fontFamily: z.enum(FONT_FAMILIES),
  /**
   * Handwriting font registry id (ADR-016), for `handwriting` and `cursive`. Unknown ids fall back
   * to the default for the style. The registry and its defaults are configuration in `@cat/ui`.
   */
  handwritingStyle: z.string().min(1).max(64).optional(),
  fontSize: z.number().min(LIMITS.minFontSize).max(LIMITS.maxFontSize),
  color: HexColorSchema,
  align: z.enum(['left', 'center', 'right']),
});

/* ---------------------------------------------------------- image, group (§4.5, §4.6) */

export const ImageElementSchema = z.strictObject({
  ...elementBase,
  type: z.literal('image'),
  /** Backend asset UUID, status READY. */
  assetId: IdSchema,
  width: positive,
  height: positive,
  /** In source pixels. */
  crop: z
    .strictObject({ x: z.number(), y: z.number(), width: positive, height: positive })
    .nullable(),
});

export const GroupElementSchema = z.strictObject({ ...elementBase, type: z.literal('group') });

/* ---------------------------------------------------------------- custom (§4.7) */

export const CustomElementSchema = z.strictObject({
  ...elementBase,
  type: z.literal('custom'),
  customType: z.string().regex(CUSTOM_TYPE, 'must be "<package>/<name>"'),
  customVersion: z.int().min(1),
  width: positive,
  height: positive,
  /** Plugin-owned, JSON-serialisable; validated by the plugin's `dataSchema`, opaque here. */
  data: z.unknown(),
});

/* -------------------------------------------------------------- element, document */

export const ElementSchema = z.discriminatedUnion('type', [
  StrokeElementSchema,
  ShapeElementSchema,
  LineElementSchema,
  TextElementSchema,
  ImageElementSchema,
  GroupElementSchema,
  CustomElementSchema,
]);

export const CANVAS_SCHEMA_VERSION = 1;

/**
 * Structural schema of the whole document: types, required fields and limits. Cross-reference
 * invariants 1–4 and the per-page limit are checked by `canvasInvariantIssues()` (and by the backend
 * for 1–3); `parseCanvasDocument()` runs both.
 */
export const CanvasDocumentSchema = z.strictObject({
  schemaVersion: z.literal(CANVAS_SCHEMA_VERSION),
  /** Equals the board's ID. */
  boardId: IdSchema,
  pages: z.record(IdSchema, PageSchema),
  pageOrder: z.array(IdSchema).min(1).max(LIMITS.maxPages),
  elements: z.record(IdSchema, ElementSchema),
  /** ISO-8601, informational. */
  meta: z.strictObject({
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
  }),
});
