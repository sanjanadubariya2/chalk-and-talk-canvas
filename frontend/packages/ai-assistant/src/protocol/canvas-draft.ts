/**
 * DRAFT, package-local canvas v1 schemas.
 *
 * Source: docs/architecture/canvas-document-schema.md (approved v1).
 * The canonical Zod schemas will live in `@cat/contracts` (AR-T2). When they exist, this file
 * is deleted and every import switches to `@cat/contracts`. Until then this is the only copy in
 * the repository, and it only covers what AI proposal validation needs (CLAUDE.md §3 rule 4).
 */
import { z } from 'zod';

export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

const uuid = z.uuid();
const hexColor = z.string().regex(HEX_COLOR, 'must be a #RRGGBB colour');
const positive = z.number().positive();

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
export type RichText = z.infer<typeof RichTextSchema>;

const strokeStyle = z.strictObject({
  color: hexColor,
  width: positive,
  dash: z.enum(['solid', 'dashed', 'dotted']),
});

const base = {
  id: uuid,
  pageId: uuid,
  index: z.string().min(1),
  x: z.number(),
  y: z.number(),
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
  locked: z.boolean(),
  groupId: uuid.optional(),
};

export const StrokeElementSchema = z.strictObject({
  ...base,
  type: z.literal('stroke'),
  tool: z.enum(['pen', 'highlighter']),
  points: z
    .array(z.number())
    .min(3)
    .max(15_000)
    .refine((p) => p.length % 3 === 0, 'points must be [x, y, pressure] triples')
    .refine((p) => p.every((v, i) => i % 3 !== 2 || (v >= 0 && v <= 1)), 'pressure must be 0..1'),
  color: hexColor,
  size: z.number().min(0.5).max(200),
  smoothing: z.number().min(0).max(1),
  isComplete: z.boolean(),
});

export const SHAPE_KINDS = [
  'rectangle',
  'ellipse',
  'triangle',
  'diamond',
  'star',
  'polygon',
] as const;

export const ShapeElementSchema = z
  .strictObject({
    ...base,
    type: z.literal('shape'),
    shape: z.enum(SHAPE_KINDS),
    width: positive,
    height: positive,
    sides: z.int().min(3).max(12).optional(),
    stroke: strokeStyle.nullable(),
    fill: z.strictObject({ color: hexColor }).nullable(),
    label: RichTextSchema.optional(),
  })
  .refine((s) => s.shape !== 'polygon' || s.sides !== undefined, {
    message: 'polygon shapes need sides (3..12)',
    path: ['sides'],
  });

const arrow = z.enum(['none', 'arrow', 'triangle', 'dot']);
export const LineElementSchema = z.strictObject({
  ...base,
  type: z.literal('line'),
  points: z
    .array(z.number())
    .min(4)
    .refine((p) => p.length % 2 === 0, 'points must be [x, y] pairs'),
  curve: z.enum(['straight', 'smooth']),
  stroke: strokeStyle,
  startArrow: arrow,
  endArrow: arrow,
});

export const TextElementSchema = z.strictObject({
  ...base,
  type: z.literal('text'),
  text: RichTextSchema,
  width: positive.nullable(),
  fontFamily: z.enum(['sans', 'serif', 'mono', 'handwriting']),
  fontSize: z.number().min(8).max(400),
  color: hexColor,
  align: z.enum(['left', 'center', 'right']),
});

export const ImageElementSchema = z.strictObject({
  ...base,
  type: z.literal('image'),
  assetId: uuid,
  width: positive,
  height: positive,
  crop: z
    .strictObject({ x: z.number(), y: z.number(), width: positive, height: positive })
    .nullable(),
});

export const GroupElementSchema = z.strictObject({ ...base, type: z.literal('group') });

export const CustomElementSchema = z.strictObject({
  ...base,
  type: z.literal('custom'),
  customType: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/, 'must be "<package>/<name>"'),
  customVersion: z.int().min(1),
  width: positive,
  height: positive,
  data: z.unknown(),
});

export const ElementSchema = z.discriminatedUnion('type', [
  StrokeElementSchema,
  ShapeElementSchema,
  LineElementSchema,
  TextElementSchema,
  ImageElementSchema,
  GroupElementSchema,
  CustomElementSchema,
]);
export type CanvasElement = z.infer<typeof ElementSchema>;
export type CanvasElementType = CanvasElement['type'];
export type TextElement = z.infer<typeof TextElementSchema>;
export type ShapeElement = z.infer<typeof ShapeElementSchema>;
export type LineElement = z.infer<typeof LineElementSchema>;

/** The keys each element type may carry; used for `update` patch validation (contract §7.4). */
export const ELEMENT_KEYS: Readonly<Record<CanvasElementType, ReadonlySet<string>>> = {
  stroke: new Set(Object.keys(StrokeElementSchema.shape)),
  shape: new Set(Object.keys(ShapeElementSchema.shape)),
  line: new Set(Object.keys(LineElementSchema.shape)),
  text: new Set(Object.keys(TextElementSchema.shape)),
  image: new Set(Object.keys(ImageElementSchema.shape)),
  group: new Set(Object.keys(GroupElementSchema.shape)),
  custom: new Set(Object.keys(CustomElementSchema.shape)),
};

/** Optional (removable) keys. Every other key set to `null` in a patch must be nullable. */
export const OPTIONAL_ELEMENT_KEYS: ReadonlySet<string> = new Set(['groupId', 'label', 'sides']);

/**
 * The part of a canvas document that proposal validation reads. Structurally compatible with
 * the v1 `CanvasDocument`, so the engine can pass its document as is.
 */
export interface CanvasDocumentView {
  readonly boardId: string;
  readonly pages: Readonly<Record<string, { readonly id: string }>>;
  readonly pageOrder: readonly string[];
  readonly elements: Readonly<Record<string, CanvasElement>>;
}

/** Canvas schema §5 invariant 6. */
export const MAX_ELEMENTS_PER_PAGE = 10_000;
