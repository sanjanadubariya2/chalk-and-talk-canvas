/**
 * Catalogue entry schema: a textbook or other teaching resource.
 *
 * DRAFT, package-local types. Not a shared contract. If a backend catalogue API
 * is needed, the contract goes through the change process (see
 * docs/agent-tasks/change-requests.md).
 *
 * Every entry carries `provenance`, so sample data can never pass as verified:
 * - `sample`: fictional data for tests and fixtures. It is rejected by
 *   `createCatalogue` unless the caller opts in explicitly.
 * - `verified`: a record taken from a registered, authorised `CatalogueSource`.
 */
import { z } from 'zod';
import { isValidIsbn } from './isbn';
import { indiaTextbookDetailsSchema } from './india';
import { countryCodeSchema, languageTagSchema, slugIdSchema } from './jurisdiction';

export interface Chapter {
  id: string;
  /** The display number as printed, e.g. "1", "12", "A1". Optional for front matter. */
  number?: string | undefined;
  title: string;
  /** 1-based page numbers in the book's PDF (not printed page labels). Inclusive. */
  startPage?: number | undefined;
  endPage?: number | undefined;
  sections?: Chapter[] | undefined;
}

export const chapterSchema: z.ZodType<Chapter> = z.lazy(() =>
  z
    .object({
      id: slugIdSchema,
      number: z.string().min(1).max(20).optional(),
      title: z.string().min(1).max(300),
      startPage: z.number().int().min(1).optional(),
      endPage: z.number().int().min(1).optional(),
      sections: z.array(chapterSchema).optional(),
    })
    .refine(
      (c) => c.startPage === undefined || c.endPage === undefined || c.startPage <= c.endPage,
      {
        message: 'startPage must be <= endPage',
      },
    ),
);

export const provenanceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('sample'),
    /** Explains why the entry exists, e.g. "Test fixture: fictional book". */
    note: z.string().min(1).max(300),
  }),
  z.object({
    kind: z.literal('verified'),
    sourceId: slugIdSchema,
    /** The record's identifier in the source system, if it has one. */
    sourceRecordId: z.string().min(1).max(200).optional(),
    retrievedAt: z.iso.datetime(),
  }),
]);
export type Provenance = z.infer<typeof provenanceSchema>;

/**
 * How a teacher can reach the book itself. We never host or redistribute
 * restricted textbooks.
 */
export const accessSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }),
  /** A link to the publisher's official page. It must be https on the source's official domains. */
  z.object({ kind: z.literal('official-link'), url: z.url({ protocol: /^https$/ }) }),
  /** A file in our asset store. Allowed only when the source licence permits redistribution. */
  z.object({ kind: z.literal('licensed-asset'), assetId: z.uuid() }),
]);
export type Access = z.infer<typeof accessSchema>;

export const resourceKindSchema = z.enum([
  'textbook',
  'workbook',
  'teacher-guide',
  'supplementary',
  'other',
]);
export type ResourceKind = z.infer<typeof resourceKindSchema>;

export const catalogueEntrySchema = z.object({
  id: slugIdSchema,
  kind: resourceKindSchema,
  title: z.string().min(1).max(300),
  subtitle: z.string().min(1).max(300).optional(),
  subjectId: slugIdSchema,
  countryCode: countryCodeSchema,
  /** The boards that prescribe or adopt this book. A book may serve several boards. */
  boardIds: z.array(slugIdSchema),
  /** A curriculum framework id, e.g. a national curriculum framework edition. */
  frameworkId: slugIdSchema.optional(),
  /** Level ids from the registry. A book may span more than one level. */
  levelIds: z.array(slugIdSchema).min(1),
  /** Medium of instruction or language of the text (BCP 47). */
  languages: z.array(languageTagSchema).min(1),
  publisher: z.string().min(1).max(200),
  edition: z.object({
    /** A human-readable edition label, e.g. "2024-25 reprint" or "3rd edition". */
    label: z.string().min(1).max(100),
    year: z.number().int().min(1900).max(2100).optional(),
  }),
  isbn: z
    .string()
    .refine(isValidIsbn, { message: 'must be a valid ISBN-10 or ISBN-13' })
    .optional(),
  chapters: z.array(chapterSchema),
  pageCount: z.number().int().min(1).optional(),
  /** Country-specific extensions, keyed by country code. */
  regional: z
    .object({
      IN: indiaTextbookDetailsSchema.optional(),
    })
    .optional(),
  provenance: provenanceSchema,
  access: accessSchema,
});
export type CatalogueEntry = z.infer<typeof catalogueEntrySchema>;

export function isSampleEntry(entry: CatalogueEntry): boolean {
  return entry.provenance.kind === 'sample';
}
