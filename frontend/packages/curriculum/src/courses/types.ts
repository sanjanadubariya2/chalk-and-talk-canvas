/**
 * Curriculum API types (API contract §7), checked on every response.
 *
 * Package-local until `@cat/api-client` exports the generated types for the curriculum endpoints
 * (A3-T5 regenerates `openapi.json`; CR-A5-8). A response the contract does not describe is an
 * `UNEXPECTED_RESPONSE` error, never guessed at.
 */
import { z } from 'zod';

const id = z.string().min(1);
const timestamp = z.string().min(1);

/**
 * Field limits the forms enforce before sending, as confirmed in API §7 (A3-T5, CR-A5-12 review).
 * The server validates again.
 */
export const CURRICULUM_LIMITS = {
  titleMax: 200,
  descriptionMax: 10_000,
  subjectMax: 100,
  gradeLevelMax: 50,
  longTextMax: 10_000,
  durationMaxMinutes: 600,
} as const;

export const courseSchema = z.object({
  id,
  title: z.string(),
  description: z.string(),
  subject: z.string().nullable(),
  gradeLevel: z.string().nullable(),
  unitCount: z.number().int().min(0),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type Course = z.infer<typeof courseSchema>;

export const lessonSummarySchema = z.object({
  id,
  title: z.string(),
  position: z.number(),
  boardId: z.string().nullable(),
  durationMinutes: z.number().int().nullable(),
});
export type LessonSummary = z.infer<typeof lessonSummarySchema>;

export const unitSchema = z.object({
  id,
  courseId: id,
  title: z.string(),
  position: z.number(),
  lessons: z.array(lessonSummarySchema),
});
export type Unit = z.infer<typeof unitSchema>;

/** `GET /courses/{id}/outline`: the course with its units and lesson summaries, in order. */
export const courseOutlineSchema = courseSchema.extend({ units: z.array(unitSchema) });
export type CourseOutline = z.infer<typeof courseOutlineSchema>;

export const lessonResourceSchema = z.object({
  id,
  assetId: id,
  label: z.string(),
  position: z.number(),
  asset: z
    .object({ id, kind: z.string(), mimeType: z.string(), originalFilename: z.string() })
    .loose(),
});
export type LessonResource = z.infer<typeof lessonResourceSchema>;

export const lessonSchema = lessonSummarySchema.extend({
  unitId: id,
  objectives: z.string(),
  notes: z.string(),
  resources: z.array(lessonResourceSchema),
});
export type Lesson = z.infer<typeof lessonSchema>;

/** The part of `Board` (API §4) the curriculum module uses. */
export const boardRefSchema = z.object({ id, title: z.string() }).loose();
export type BoardRef = z.infer<typeof boardRefSchema>;

export const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number().int().min(0),
    size: z.number().int().min(1),
    totalItems: z.number().int().min(0),
  });
export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
}

export interface CourseInput {
  title: string;
  description: string;
  subject: string | null;
  gradeLevel: string | null;
}

export interface LessonPatch {
  title?: string;
  objectives?: string;
  notes?: string;
  durationMinutes?: number | null;
}
