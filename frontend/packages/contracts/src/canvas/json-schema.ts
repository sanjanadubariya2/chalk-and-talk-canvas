/**
 * Generates `contracts/canvas/canvas-document.schema.json` (JSON Schema 2020-12) from the Zod
 * schemas. The backend validates saves with it; `$defs/Element` validates a single element (CR-A6-4).
 *
 * Not expressible in JSON Schema, so the backend checks them in code: invariants 1–4, the per-page
 * element limit, and the point-tuple and shape-parameter rules (see `schema.ts`).
 */
import { z } from 'zod';
import { LIMITS } from './limits';
import {
  CanvasDocumentSchema,
  CustomElementSchema,
  ElementSchema,
  GroupElementSchema,
  ImageElementSchema,
  LineElementSchema,
  PageSchema,
  RichTextSchema,
  ShapeElementSchema,
  StrokeElementSchema,
  StrokeStyleSchema,
  TextElementSchema,
} from './schema';

const DEFS = {
  Element: ElementSchema,
  StrokeElement: StrokeElementSchema,
  ShapeElement: ShapeElementSchema,
  LineElement: LineElementSchema,
  TextElement: TextElementSchema,
  ImageElement: ImageElementSchema,
  GroupElement: GroupElementSchema,
  CustomElement: CustomElementSchema,
  Page: PageSchema,
  RichText: RichTextSchema,
  StrokeStyle: StrokeStyleSchema,
} as const;

export function toCanvasJsonSchema(): Record<string, unknown> {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(DEFS)) registry.add(schema, { id });

  const generated = z.toJSONSchema(CanvasDocumentSchema, {
    target: 'draft-2020-12',
    metadata: registry,
    unrepresentable: 'throw',
    cycles: 'throw',
    reused: 'inline',
  }) as unknown as Record<string, unknown> & { properties: { pages: Record<string, unknown> } };

  // A record has no size in Zod; the page limit (invariant 6) is expressible here.
  generated.properties.pages = { ...generated.properties.pages, maxProperties: LIMITS.maxPages };

  const { $schema, ...rest } = generated;
  return {
    $schema,
    $id: 'urn:chalkandtalk:contracts:canvas-document:v1',
    title: 'Chalk-and-Talk Canvas document, schemaVersion 1',
    description:
      'GENERATED from frontend/packages/contracts/src/canvas/schema.ts; do not edit. Contract: docs/architecture/canvas-document-schema.md. Invariants 1-4, the per-page element limit, point tuples and shape parameters are checked in code.',
    ...rest,
  };
}
