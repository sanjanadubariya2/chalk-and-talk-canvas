/**
 * PDF import (A5-T3): an uploaded PDF asset becomes one `curriculum/pdf-page` element per selected
 * page, laid out in a vertical column, as one insert batch.
 *
 * The page sizes are read from the file the teacher just uploaded (its bytes are still in hand), so
 * the import needs no URL. pdf.js parses in a Web Worker in the browser (A5-T0 loader) with the
 * same bounds as the reader: no XFA, a 50 MP cap on embedded images, and at most
 * `MAX_PDF_IMPORT_PAGES` pages per import.
 */
import type { Vec2 } from '@cat/contracts';
import type { ImportedAsset } from '../import/importer';
import { layoutPages } from '../pdf/layout';
import type { PdfLoader, PdfPageSize, PdfSource } from '../pdf/loader';
import { parsePageRange } from '../pdf/pageRange';
import {
  buildInsertBatch,
  DocumentImportError,
  type ElementDraft,
  type InsertOperation,
  type InsertTarget,
} from './insertBatch';
import {
  PDF_PAGE_TYPE,
  PDF_PAGE_VERSION,
  pdfPageDataSchema,
  WORLD_UNITS_PER_POINT,
  type PdfPageData,
} from './pdfPageData';

/** The most pages one import inserts. Choose a page range for longer documents. */
export const MAX_PDF_IMPORT_PAGES = 100;

/** The default gap between imported pages, in world units. */
export const DEFAULT_PDF_PAGE_GAP = 32;

export interface PdfLayoutOptions {
  /** The top-left corner of the column, in world units. Default (0, 0). */
  readonly origin?: Vec2;
  /** The gap between pages, in world units. Default `DEFAULT_PDF_PAGE_GAP`. */
  readonly gap?: number;
  /**
   * Scale every page to this width, in world units, keeping its aspect ratio. Default: the page's
   * printed size (1 pt = 4/3 world units, so A4 is about 794 × 1123).
   */
  readonly targetWidth?: number;
}

/**
 * Builds the insert batch for pages whose sizes are known. Pure; throws `DocumentImportError`
 * when the selection is empty or too long, or the batch breaks `LIMITS`.
 */
export function buildPdfPageInserts(
  target: InsertTarget,
  assetId: string,
  pages: readonly PdfPageSize[],
  layout: PdfLayoutOptions = {},
): InsertOperation[] {
  if (pages.length === 0) {
    throw new DocumentImportError('invalid-page-selection', 'Choose at least one page.');
  }
  if (pages.length > MAX_PDF_IMPORT_PAGES) {
    throw new DocumentImportError(
      'too-many-pages',
      `Import at most ${MAX_PDF_IMPORT_PAGES} pages at a time. Choose a page range.`,
    );
  }
  const { placements } = layoutPages(pages, {
    arrangement: 'vertical',
    gap: layout.gap ?? DEFAULT_PDF_PAGE_GAP,
    ...(layout.origin ? { origin: layout.origin } : {}),
    ...(layout.targetWidth !== undefined
      ? { targetWidth: layout.targetWidth }
      : { scale: WORLD_UNITS_PER_POINT }),
  });

  const drafts = placements.map((placement, i): ElementDraft => {
    const page = pages[i];
    const parsed = pdfPageDataSchema.safeParse({
      assetId,
      pageNumber: placement.pageNumber,
      pageSize: { width: page?.width, height: page?.height },
    } satisfies Record<keyof PdfPageData, unknown>);
    if (!parsed.success) {
      throw new DocumentImportError(
        'invalid-element',
        `Page ${placement.pageNumber} cannot be imported: ${parsed.error.issues[0]?.message ?? 'invalid'}`,
      );
    }
    return {
      type: 'custom',
      customType: PDF_PAGE_TYPE,
      customVersion: PDF_PAGE_VERSION,
      x: placement.x,
      y: placement.y,
      width: placement.width,
      height: placement.height,
      rotation: 0,
      opacity: 1,
      locked: false,
      data: parsed.data,
    };
  });
  return buildInsertBatch(target, drafts);
}

export interface ImportPdfAssetInput extends InsertTarget, PdfLayoutOptions {
  /** The asset `POST /assets` returned for the file. */
  readonly asset: Pick<ImportedAsset, 'id' | 'kind' | 'pageCount'> & {
    readonly status?: 'PENDING' | 'READY' | 'FAILED';
  };
  /**
   * The uploaded file's bytes, or `{ url }` of the asset's owner-checked content endpoint for a
   * PDF that is already on the server (`importAssetIntoBoard`).
   */
  readonly bytes: PdfSource;
  /** pdf.js loader. In the browser: `createPdfLoader(await loadBrowserPdfJs())` (Worker). */
  readonly loader: PdfLoader;
  /** Pages to import: a range such as `"1-3, 5"`, page numbers, or all pages (the default). */
  readonly pages?: string | readonly number[];
  readonly signal?: AbortSignal;
}

/**
 * Reads the selected pages' sizes from the uploaded PDF and returns the insert batch.
 * Throws `DocumentImportError` for a wrong or unfinished asset, a bad selection or a batch over
 * `LIMITS`, and `PdfLoadError` when the file cannot be parsed.
 */
export async function importPdfAsset(input: ImportPdfAssetInput): Promise<InsertOperation[]> {
  const { asset } = input;
  if (asset.kind !== 'PDF') {
    throw new DocumentImportError('wrong-asset-kind', 'This file is not a PDF.');
  }
  if (asset.status !== undefined && asset.status !== 'READY') {
    throw new DocumentImportError('asset-not-ready', 'The PDF is still being processed.');
  }
  input.signal?.throwIfAborted();

  const doc = await input.loader.load(input.bytes);
  try {
    const pageCount = doc.info.pageCount;
    if (asset.pageCount !== null && asset.pageCount !== pageCount) {
      throw new DocumentImportError(
        'page-count-mismatch',
        'The uploaded file does not match this PDF. Upload it again.',
      );
    }
    const selected = selectPages(input.pages, pageCount);
    const sizes: PdfPageSize[] = [];
    for (const n of selected) {
      input.signal?.throwIfAborted();
      sizes.push(await doc.getPageSize(n));
    }
    input.signal?.throwIfAborted();
    return buildPdfPageInserts(input, asset.id, sizes, input);
  } finally {
    await doc.destroy();
  }
}

function selectPages(pages: string | readonly number[] | undefined, pageCount: number): number[] {
  if (pages === undefined) {
    if (pageCount > MAX_PDF_IMPORT_PAGES) {
      throw new DocumentImportError(
        'too-many-pages',
        `This PDF has ${pageCount} pages. Import at most ${MAX_PDF_IMPORT_PAGES} at a time: choose a page range.`,
      );
    }
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  }
  if (typeof pages === 'string') {
    const parsed = parsePageRange(pages, pageCount);
    if (!parsed.ok) throw new DocumentImportError('invalid-page-selection', parsed.error);
    return parsed.pages;
  }
  for (const n of pages) {
    if (!Number.isInteger(n) || n < 1 || n > pageCount) {
      throw new DocumentImportError(
        'invalid-page-selection',
        `Page ${String(n)} is not in this PDF (1-${pageCount}).`,
      );
    }
  }
  return [...pages];
}
