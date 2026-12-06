/**
 * Highlights, notes and bookmarks on a document page.
 *
 * Geometry is stored in *normalised page space*: x and y run from 0 to 1, from
 * the page's top-left corner in its unrotated orientation. Annotations
 * therefore survive zoom changes and re-rendering at any resolution.
 *
 * DRAFT, package-local types. Server persistence needs an approved API
 * contract (see change request CR-002). Until then, use `InMemoryAnnotationRepository`,
 * which keeps annotations for the current session only and says so.
 *
 * Note bodies are PLAIN TEXT. Render them as text nodes and never as HTML.
 */
import { z } from 'zod';

export const documentRefSchema = z.discriminatedUnion('kind', [
  /** An uploaded document in the asset store (contract §5). */
  z.object({ kind: z.literal('asset'), assetId: z.uuid() }),
  /** A catalogue entry opened through its official link. */
  z.object({ kind: z.literal('catalogue-entry'), entryId: z.string().min(1).max(120) }),
]);
export type DocumentRef = z.infer<typeof documentRefSchema>;

export function documentKey(ref: DocumentRef): string {
  return ref.kind === 'asset' ? `asset:${ref.assetId}` : `catalogue:${ref.entryId}`;
}

const unit = z.number().min(0).max(1);

export const normalisedRectSchema = z
  .object({ x: unit, y: unit, width: unit, height: unit })
  .refine((r) => r.x + r.width <= 1 + 1e-9 && r.y + r.height <= 1 + 1e-9, {
    message: 'rect must lie within the page',
  });
export type NormalisedRect = z.infer<typeof normalisedRectSchema>;

export const HIGHLIGHT_COLOURS = ['yellow', 'green', 'blue', 'pink'] as const;
export const highlightColourSchema = z.enum(HIGHLIGHT_COLOURS);
export type HighlightColour = z.infer<typeof highlightColourSchema>;

const base = {
  id: z.string().min(1).max(64),
  document: documentRefSchema,
  /** 1-based page number. */
  page: z.number().int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const MAX_NOTE_LENGTH = 5000;
export const MAX_QUOTE_LENGTH = 2000;
export const MAX_BOOKMARK_LABEL = 120;

export const highlightSchema = z.object({
  ...base,
  kind: z.literal('highlight'),
  rects: z.array(normalisedRectSchema).min(1).max(200),
  colour: highlightColourSchema,
  /** The highlighted text, if the text layer supplied it. Plain text. */
  quote: z.string().max(MAX_QUOTE_LENGTH).optional(),
  /** An optional comment attached to the highlight. Plain text. */
  comment: z.string().max(MAX_NOTE_LENGTH).optional(),
});
export type Highlight = z.infer<typeof highlightSchema>;

export const noteSchema = z.object({
  ...base,
  kind: z.literal('note'),
  anchor: z.object({ x: unit, y: unit }),
  body: z.string().min(1).max(MAX_NOTE_LENGTH),
});
export type Note = z.infer<typeof noteSchema>;

export const bookmarkSchema = z.object({
  ...base,
  kind: z.literal('bookmark'),
  label: z.string().min(1).max(MAX_BOOKMARK_LABEL),
});
export type Bookmark = z.infer<typeof bookmarkSchema>;

export const annotationSchema = z.discriminatedUnion('kind', [
  highlightSchema,
  noteSchema,
  bookmarkSchema,
]);
export type Annotation = z.infer<typeof annotationSchema>;
export type AnnotationKind = Annotation['kind'];
