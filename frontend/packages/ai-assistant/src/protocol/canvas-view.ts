/**
 * What AI proposal validation needs from the canvas document, built on the canonical canvas v1
 * schemas in `@cat/contracts` (AR-T2, CR-A6-4). No canvas schema is copied here.
 */
import {
  CustomElementSchema,
  GroupElementSchema,
  ImageElementSchema,
  LineElementSchema,
  ShapeElementSchema,
  StrokeElementSchema,
  TextElementSchema,
  type CanvasElement,
  type ElementType,
} from '@cat/contracts';
import { z } from 'zod';

const ELEMENT_SHAPES = {
  stroke: StrokeElementSchema.shape,
  shape: ShapeElementSchema.shape,
  line: LineElementSchema.shape,
  text: TextElementSchema.shape,
  image: ImageElementSchema.shape,
  group: GroupElementSchema.shape,
  custom: CustomElementSchema.shape,
} satisfies Record<ElementType, z.ZodRawShape>;

/** The keys each element type may carry; used for `update` patch validation (contract §7.4). */
export const ELEMENT_KEYS: Readonly<Record<ElementType, ReadonlySet<string>>> = {
  stroke: new Set(Object.keys(ELEMENT_SHAPES.stroke)),
  shape: new Set(Object.keys(ELEMENT_SHAPES.shape)),
  line: new Set(Object.keys(ELEMENT_SHAPES.line)),
  text: new Set(Object.keys(ELEMENT_SHAPES.text)),
  image: new Set(Object.keys(ELEMENT_SHAPES.image)),
  group: new Set(Object.keys(ELEMENT_SHAPES.group)),
  custom: new Set(Object.keys(ELEMENT_SHAPES.custom)),
};

/**
 * Optional (removable) keys of any element type, derived from the canonical schemas. A patch may
 * set these to `null` to remove them (contract §7.4); every other `null` must be a nullable field.
 */
export const OPTIONAL_ELEMENT_KEYS: ReadonlySet<string> = new Set(
  Object.values(ELEMENT_SHAPES).flatMap((shape) =>
    Object.entries(shape)
      .filter(([, field]) => field instanceof z.ZodOptional)
      .map(([key]) => key),
  ),
);

/**
 * The part of a canvas document that proposal validation reads. Structurally compatible with
 * the v1 `CanvasDocument` from `@cat/contracts`, so the engine can pass its document as is.
 */
export interface CanvasDocumentView {
  readonly boardId: string;
  readonly pages: Readonly<Record<string, { readonly id: string }>>;
  readonly pageOrder: readonly string[];
  readonly elements: Readonly<Record<string, CanvasElement>>;
}
