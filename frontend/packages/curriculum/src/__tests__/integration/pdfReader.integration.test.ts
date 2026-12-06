// @vitest-environment node
/**
 * PDF reader integration tests (Node).
 *
 * These combine the real pdf.js loader with page-range selection, layout, the
 * render cache and reader navigation, using PDFs generated in the test with
 * pdf-lib. They do NOT verify the browser Worker path: that is covered by the
 * Playwright specs in frontend/e2e/specs/curriculum/, which are prepared but not
 * yet runnable (see the module README).
 */
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defined } from '../helpers';
import {
  bitmapBytes,
  createPdfLoader,
  createReaderState,
  layoutPages,
  parsePageRange,
  PdfLoadError,
  readerReducer,
  RenderCache,
  renderCacheKey,
  type PdfDocumentHandle,
  type ReaderState,
  type SurfaceFactory,
} from '../../index';

type PdfJs = Parameters<typeof createPdfLoader>[0];
const loader = createPdfLoader(pdfjs as unknown as PdfJs);

const surface: SurfaceFactory<Canvas> = (w, h) => {
  const canvas = createCanvas(w, h);
  return { canvas, context: canvas.getContext('2d') as unknown as CanvasRenderingContext2D };
};

/** A numbered page marker: page N has a black bar N*4 points wide, so renders can be told apart. */
async function generatePdf(
  pageCount: number,
  size: [number, number] = [595, 842],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pageCount; i++) {
    const landscape = i % 10 === 0;
    const page = doc.addPage(landscape ? [size[1], size[0]] : size);
    page.drawRectangle({
      x: 0,
      y: page.getHeight() - 40,
      width: Math.min(i * 4, page.getWidth()),
      height: 40,
      color: rgb(0, 0, 0),
    });
    page.drawText(`Generated page ${i}`, { x: 40, y: 40, size: 18, font });
  }
  return doc.save();
}

/** The width in pixels of the black marker bar along the top row. */
function markerWidth(canvas: Canvas): number {
  const ctx = canvas.getContext('2d');
  const row = ctx.getImageData(0, 2, canvas.width, 1).data;
  let w = 0;
  for (let x = 0; x < canvas.width; x++) {
    const o = x * 4;
    if ((row[o + 3] ?? 0) > 200 && (row[o] ?? 255) < 50) w++;
    else break;
  }
  return w;
}

describe('loading', () => {
  it('loads a generated 30-page document with mixed orientations', async () => {
    const doc = await loader.load(await generatePdf(30));
    try {
      expect(doc.info.pageCount).toBe(30);
      expect(await doc.getPageSize(1)).toMatchObject({ width: 595, height: 842 });
      expect(await doc.getPageSize(10)).toMatchObject({ width: 842, height: 595 });
    } finally {
      await doc.destroy();
    }
  });

  it('loads from an ArrayBuffer as well as a Uint8Array', async () => {
    const bytes = await generatePdf(2);
    const doc = await loader.load(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    );
    try {
      expect(doc.info.pageCount).toBe(2);
    } finally {
      await doc.destroy();
    }
  });
});

describe('selection → layout → render', () => {
  let doc: PdfDocumentHandle;
  beforeAll(async () => {
    doc = await loader.load(await generatePdf(30));
  });
  afterAll(async () => {
    await doc.destroy();
  });

  it('renders exactly the selected pages and lays them out using their real sizes', async () => {
    const selection = parsePageRange('1-3, 10, 29-', doc.info.pageCount);
    if (!selection.ok) throw new Error(selection.error);
    expect(selection.pages).toEqual([1, 2, 3, 10, 29, 30]);

    const sizes = await Promise.all(selection.pages.map((p) => doc.getPageSize(p)));
    const { placements } = layoutPages(sizes, {
      arrangement: 'grid',
      columns: 3,
      targetWidth: 600,
      gap: 20,
    });
    expect(placements.map((p) => p.pageNumber)).toEqual(selection.pages);
    // Page 10 is landscape, so at the same width it is shorter.
    const p10 = defined(placements.find((p) => p.pageNumber === 10));
    expect(p10.width).toBe(600);
    expect(p10.height).toBeLessThan(600);

    for (const pageNumber of selection.pages) {
      const r = await doc.renderPage(pageNumber, 1, { createSurface: surface });
      // The marker bar identifies which page was actually rendered.
      expect(markerWidth(r.canvas)).toBeGreaterThanOrEqual(pageNumber * 4 - 2);
      expect(markerWidth(r.canvas)).toBeLessThanOrEqual(pageNumber * 4 + 2);
    }
  });

  it('renders at higher scale with proportionally more pixels', async () => {
    const r1 = await doc.renderPage(5, 1, { createSurface: surface });
    const r2 = await doc.renderPage(5, 2, { createSurface: surface });
    expect(r2.width).toBe(r1.width * 2);
    expect(markerWidth(r2.canvas)).toBeCloseTo(markerWidth(r1.canvas) * 2, -1);
  });
});

describe('reader navigation drives rendering', () => {
  it('renders the page the reader state points to, through the cache', async () => {
    const doc = await loader.load(await generatePdf(12));
    const cache = new RenderCache<Canvas>({ budgetBytes: 50 * 1024 * 1024 });
    let renders = 0;
    const show = async (state: ReaderState) => {
      const key = renderCacheKey('doc', state.page, state.scale);
      const hit = cache.get(key);
      if (hit) return hit;
      renders++;
      const r = await doc.renderPage(state.page, state.scale, { createSurface: surface });
      cache.set(key, r.canvas, bitmapBytes(r.width, r.height));
      return r.canvas;
    };
    try {
      let s = createReaderState(doc.info.pageCount);
      expect(markerWidth(await show(s))).toBeCloseTo(4, -1);
      s = readerReducer(s, { type: 'goto', page: 7 });
      expect(markerWidth(await show(s))).toBeCloseTo(28, -1);
      s = readerReducer(s, { type: 'next' });
      await show(s);
      s = readerReducer(s, { type: 'previous' });
      await show(s); // page 7 again: a cache hit
      s = readerReducer(s, { type: 'last' });
      expect(s.page).toBe(12);
      await show(s);
      expect(renders).toBe(4);
    } finally {
      await doc.destroy();
    }
  });
});

describe('errors', () => {
  it('rejects non-PDF and empty input with PdfLoadError', async () => {
    await expect(
      loader.load(new TextEncoder().encode('plain text, not a PDF')),
    ).rejects.toBeInstanceOf(PdfLoadError);
    await expect(loader.load(new Uint8Array())).rejects.toBeInstanceOf(PdfLoadError);
  });

  it('rejects a PDF header with no body', async () => {
    await expect(loader.load(new TextEncoder().encode('%PDF-1.7\n%%EOF\n'))).rejects.toBeInstanceOf(
      PdfLoadError,
    );
  });

  it('rejects out-of-range pages and invalid scales without breaking the document', async () => {
    const doc = await loader.load(await generatePdf(3));
    try {
      await expect(doc.renderPage(4, 1, { createSurface: surface })).rejects.toThrow(RangeError);
      await expect(doc.renderPage(1, 0, { createSurface: surface })).rejects.toThrow(RangeError);
      // The document still works afterwards.
      const r = await doc.renderPage(3, 0.5, { createSurface: surface });
      expect(r.pageNumber).toBe(3);
    } finally {
      await doc.destroy();
    }
  });
});

describe('large documents', () => {
  it('loads a 300-page document and renders the first, middle and last pages', async () => {
    const doc = await loader.load(await generatePdf(300));
    try {
      expect(doc.info.pageCount).toBe(300);
      for (const p of [1, 150, 300]) {
        const r = await doc.renderPage(p, 0.25, { createSurface: surface });
        expect(r.pageNumber).toBe(p);
      }
    } finally {
      await doc.destroy();
    }
  }, 60_000);

  it('keeps the render cache within budget while paging through every page', async () => {
    const doc = await loader.load(await generatePdf(120));
    const budget = 2 * 1024 * 1024; // about 16 thumbnail-sized A4 renders
    const cache = new RenderCache<Canvas>({ budgetBytes: budget });
    try {
      let s = createReaderState(doc.info.pageCount);
      s = readerReducer(s, { type: 'set-scale', scale: 0.5 });
      for (let i = 0; i < doc.info.pageCount; i++) {
        const r = await doc.renderPage(s.page, s.scale, { createSurface: surface });
        cache.set(renderCacheKey('big', s.page, s.scale), r.canvas, bitmapBytes(r.width, r.height));
        expect(cache.bytesUsed).toBeLessThanOrEqual(budget);
        s = readerReducer(s, { type: 'next' });
      }
      expect(cache.size).toBeGreaterThan(0);
      expect(cache.size).toBeLessThan(doc.info.pageCount);
      expect(cache.has(renderCacheKey('big', 120, 0.5))).toBe(true); // most recent survives
      expect(cache.has(renderCacheKey('big', 1, 0.5))).toBe(false); // oldest was evicted
    } finally {
      await doc.destroy();
    }
  }, 60_000);

  it('caps the pixel count of a maximum-size page', async () => {
    const doc = await loader.load(await generatePdf(1, [14400, 14400])); // the largest page size PDF allows
    try {
      const r = await doc.renderPage(1, 1, { createSurface: surface, maxPixels: 2048 * 2048 });
      expect(r.width * r.height).toBeLessThanOrEqual(2048 * 2048);
      expect(r.scale).toBeLessThan(1);
    } finally {
      await doc.destroy();
    }
  }, 30_000);
});
