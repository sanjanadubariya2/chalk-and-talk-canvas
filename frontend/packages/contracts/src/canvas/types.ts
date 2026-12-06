/** Canvas document v1 types, inferred from the Zod schemas in `schema.ts` (the single source). */
import type { z } from 'zod';
import type {
  BACKGROUND_PATTERNS,
  ARROW_HEADS,
  CanvasDocumentSchema,
  CustomElementSchema,
  DASHES,
  ElementSchema,
  FONT_FAMILIES,
  GroupElementSchema,
  ImageElementSchema,
  LineElementSchema,
  LineMeasureSchema,
  MEASURE_UNITS,
  PageBackgroundSchema,
  PageSchema,
  RichTextSchema,
  SHAPE_KINDS,
  ShapeElementSchema,
  StrokeElementSchema,
  StrokeStyleSchema,
  TextElementSchema,
} from './schema';

export type PageId = string;
export type ElementId = string;

export type BackgroundPattern = (typeof BACKGROUND_PATTERNS)[number];
export type PageBackground = z.infer<typeof PageBackgroundSchema>;
export type Page = z.infer<typeof PageSchema>;

export type RichText = z.infer<typeof RichTextSchema>;
export type TextRun = RichText['paragraphs'][number]['runs'][number];
export type Dash = (typeof DASHES)[number];
export type StrokeStyle = z.infer<typeof StrokeStyleSchema>;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
export type ArrowHead = (typeof ARROW_HEADS)[number];
export type MeasureUnit = (typeof MEASURE_UNITS)[number];
export type LineMeasure = z.infer<typeof LineMeasureSchema>;
export type FontFamily = (typeof FONT_FAMILIES)[number];

export type StrokeElement = z.infer<typeof StrokeElementSchema>;
export type ShapeElement = z.infer<typeof ShapeElementSchema>;
export type LineElement = z.infer<typeof LineElementSchema>;
export type TextElement = z.infer<typeof TextElementSchema>;
export type ImageElement = z.infer<typeof ImageElementSchema>;
export type GroupElement = z.infer<typeof GroupElementSchema>;
/** A plugin element; `D` is the plugin's own data type (validated by its `dataSchema`). */
export type CustomElement<D = unknown> = Omit<z.infer<typeof CustomElementSchema>, 'data'> & {
  data: D;
};

export type CanvasElement = z.infer<typeof ElementSchema>;
/** Same as `CanvasElement`; the schema document's name. */
export type Element = CanvasElement;
export type ElementType = CanvasElement['type'];
/** The fields every element has (§4). */
export type ElementBase = Pick<
  CanvasElement,
  'id' | 'type' | 'pageId' | 'index' | 'x' | 'y' | 'rotation' | 'opacity' | 'locked' | 'groupId'
>;

export type CanvasDocument = z.infer<typeof CanvasDocumentSchema>;
