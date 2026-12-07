/**
 * PDF reader foundations on pdf.js (`pdfjs-dist`).
 *
 * - `createPdfLoader(pdfjs)` wraps an already-configured pdf.js module. The
 *   pdf.js module is injected so the same code runs in the browser (worker build)
 *   and in Node tests (legacy build).
 * - `loadBrowserPdfJs()` lazy-loads pdf.js and runs parsing in a module Web
 *   Worker. It is lazy so pdf.js stays out of the shell's initial bundle.
 * - `renderPage` rasterises one page at a requested scale. The pixel count is
 *   capped (`maxPixels`) to stay within memory limits on classroom devices.
 *
 * Nothing here inserts into the canvas. That is A5-T3.
 */
import type * as PdfJs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

type PdfJsModule = typeof PdfJs;

export interface PdfDocumentInfo {
  pageCount: number;
  title: string | undefined;
  author: string | undefined;
  subject: string | undefined;
  /** The PDF format version, e.g. "1.7". */
  pdfFormatVersion: string | undefined;
}

export interface PdfPageSize {
  pageNumber: number;
  /** In PDF points, after the page's own rotation is applied. */
  width: number;
  height: number;
}

/** A drawing surface the renderer can paint into. */
export interface RenderSurface<C> {
  canvas: C;
  context: CanvasRenderingContext2D;
}

/** Creates a surface of the given pixel size. Browser default: OffscreenCanvas. */
export type SurfaceFactory<C> = (width: number, height: number) => RenderSurface<C>;

export interface RenderedPage<C> {
  pageNumber: number;
  /** The scale actually used. It may be lower than requested if `maxPixels` capped it. */
  scale: number;
  width: number;
  height: number;
  canvas: C;
}

export interface RenderOptions<C> {
  createSurface: SurfaceFactory<C>;
  /** Pixel cap for one page render. Default: 16,777,216 (4096 × 4096). */
  maxPixels?: number;
  signal?: AbortSignal;
}

export interface PdfDocumentHandle {
  readonly info: PdfDocumentInfo;
  getPageSize(pageNumber: number): Promise<PdfPageSize>;
  renderPage<C>(
    pageNumber: number,
    scale: number,
    options: RenderOptions<C>,
  ): Promise<RenderedPage<C>>;
  destroy(): Promise<void>;
}

export type PdfSource = ArrayBuffer | Uint8Array | { url: string; withCredentials?: boolean };

export class PdfLoadError extends Error {
  constructor(
    message: string,
    public readonly reason: 'invalid-pdf' | 'password-required' | 'unknown',
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'PdfLoadError';
  }
}

export const DEFAULT_MAX_PIXELS = 4096 * 4096;

/**
 * Largest embedded image pdf.js decodes, in pixels. The same 50-megapixel bound the server
 * applies to uploaded images (API §5), so a hostile PDF cannot make pdf.js allocate more.
 */
export const MAX_PDF_IMAGE_PIXELS = 50_000_000;

/** Caps a scale so that the rendered bitmap stays within `maxPixels`. */
export function capScaleForPixels(
  size: { width: number; height: number },
  scale: number,
  maxPixels: number,
): number {
  const pixels = size.width * scale * size.height * scale;
  if (pixels <= maxPixels) return scale;
  return scale * Math.sqrt(maxPixels / pixels);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() !== '' ? v : undefined;
}

export interface PdfLoader {
  load(source: PdfSource): Promise<PdfDocumentHandle>;
}

export function createPdfLoader(pdfjs: PdfJsModule): PdfLoader {
  return {
    async load(source) {
      const params =
        source instanceof ArrayBuffer
          ? { data: new Uint8Array(source.slice(0)) }
          : source instanceof Uint8Array
            ? // pdf.js may transfer (detach) the buffer to the worker, so pass a copy.
              { data: source.slice() }
            : {
                url: source.url,
                withCredentials: source.withCredentials ?? true,
                // Fetch byte ranges on demand (the asset endpoint supports Range) instead of
                // downloading the whole file up front.
                disableAutoFetch: true,
              };

      // Bounded parsing for untrusted files: no XFA forms, and a cap on decoded image size.
      const task = pdfjs.getDocument({
        ...params,
        enableXfa: false,
        maxImageSize: MAX_PDF_IMAGE_PIXELS,
      });
      let doc: PDFDocumentProxy;
      try {
        doc = await task.promise;
      } catch (err) {
        const name = (err as { name?: string } | null)?.name;
        if (name === 'PasswordException') {
          throw new PdfLoadError('This PDF is password-protected', 'password-required', {
            cause: err,
          });
        }
        if (name === 'InvalidPDFException') {
          throw new PdfLoadError('This file is not a valid PDF', 'invalid-pdf', { cause: err });
        }
        throw new PdfLoadError('The PDF could not be opened', 'unknown', { cause: err });
      }

      const meta = await doc.getMetadata().catch(() => null);
      const raw = (meta?.info ?? {}) as Record<string, unknown>;
      const info: PdfDocumentInfo = {
        pageCount: doc.numPages,
        title: str(raw['Title']),
        author: str(raw['Author']),
        subject: str(raw['Subject']),
        pdfFormatVersion: str(raw['PDFFormatVersion']),
      };

      const getPage = async (n: number): Promise<PDFPageProxy> => {
        if (!Number.isInteger(n) || n < 1 || n > doc.numPages) {
          throw new RangeError(`Page ${n} is out of range 1-${doc.numPages}`);
        }
        return doc.getPage(n);
      };

      return {
        info,
        async getPageSize(n) {
          const page = await getPage(n);
          const vp = page.getViewport({ scale: 1 });
          return { pageNumber: n, width: vp.width, height: vp.height };
        },
        async renderPage(n, requestedScale, options) {
          if (!(requestedScale > 0)) throw new RangeError('scale must be > 0');
          options.signal?.throwIfAborted();
          const page = await getPage(n);
          const base = page.getViewport({ scale: 1 });
          const scale = capScaleForPixels(
            base,
            requestedScale,
            options.maxPixels ?? DEFAULT_MAX_PIXELS,
          );
          const viewport = page.getViewport({ scale });
          const width = Math.max(1, Math.floor(viewport.width));
          const height = Math.max(1, Math.floor(viewport.height));
          const surface = options.createSurface(width, height);
          const task = page.render({
            canvas: surface.canvas as unknown as HTMLCanvasElement,
            canvasContext: surface.context,
            viewport,
          });
          const onAbort = () => task.cancel();
          options.signal?.addEventListener('abort', onAbort, { once: true });
          try {
            await task.promise;
          } finally {
            options.signal?.removeEventListener('abort', onAbort);
            page.cleanup();
          }
          return { pageNumber: n, scale, width, height, canvas: surface.canvas };
        },
        async destroy() {
          await task.destroy();
        },
      };
    },
  };
}

/** Browser surface factory backed by OffscreenCanvas. */
export function offscreenSurfaceFactory(
  width: number,
  height: number,
): RenderSurface<OffscreenCanvas> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas context is not available');
  return { canvas, context: context as unknown as CanvasRenderingContext2D };
}

/**
 * Verification status of the browser Worker path (`loadBrowserPdfJs`).
 *
 * UNVERIFIED: this path has not run in the real Vite application. Only the Node
 * path (legacy build, no Worker) is covered by tests. Keep this value as
 * 'unverified' until the Playwright specs in `frontend/e2e/specs/curriculum/`
 * pass against the app. Any UI that uses this path must stay behind the
 * `pdfImport` capability flag.
 */
export const BROWSER_PDF_WORKER_STATUS: 'unverified' | 'verified' = 'unverified';

let browserPdfJs: Promise<PdfJsModule> | undefined;

/**
 * UNVERIFIED (see `BROWSER_PDF_WORKER_STATUS`). Lazily imports pdf.js for the
 * browser and points it at a module Web Worker, so parsing happens off the main
 * thread. Vite bundles the worker through the `new URL(..., import.meta.url)`
 * pattern. A failed import is not cached, so a later call can retry.
 */
export function loadBrowserPdfJs(): Promise<PdfJsModule> {
  browserPdfJs ??= import('pdfjs-dist')
    .then((pdfjs) => {
      if (!pdfjs.GlobalWorkerOptions.workerPort) {
        pdfjs.GlobalWorkerOptions.workerPort = new Worker(
          new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url),
          { type: 'module' },
        );
      }
      return pdfjs;
    })
    .catch((err: unknown) => {
      browserPdfJs = undefined;
      throw err;
    });
  return browserPdfJs;
}
