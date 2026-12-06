// @vitest-environment node
/**
 * Loader test against a PDF generated in the test with pdf-lib. No real textbook is used.
 * Runs pdf.js's legacy build in Node with @napi-rs/canvas as the drawing surface.
 */
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { capScaleForPixels, createPdfLoader, PdfLoadError, type SurfaceFactory } from '../../index';

type PdfJs = Parameters<typeof createPdfLoader>[0];

async function generateFixturePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Generated Fixture PDF');
  doc.setAuthor('Fixture Generator');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // Page 1: A4 portrait with a solid black box in the top-left quarter.
  const p1 = doc.addPage([595, 842]);
  p1.drawRectangle({ x: 0, y: 421, width: 297, height: 421, color: rgb(0, 0, 0) });
  p1.drawText('Fixture page 1', { x: 320, y: 100, size: 24, font });
  // Page 2: landscape.
  doc.addPage([842, 595]).drawText('Fixture page 2', { x: 50, y: 50, size: 24, font });
  // Page 3: small.
  doc.addPage([200, 100]);
  return doc.save();
}

const nodeSurface: SurfaceFactory<Canvas> = (w, h) => {
  const canvas = createCanvas(w, h);
  return { canvas, context: canvas.getContext('2d') as unknown as CanvasRenderingContext2D };
};

describe('PDF loader (pdf.js)', () => {
  let bytes: Uint8Array;
  const loader = createPdfLoader(pdfjs as unknown as PdfJs);

  beforeAll(async () => {
    bytes = await generateFixturePdf();
  });

  it('reads the page count, metadata and page sizes', async () => {
    const doc = await loader.load(bytes);
    try {
      expect(doc.info.pageCount).toBe(3);
      expect(doc.info.title).toBe('Generated Fixture PDF');
      expect(doc.info.author).toBe('Fixture Generator');
      expect(await doc.getPageSize(1)).toEqual({ pageNumber: 1, width: 595, height: 842 });
      expect(await doc.getPageSize(2)).toEqual({ pageNumber: 2, width: 842, height: 595 });
      await expect(doc.getPageSize(4)).rejects.toThrow(RangeError);
      await expect(doc.getPageSize(0)).rejects.toThrow(RangeError);
    } finally {
      await doc.destroy();
    }
  });

  it("does not detach the caller's buffer", async () => {
    const doc = await loader.load(bytes);
    await doc.destroy();
    expect(bytes.byteLength).toBeGreaterThan(0);
  });

  it('rasterises a page at the requested scale', async () => {
    const doc = await loader.load(bytes);
    try {
      const r = await doc.renderPage(1, 0.5, { createSurface: nodeSurface });
      expect(r).toMatchObject({ pageNumber: 1, scale: 0.5, width: 297, height: 421 });
      const ctx = r.canvas.getContext('2d');
      const topLeft = ctx.getImageData(20, 20, 1, 1).data; // inside the black box
      const bottomRight = ctx.getImageData(280, 400, 1, 1).data; // blank page area
      expect([topLeft[0], topLeft[1], topLeft[2]]).toEqual([0, 0, 0]);
      expect(topLeft[3]).toBe(255);
      // The blank area is not painted black: it is white or transparent, depending on the pdf.js background.
      const isOpaqueBlack =
        bottomRight[0] === 0 &&
        bottomRight[1] === 0 &&
        bottomRight[2] === 0 &&
        bottomRight[3] === 255;
      expect(isOpaqueBlack).toBe(false);
    } finally {
      await doc.destroy();
    }
  });

  it('caps the render size to maxPixels', async () => {
    const doc = await loader.load(bytes);
    try {
      const r = await doc.renderPage(2, 4, { createSurface: nodeSurface, maxPixels: 1_000_000 });
      expect(r.width * r.height).toBeLessThanOrEqual(1_000_000);
      expect(r.scale).toBeLessThan(4);
      expect(r.width / r.height).toBeCloseTo(842 / 595, 1);
    } finally {
      await doc.destroy();
    }
  });

  it('honours an aborted signal', async () => {
    const doc = await loader.load(bytes);
    try {
      const ac = new AbortController();
      ac.abort();
      await expect(
        doc.renderPage(1, 1, { createSurface: nodeSurface, signal: ac.signal }),
      ).rejects.toThrow();
    } finally {
      await doc.destroy();
    }
  });

  it('reports invalid files as PdfLoadError', async () => {
    const notPdf = new TextEncoder().encode('this is not a pdf at all');
    await expect(loader.load(notPdf)).rejects.toBeInstanceOf(PdfLoadError);
  });
});

describe('capScaleForPixels', () => {
  it('leaves small renders alone and scales big ones down to the cap', () => {
    expect(capScaleForPixels({ width: 100, height: 100 }, 2, 1_000_000)).toBe(2);
    const s = capScaleForPixels({ width: 1000, height: 1000 }, 4, 1_000_000);
    expect(1000 * s * 1000 * s).toBeCloseTo(1_000_000);
  });
});
