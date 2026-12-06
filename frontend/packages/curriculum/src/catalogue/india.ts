/**
 * India profile: the *structure* of Indian school textbook metadata.
 *
 * This file contains structure only. It holds no boards, publishers or books.
 * Board and book records come only from a configured, verified catalogue
 * source (see `sources.ts`).
 *
 * Structure modelled:
 * - Classes 1 to 12, grouped into the school stages described in the
 *   National Education Policy 2020 (Foundational, Preparatory, Middle,
 *   Secondary). The Foundational stage also covers three pre-school years.
 *   Those years are not modelled, because this catalogue starts at Class 1.
 * - A medium of instruction (language) for each edition. The same title is
 *   often published as a separate book for each medium.
 * - An academic session ("2024-25") and a reprint year, which identify an edition.
 * - Multi-part books (Part 1, Part 2) and a book code assigned by the publisher.
 * - The kind of issuing authority: a national or state council for educational
 *   research and training, a state textbook corporation, or a board. More than
 *   one board may adopt the same book, so catalogue entries carry `boardIds: string[]`.
 */
import { z } from 'zod';
import type { LevelSystem } from './jurisdiction';

export const INDIA_COUNTRY_CODE = 'IN';
export const INDIA_LEVEL_SYSTEM_ID = 'in:classes';

export type IndiaStage = 'foundational' | 'preparatory' | 'middle' | 'secondary';

export function indiaStageForClass(classNumber: number): IndiaStage {
  if (classNumber <= 2) return 'foundational';
  if (classNumber <= 5) return 'preparatory';
  if (classNumber <= 8) return 'middle';
  return 'secondary';
}

export function indiaClassLevelId(classNumber: number): string {
  if (!Number.isInteger(classNumber) || classNumber < 1 || classNumber > 12) {
    throw new RangeError(`India class must be an integer from 1 to 12, got ${classNumber}`);
  }
  return `in:class-${classNumber}`;
}

/** The Class 1 to 12 level system for India. Structural data, not catalogue data. */
export const INDIA_LEVEL_SYSTEM: LevelSystem = {
  id: INDIA_LEVEL_SYSTEM_ID,
  countryCode: INDIA_COUNTRY_CODE,
  levelNoun: 'Class',
  levels: Array.from({ length: 12 }, (_, i) => ({
    id: indiaClassLevelId(i + 1),
    label: `Class ${i + 1}`,
    order: i + 1,
    stage: indiaStageForClass(i + 1),
  })),
};

/** An academic session such as "2024-25". The second year must follow the first. */
export const academicSessionSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, 'must look like "2024-25"')
  .refine((s) => (Number(s.slice(0, 4)) + 1) % 100 === Number(s.slice(5, 7)), {
    message: 'the second year must follow the first, e.g. "2024-25"',
  });

export const indiaAuthorityKindSchema = z.enum([
  'national-council',
  'state-council',
  'state-textbook-corporation',
  'board',
  'other',
]);

/** The India-specific extension a catalogue entry carries under `regional.IN`. */
export const indiaTextbookDetailsSchema = z.object({
  authorityKind: indiaAuthorityKindSchema,
  academicSession: academicSessionSchema.optional(),
  reprintYear: z.number().int().min(1950).max(2100).optional(),
  /** The book code printed on the book, if any. */
  bookCode: z.string().min(1).max(40).optional(),
  part: z
    .object({ number: z.number().int().min(1), of: z.number().int().min(1) })
    .refine((p) => p.number <= p.of, { message: 'the part number must not exceed the part count' })
    .optional(),
});
export type IndiaTextbookDetails = z.infer<typeof indiaTextbookDetailsSchema>;
