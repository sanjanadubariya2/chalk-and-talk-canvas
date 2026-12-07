/**
 * Shared PDF page rasteriser for `curriculum/pdf-page` elements (A5-T3).
 *
 * One instance per canvas (or per app). It keeps:
 * - a few open PDF documents, parsed by pdf.js in a Web Worker (A5-T0 `loadBrowserPdfJs`), with
 *   bytes fetched by range on demand from the asset URL;
 * - a byte-budgeted LRU cache of page bitmaps (A5-T0 `RenderCache`), keyed by asset, page and a
 *   quantised scale, so small zoom changes reuse a render;
 * - a bounded queue of render jobs. A job is shared by every element that wants the same bitmap
 *   and is cancelled when none of them wants it any more (their `RenderContext.signal` aborted).
 *
 * Every render is capped at `maxPixels`, and every embedded image at 50 MP (A5-T0 loader).
 */
import {
  createPdfLoader,
  DEFAULT_MAX_PIXELS,
  loadBrowserPdfJs,
  offscreenSurfaceFactory,
  PdfLoadError,
  type PdfDocumentHandle,
  type PdfLoader,
  type SurfaceFactory,
} from '../pdf/loader';
import { bitmapBytes, quantiseRenderScale, RenderCache, renderCacheKey } from '../pdf/renderCache';

export interface PageBitmap<C> {
  readonly canvas: C;
  /** Pixels. */
  readonly width: number;
  readonly height: number;
  /** The pdf.js scale used (pixels per PDF point). Lower than requested if `maxPixels` capped it. */
  readonly scale: number;
}

/** Why a page cannot be drawn. */
export type PdfPageFailure =
  /** The asset is missing, deleted or not ours, or its URL was rejected. */
  | 'missing'
  /** The file could not be parsed or rendered (damaged, password-protected). */
  | 'unreadable'
  /** The PDF has fewer pages than the element asks for. */
  | 'no-such-page';

export type PageLookup<C> =
  | { readonly status: 'ready'; readonly bitmap: PageBitmap<C> }
  /** `fallback` is a cached render of the same page at another scale, to draw meanwhile. */
  | { readonly status: 'loading'; readonly fallback: PageBitmap<C> | undefined }
  | { readonly status: 'failed'; readonly reason: PdfPageFailure };

export interface PageRequest {
  /** Resolves the asset URL: pass `RenderContext.assetUrl`. `null` means missing or rejected. */
  readonly resolveUrl: (assetId: string) => Promise<string | null>;
  /** The caller's interest; pass `RenderContext.signal`. */
  readonly signal: AbortSignal;
  /** Called once the bitmap or a failure is available; pass `() => ctx.invalidate()`. */
  readonly onSettled: () => void;
}

export interface PdfRasteriserOptions<C> {
  /** Returns a pdf.js loader. Browser default: pdf.js with parsing in a module Worker. */
  readonly loader: () => Promise<PdfLoader>;
  readonly createSurface: SurfaceFactory<C>;
  /** Releases a bitmap's memory when it leaves the cache. */
  readonly release?: (canvas: C) => void;
  /** Bitmap cache budget in bytes. Default 192 MiB. */
  readonly cacheBytes?: number;
  /** Pixel cap for one page render. Default 4096 × 4096. */
  readonly maxPixels?: number;
  /** Open documents kept for reuse. Default 4. */
  readonly maxOpenDocuments?: number;
  /** Renders running at once. Default 2. */
  readonly maxConcurrentRenders?: number;
  /** Defers cancelling a job nobody wants, so a re-render can pick it up. Default `setTimeout(fn, 0)`. */
  readonly defer?: (fn: () => void) => void;
}

export const DEFAULT_PDF_CACHE_BYTES = 192 * 1024 * 1024;

interface Subscriber {
  readonly signal: AbortSignal;
  readonly onSettled: () => void;
}

interface Job {
  readonly key: string;
  readonly assetId: string;
  readonly pageNumber: number;
  readonly scale: number;
  readonly resolveUrl: (assetId: string) => Promise<string | null>;
  readonly controller: AbortController;
  readonly subscribers: Set<Subscriber>;
}

interface OpenDocument {
  readonly promise: Promise<PdfDocumentHandle>;
  users: number;
}

class AssetMissingError extends Error {
  constructor() {
    super('The asset is not available');
    this.name = 'AssetMissingError';
  }
}

const isAbort = (err: unknown): boolean => {
  const name = (err as { name?: unknown } | null)?.name;
  return name === 'AbortError' || name === 'RenderingCancelledException';
};

/** pdf.js reports an HTTP 404 (missing, deleted or foreign asset: API §5) as a response error. */
const isNotFound = (err: unknown): boolean => {
  const cause = err instanceof PdfLoadError ? err.cause : err;
  const c = cause as { name?: unknown; status?: unknown; missing?: unknown } | null;
  return c?.name === 'MissingPDFException' || c?.status === 404 || c?.missing === true;
};

export class PdfPageRasteriser<C> {
  private readonly cache: RenderCache<PageBitmap<C>>;
  private readonly docs = new Map<string, OpenDocument>();
  private readonly failures = new Map<string, PdfPageFailure>();
  private readonly jobs = new Map<string, Job>();
  private readonly queue: Job[] = [];
  private running = 0;
  private disposed = false;
  private readonly maxPixels: number;
  private readonly maxOpenDocuments: number;
  private readonly maxConcurrent: number;
  private readonly defer: (fn: () => void) => void;

  constructor(private readonly options: PdfRasteriserOptions<C>) {
    this.cache = new RenderCache<PageBitmap<C>>({
      budgetBytes: options.cacheBytes ?? DEFAULT_PDF_CACHE_BYTES,
      onEvict: (_key, bitmap) => options.release?.(bitmap.canvas),
    });
    this.maxPixels = options.maxPixels ?? DEFAULT_MAX_PIXELS;
    this.maxOpenDocuments = Math.max(1, options.maxOpenDocuments ?? 4);
    this.maxConcurrent = Math.max(1, options.maxConcurrentRenders ?? 2);
    this.defer = options.defer ?? ((fn) => void setTimeout(fn, 0));
  }

  /** Bytes held by cached bitmaps. Never more than the configured budget. */
  get cachedBytes(): number {
    return this.cache.bytesUsed;
  }

  /** Jobs waiting or running. For tests and diagnostics. */
  get pendingJobs(): number {
    return this.jobs.size;
  }

  /**
   * Returns what to draw now for `pageNumber` of `assetId` at `scale` pixels per PDF point, and
   * starts rendering when needed. Synchronous, so it can be called from `render`.
   */
  request(assetId: string, pageNumber: number, scale: number, request: PageRequest): PageLookup<C> {
    const failure = this.failures.get(assetId) ?? this.failures.get(pageKey(assetId, pageNumber));
    if (failure) return { status: 'failed', reason: failure };

    const q = quantiseRenderScale(scale);
    const key = renderCacheKey(assetId, pageNumber, q);
    const hit = this.cache.get(key);
    if (hit) return { status: 'ready', bitmap: hit };

    if (!this.disposed && !request.signal.aborted) {
      this.subscribe(key, assetId, pageNumber, q, request);
    }
    return { status: 'loading', fallback: this.fallback(assetId, pageNumber) };
  }

  /** Forgets everything about an asset (after it was deleted or replaced), so it loads again. */
  forget(assetId: string): void {
    this.failures.delete(assetId);
    for (const k of [...this.failures.keys()]) {
      if (k.startsWith(`${assetId}#`)) this.failures.delete(k);
    }
    this.cache.deleteByPrefix(`${assetId}#`);
    const doc = this.docs.get(assetId);
    if (doc && doc.users === 0) this.closeDocument(assetId, doc);
  }

  /** Cancels every job, releases every bitmap and closes every document. */
  dispose(): void {
    this.disposed = true;
    for (const job of this.jobs.values()) job.controller.abort();
    this.jobs.clear();
    this.queue.length = 0;
    this.cache.clear();
    for (const [assetId, doc] of [...this.docs]) this.closeDocument(assetId, doc);
  }

  private subscribe(
    key: string,
    assetId: string,
    pageNumber: number,
    scale: number,
    request: PageRequest,
  ): void {
    let job = this.jobs.get(key);
    if (!job) {
      job = {
        key,
        assetId,
        pageNumber,
        scale,
        resolveUrl: request.resolveUrl,
        controller: new AbortController(),
        subscribers: new Set(),
      };
      this.jobs.set(key, job);
      this.queue.push(job);
    }
    const subscriber: Subscriber = { signal: request.signal, onSettled: request.onSettled };
    job.subscribers.add(subscriber);
    const owner = job;
    request.signal.addEventListener(
      'abort',
      () => {
        owner.subscribers.delete(subscriber);
        if (owner.subscribers.size === 0) this.defer(() => this.cancelIfUnwanted(owner));
      },
      { once: true },
    );
    this.pump();
  }

  private cancelIfUnwanted(job: Job): void {
    if (job.subscribers.size > 0 || this.jobs.get(job.key) !== job) return;
    job.controller.abort();
    this.jobs.delete(job.key);
    const i = this.queue.indexOf(job);
    if (i >= 0) this.queue.splice(i, 1);
  }

  private pump(): void {
    while (this.running < this.maxConcurrent) {
      const job = this.queue.shift();
      if (!job) return;
      if (job.controller.signal.aborted) continue;
      this.running++;
      void this.run(job).finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  private async run(job: Job): Promise<void> {
    const signal = job.controller.signal;
    let doc: OpenDocument | undefined;
    try {
      doc = this.openDocument(job.assetId, job.resolveUrl);
      doc.users++;
      const handle = await doc.promise;
      signal.throwIfAborted();
      if (job.pageNumber > handle.info.pageCount) {
        this.failures.set(pageKey(job.assetId, job.pageNumber), 'no-such-page');
      } else {
        const page = await handle.renderPage(job.pageNumber, job.scale, {
          createSurface: this.options.createSurface,
          maxPixels: this.maxPixels,
          signal,
        });
        if (signal.aborted || this.disposed) {
          this.options.release?.(page.canvas);
          return;
        }
        const bitmap: PageBitmap<C> = {
          canvas: page.canvas,
          width: page.width,
          height: page.height,
          scale: page.scale,
        };
        this.cache.set(job.key, bitmap, bitmapBytes(page.width, page.height));
      }
    } catch (err) {
      if (signal.aborted || this.disposed || isAbort(err)) return;
      if (err instanceof AssetMissingError || isNotFound(err)) {
        this.failures.set(job.assetId, 'missing');
      } else if (err instanceof PdfLoadError) {
        this.failures.set(job.assetId, 'unreadable');
      } else {
        this.failures.set(pageKey(job.assetId, job.pageNumber), 'unreadable');
      }
    } finally {
      if (doc) doc.users--;
      if (this.jobs.get(job.key) === job) this.jobs.delete(job.key);
    }
    for (const s of job.subscribers) if (!s.signal.aborted) s.onSettled();
  }

  private openDocument(
    assetId: string,
    resolveUrl: (assetId: string) => Promise<string | null>,
  ): OpenDocument {
    const existing = this.docs.get(assetId);
    if (existing) {
      // Most recently used last.
      this.docs.delete(assetId);
      this.docs.set(assetId, existing);
      return existing;
    }
    const promise = (async () => {
      const url = await resolveUrl(assetId);
      if (url === null) throw new AssetMissingError();
      const loader = await this.options.loader();
      return loader.load({ url });
    })();
    const entry: OpenDocument = { promise, users: 0 };
    this.docs.set(assetId, entry);
    promise.catch(() => {
      if (this.docs.get(assetId) === entry) this.docs.delete(assetId);
    });
    this.trimDocuments(assetId);
    return entry;
  }

  /** Closes idle documents, least recently used first, keeping `keep` (just opened). */
  private trimDocuments(keep: string): void {
    for (const [assetId, doc] of [...this.docs]) {
      if (this.docs.size <= this.maxOpenDocuments) return;
      if (assetId !== keep && doc.users === 0) this.closeDocument(assetId, doc);
    }
  }

  private closeDocument(assetId: string, doc: OpenDocument): void {
    if (this.docs.get(assetId) === doc) this.docs.delete(assetId);
    doc.promise.then(
      (handle) => handle.destroy(),
      () => undefined,
    );
  }

  /** The largest cached render of the page at any scale. */
  private fallback(assetId: string, pageNumber: number): PageBitmap<C> | undefined {
    const prefix = `${assetId}#${pageNumber}@`;
    let best: PageBitmap<C> | undefined;
    for (const key of this.cache.keys()) {
      if (!key.startsWith(prefix)) continue;
      const b = this.cache.get(key);
      if (b && (!best || b.width > best.width)) best = b;
    }
    return best;
  }
}

const pageKey = (assetId: string, pageNumber: number): string => `${assetId}#${pageNumber}`;

/**
 * The browser rasteriser: pdf.js parses in a module Web Worker (`loadBrowserPdfJs`, A5-T0), and
 * pages render into `OffscreenCanvas` bitmaps that are released on eviction.
 *
 * UNVERIFIED in a real browser until the curriculum Playwright spec runs (`BROWSER_PDF_WORKER_STATUS`).
 */
export function createBrowserPdfRasteriser(
  options: Partial<
    Omit<PdfRasteriserOptions<OffscreenCanvas>, 'loader' | 'createSurface' | 'release'>
  > = {},
): PdfPageRasteriser<OffscreenCanvas> {
  return new PdfPageRasteriser<OffscreenCanvas>({
    ...options,
    loader: async () => createPdfLoader(await loadBrowserPdfJs()),
    createSurface: offscreenSurfaceFactory,
    release: (canvas) => {
      canvas.width = 0;
      canvas.height = 0;
    },
  });
}
