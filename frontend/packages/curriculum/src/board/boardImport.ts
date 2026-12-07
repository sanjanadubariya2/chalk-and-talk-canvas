/**
 * Importing a file into an open board (A5-T2, A5-T3): check → upload → build the insert batch.
 *
 * The shell calls `importFileIntoBoard` from its insert menu, drop and paste handlers and applies
 * the returned operations with `engine.applyOperations(pageId, operations)` (one undo step). This
 * module never touches the engine or the DOM; the shell owns both. PDF pages need the documents
 * plugin (`createDocumentsPlugin`) registered in the engine, which the shell does only while
 * `capabilities.features.pdfImport` is true.
 */
import { PdfLoadError, createPdfLoader, loadBrowserPdfJs, type PdfLoader } from '../pdf/loader';
import { buildImageInsert, IMAGE_VIEWPORT_FILL } from '../canvas/imageImport';
import {
  DocumentImportError,
  type InsertOperation,
  type InsertTarget,
} from '../canvas/insertBatch';
import { importPdfAsset } from '../canvas/pdfImport';
import type { ImportKind, ImportLimits } from '../import/fileType';
import {
  importFile,
  type AssetUploader,
  type ImportEvent,
  type ImportedAsset,
  type ImportOrigin,
} from '../import/importer';

/** `accept` values for the shell's file inputs. The server checks magic bytes again. */
export const BOARD_IMPORT_ACCEPT: Readonly<Record<ImportKind, string>> = {
  image: 'image/png,image/jpeg,image/webp,image/gif',
  pdf: 'application/pdf',
};

/** The visible part of the board in world units, where imported content is placed. */
export interface BoardViewport {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface BoardImportDeps {
  readonly uploader: AssetUploader;
  /** From `capabilities.limits`. */
  readonly limits: ImportLimits;
  /** The open board: its current document, the page to insert on and the engine's id generator. */
  readonly target: InsertTarget;
  readonly viewport?: BoardViewport;
  /**
   * Which kinds this call accepts, for example only `pdf` from the "PDF document" entry. A file
   * of another kind is rejected before upload. Default: both, but `pdf` only with `pdfLoader`.
   */
  readonly accept?: readonly ImportKind[];
  /** pdf.js for reading page sizes. In the browser: `browserPdfLoader`. Without it, PDFs are refused. */
  readonly pdfLoader?: () => Promise<PdfLoader>;
  /** Pages to import from a PDF, for example `"1-3, 5"`. Default: all (at most 100). */
  readonly pages?: string;
  readonly onEvent?: (event: ImportEvent) => void;
  readonly signal?: AbortSignal;
}

export type BoardImportResult =
  | {
      readonly status: 'ready';
      readonly kind: ImportKind;
      readonly filename: string;
      readonly asset: ImportedAsset;
      /** Apply with `engine.applyOperations(target.pageId, operations)`. */
      readonly operations: InsertOperation[];
    }
  | {
      readonly status: 'rejected' | 'failed';
      readonly filename: string;
      readonly code: string | undefined;
      readonly message: string;
    }
  | { readonly status: 'cancelled'; readonly filename: string };

let browserLoader: Promise<PdfLoader> | undefined;

/** pdf.js in a module Worker (see `loadBrowserPdfJs`), loaded on first use and then shared. */
export function browserPdfLoader(): Promise<PdfLoader> {
  browserLoader ??= loadBrowserPdfJs()
    .then(createPdfLoader)
    .catch((err: unknown) => {
      browserLoader = undefined;
      throw err;
    });
  return browserLoader;
}

/** Where a PDF's column of pages goes: inside the viewport, at most `IMAGE_VIEWPORT_FILL` wide. */
function pdfPlacement(viewport: BoardViewport | undefined) {
  if (!viewport) return {};
  const margin = (1 - IMAGE_VIEWPORT_FILL) / 2;
  return {
    origin: { x: viewport.x + viewport.width * margin, y: viewport.y + viewport.height * margin },
    targetWidth: viewport.width * IMAGE_VIEWPORT_FILL,
  };
}

const KIND_LABEL: Readonly<Record<ImportKind, string>> = { image: 'a picture', pdf: 'a PDF' };

/**
 * Imports one picked, dropped or pasted file into the board. Never throws for expected failures;
 * it returns `rejected` (refused before upload), `failed` (upload or placement failed) or
 * `cancelled`. If placement fails after a successful upload, the asset stays on the server unused.
 */
export async function importFileIntoBoard(
  file: Blob & { name?: string },
  origin: ImportOrigin,
  deps: BoardImportDeps,
): Promise<BoardImportResult> {
  const accept = deps.accept ?? (deps.pdfLoader ? ['image', 'pdf'] : ['image']);
  const kindAllowed = (kind: ImportKind) =>
    accept.includes(kind) && (kind !== 'pdf' || !!deps.pdfLoader);

  const outcome = await importFile(file, origin, {
    uploader: deps.uploader,
    limits: deps.limits,
    ...(deps.onEvent ? { onEvent: deps.onEvent } : {}),
    ...(deps.signal ? { signal: deps.signal } : {}),
    allowKind: (kind) => {
      if (kindAllowed(kind)) return null;
      return accept.length === 1 && accept[0]
        ? `Choose ${KIND_LABEL[accept[0]]}.`
        : 'This kind of file cannot be added to the board here.';
    },
  });
  if (outcome.status !== 'uploaded') return outcome;

  const { filename, asset, detected } = outcome;
  try {
    if (detected.kind === 'image') {
      const operations = buildImageInsert({
        ...deps.target,
        asset,
        ...(deps.viewport ? { viewport: deps.viewport } : {}),
      });
      return { status: 'ready', kind: 'image', filename, asset, operations };
    }
    const loader = deps.pdfLoader;
    if (!loader) throw new DocumentImportError('wrong-asset-kind', 'PDFs cannot be added here.');
    const operations = await importPdfAsset({
      ...deps.target,
      ...pdfPlacement(deps.viewport),
      asset,
      bytes: await file.arrayBuffer(),
      loader: await loader(),
      ...(deps.pages !== undefined ? { pages: deps.pages } : {}),
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
    return { status: 'ready', kind: 'pdf', filename, asset, operations };
  } catch (error) {
    if (deps.signal?.aborted) return { status: 'cancelled', filename };
    if (error instanceof DocumentImportError) {
      return { status: 'failed', filename, code: error.code, message: error.message };
    }
    if (error instanceof PdfLoadError) {
      return { status: 'failed', filename, code: 'PDF_UNREADABLE', message: error.message };
    }
    return {
      status: 'failed',
      filename,
      code: undefined,
      message: 'The file was uploaded but could not be placed on the board.',
    };
  }
}
