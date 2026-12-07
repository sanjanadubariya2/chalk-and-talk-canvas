/**
 * `curriculum/pdf-page` element data (A5-T3; schema §4.7, approved for A5-T3).
 *
 * The data names an uploaded PDF asset, one page of it, and that page's size. It holds no URL
 * and nothing else: the renderer gets the bytes only through `RenderContext.assetUrl(assetId)`
 * (plugin-api.md §1.6). The schema is strict, so any other key fails validation.
 */
import { z } from 'zod';

export const PDF_PAGE_TYPE = 'curriculum/pdf-page';
export const PDF_PAGE_VERSION = 1;

/** World units per PDF point: 1 world unit = 1 CSS px = 1/96 in, and 1 pt = 1/72 in. */
export const WORLD_UNITS_PER_POINT = 96 / 72;

/** Largest page side accepted, in PDF points (PDF's own limit is 14,400 pt). */
export const MAX_PDF_PAGE_POINTS = 14_400;

const pagePoints = z.number().positive().max(MAX_PDF_PAGE_POINTS);

export const pdfPageDataSchema = z.strictObject({
  /** The uploaded PDF asset (`POST /assets`, kind `PDF`). */
  assetId: z.uuid(),
  /** 1-based page number in the PDF. */
  pageNumber: z.int().min(1).max(100_000),
  /** The page size in PDF points, after the page's own rotation. */
  pageSize: z.strictObject({ width: pagePoints, height: pagePoints }),
});

export type PdfPageData = z.infer<typeof pdfPageDataSchema>;
