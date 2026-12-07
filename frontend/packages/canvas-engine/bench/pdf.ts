// PDF-page scene for the performance harness (performance.md §2, "PDF pages"): four documents of
// ten pages each, drawn by a `zoomDependent` plugin element with the same pattern as the
// curriculum `pdf-page` element (A5-T3). `render` is synchronous, draws the best bitmap the
// rasteriser has (or a loading frame), and asks for a bitmap at `zoom × resolution`; the
// rasteriser renders asynchronously, two jobs at a time in request order, caches bitmaps by scale
// and calls `invalidate()` when one is ready.
//
// Stand-in, labelled as such: the canvas engine cannot depend on `@cat/curriculum` (module
// boundaries), so pages are drawn with canvas 2D (text lines and rules at the page scale), not
// pdf.js. The renderer side (render calls, chunk rebuilds, texture uploads, request order) is the
// real one; the rasterisation cost is representative, not pdf.js's.
import { generateNKeysBetween } from 'fractional-indexing';
import type { CanvasDocument, CustomElement, Element } from '../src/index';
import type { CustomElementDefinition, RenderContext } from '../src/view/index';
import { seededRandom } from '../src/perf/scenes';

const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
/** US Letter in PDF points, drawn at one world unit per point. */
export const PDF_PAGE_SIZE = { width: 612, height: 792 };
const GAP = 40;
export const PDF_DOCS = 4;
export const PDF_PAGES_PER_DOC = 10;
/** Pixel cap per page render, as the curriculum rasteriser (4096 × 4096). */
const MAX_PIXELS = 4096 * 4096;
const MAX_CONCURRENT = 2;
const CACHE_BYTES = 192 * 1024 * 1024;

interface PdfData {
  doc: number;
  page: number;
}

interface Bitmap {
  canvas: OffscreenCanvas;
  scale: number;
  bytes: number;
}

interface Job {
  key: string;
  doc: number;
  page: number;
  scale: number;
  wanted: Set<AbortSignal>;
  listeners: Set<() => void>;
  cancelled: boolean;
}

/** A small stand-in for `PdfPageRasteriser`: FIFO jobs, two at a time, a byte-budgeted cache. */
export class BenchRasteriser {
  private readonly cache = new Map<string, Bitmap>();
  private bytes = 0;
  private readonly jobs = new Map<string, Job>();
  private readonly queue: Job[] = [];
  private running = 0;
  /** Page renders done so far. */
  rendered = 0;
  /** `doc#page` of every page render, in the order they ran (for the result). */
  readonly order: string[] = [];

  request(
    doc: number,
    page: number,
    scale: number,
    signal: AbortSignal,
    onReady: () => void,
  ): { ready: OffscreenCanvas | null; fallback: OffscreenCanvas | null } {
    const capped = capScale(scale);
    const key = `${String(doc)}#${String(page)}@${capped.toFixed(4)}`;
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return { ready: hit.canvas, fallback: null };
    }
    let job = this.jobs.get(key);
    if (!job) {
      job = {
        key,
        doc,
        page,
        scale: capped,
        wanted: new Set(),
        listeners: new Set(),
        cancelled: false,
      };
      this.jobs.set(key, job);
      this.queue.push(job);
    }
    const j = job;
    j.wanted.add(signal);
    j.listeners.add(onReady);
    signal.addEventListener(
      'abort',
      () => {
        j.wanted.delete(signal);
        j.listeners.delete(onReady);
        // Deferred, so a re-render of the same element can pick the job up again.
        setTimeout(() => {
          if (j.wanted.size === 0 && !j.cancelled) {
            j.cancelled = true;
            this.jobs.delete(j.key);
            const i = this.queue.indexOf(j);
            if (i >= 0) this.queue.splice(i, 1);
          }
        }, 0);
      },
      { once: true },
    );
    this.pump();
    return { ready: null, fallback: this.fallback(doc, page) };
  }

  /** No page render queued or running. */
  idle(): boolean {
    return this.running === 0 && this.queue.every((j) => j.cancelled);
  }

  private pump(): void {
    while (this.running < MAX_CONCURRENT) {
      const job = this.queue.shift();
      if (!job) return;
      if (job.cancelled) continue;
      this.running++;
      // A macrotask per job, like a worker round trip, then the page is drawn on this thread.
      setTimeout(() => {
        this.run(job);
        this.running--;
        this.pump();
      }, 0);
    }
  }

  private run(job: Job): void {
    this.jobs.delete(job.key);
    if (job.cancelled) return;
    this.rendered++;
    this.order.push(`${String(job.doc)}#${String(job.page)}`);
    const canvas = drawPage(job.doc, job.page, job.scale);
    const bytes = canvas.width * canvas.height * 4;
    this.cache.set(job.key, { canvas, scale: job.scale, bytes });
    this.bytes += bytes;
    for (const [key, b] of this.cache) {
      if (this.bytes <= CACHE_BYTES || key === job.key) break;
      this.cache.delete(key);
      this.bytes -= b.bytes;
    }
    for (const notify of job.listeners) notify();
  }

  /** The largest cached render of the page at any scale. */
  private fallback(doc: number, page: number): OffscreenCanvas | null {
    const prefix = `${String(doc)}#${String(page)}@`;
    let best: Bitmap | null = null;
    for (const [key, b] of this.cache) {
      if (key.startsWith(prefix) && (!best || b.scale > best.scale)) best = b;
    }
    return best?.canvas ?? null;
  }
}

function capScale(scale: number): number {
  const pixels = PDF_PAGE_SIZE.width * scale * PDF_PAGE_SIZE.height * scale;
  return pixels <= MAX_PIXELS ? scale : Math.sqrt(MAX_PIXELS / pixels) * scale;
}

/** A page of a text-heavy handout: a heading, 44 lines of text, rules and a figure. */
function drawPage(doc: number, page: number, scale: number): OffscreenCanvas {
  const w = Math.max(1, Math.round(PDF_PAGE_SIZE.width * scale));
  const h = Math.max(1, Math.round(PDF_PAGE_SIZE.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.scale(scale, scale);
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, PDF_PAGE_SIZE.width, PDF_PAGE_SIZE.height);
  g.fillStyle = '#1E3A8A';
  g.font = 'bold 22px sans-serif';
  g.fillText(`Unit ${String(doc + 1)} · page ${String(page)}`, 54, 72);
  const r = seededRandom(doc * 100 + page);
  g.font = '11px serif';
  g.fillStyle = '#1F2937';
  for (let line = 0; line < 44; line++) {
    const words = Array.from(
      { length: 10 + Math.floor(r() * 4) },
      () =>
        'lorem ipsum dolor sit amet consectetur adipiscing elit'.split(' ')[Math.floor(r() * 8)],
    );
    g.fillText(words.join(' '), 54, 110 + line * 14);
  }
  g.strokeStyle = '#94A3B8';
  g.lineWidth = 0.75;
  for (let y = 100; y < 740; y += 70) {
    g.beginPath();
    g.moveTo(54, y);
    g.lineTo(558, y);
    g.stroke();
  }
  g.strokeStyle = '#DC2626';
  g.lineWidth = 1.5;
  g.beginPath();
  for (let i = 0; i <= 120; i++) {
    const x = 360 + i * 1.6;
    const y = 640 - Math.sin(i / 10 + page) * 40;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  return canvas;
}

/** When each element last drew a ready bitmap, and at which zoom (for "sharp" timing). */
export type SharpLog = Map<string, { zoom: number; at: number }>;

export function pdfPlugin(
  rasteriser: BenchRasteriser,
  sharp: SharpLog,
): CustomElementDefinition<PdfData> {
  return {
    customType: 'bench/pdf-page',
    version: 1,
    dataSchema: {
      safeParse: (data: unknown) => ({ success: true as const, data: data as PdfData }),
    },
    zoomDependent: true,
    render(el: CustomElement<PdfData>, ctx: RenderContext) {
      const box = { x: 0, y: 0, width: el.width, height: el.height };
      const scale = (el.width / PDF_PAGE_SIZE.width) * ctx.zoom * ctx.resolution;
      const state = rasteriser.request(el.data.doc, el.data.page, scale, ctx.signal, () =>
        ctx.invalidate(),
      );
      if (state.ready) {
        ctx.bitmap(state.ready, box, { smoothing: true });
        sharp.set(el.id, { zoom: ctx.zoom, at: performance.now() });
      } else if (state.fallback) {
        ctx.bitmap(state.fallback, box, { smoothing: true });
      } else {
        ctx.rect(box, {
          fill: { color: '#FFFFFF' },
          stroke: { color: '#94A3B8', width: 1, screenWidth: true },
        });
        ctx.text(
          `Loading page ${String(el.data.page)}…`,
          { x: el.width / 2, y: el.height / 2 },
          { fontFamily: 'sans', fontSize: 24, color: '#475569', align: 'center' },
        );
      }
    },
  };
}

/** Four documents, one row of ten pages each. */
export function pdfScene(): {
  doc: CanvasDocument;
  pageId: string;
  world: { width: number; height: number };
} {
  let n = 0x100;
  const id = () => `0193a0b2-7c1e-7a10-9a3e-${(n++).toString(16).padStart(12, '0')}`;
  const count = PDF_DOCS * PDF_PAGES_PER_DOC;
  const keys = generateNKeysBetween(null, null, count);
  const elements: Record<string, Element> = {};
  for (let d = 0; d < PDF_DOCS; d++) {
    for (let p = 0; p < PDF_PAGES_PER_DOC; p++) {
      const el: CustomElement = {
        id: id(),
        pageId: PAGE,
        index: keys[d * PDF_PAGES_PER_DOC + p] as string,
        type: 'custom',
        x: p * (PDF_PAGE_SIZE.width + GAP),
        y: d * (PDF_PAGE_SIZE.height + GAP),
        width: PDF_PAGE_SIZE.width,
        height: PDF_PAGE_SIZE.height,
        rotation: 0,
        opacity: 1,
        locked: false,
        customType: 'bench/pdf-page',
        customVersion: 1,
        data: { doc: d, page: p + 1 },
      };
      elements[el.id] = el;
    }
  }
  const at = '2026-01-01T00:00:00.000Z';
  const doc: CanvasDocument = {
    schemaVersion: 1,
    boardId: BOARD,
    pages: {
      [PAGE]: {
        id: PAGE,
        title: '',
        background: { color: '#F8FAFC', pattern: 'none', patternSpacing: 40 },
      },
    },
    pageOrder: [PAGE],
    elements,
    meta: { createdAt: at, updatedAt: at },
  };
  return {
    doc,
    pageId: PAGE,
    world: {
      width: PDF_PAGES_PER_DOC * (PDF_PAGE_SIZE.width + GAP) - GAP,
      height: PDF_DOCS * (PDF_PAGE_SIZE.height + GAP) - GAP,
    },
  };
}
