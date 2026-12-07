/**
 * PDF reader: the browser Worker path (`loadBrowserPdfJs`) in the real Vite app (A5-T0, A5-T3).
 *
 * STATUS: PREPARED, NOT RUNNABLE. Every test is `test.fixme` until both of these exist:
 *   1. A1-T4: the board page, which mounts the canvas and registers plugins.
 *   2. A dev-only harness route `/dev/curriculum/pdf-harness`, contributed by `@cat/curriculum`
 *      and mounted by the shell in development builds only. It sets `window.__catPdfHarness`
 *      (the contract is below).
 * When these specs pass, set `BROWSER_PDF_WORKER_STATUS` to 'verified' in
 * frontend/packages/curriculum/src/pdf/loader.ts.
 *
 * The PDFs are generated here by a small writer below, so the spec needs no extra dependency
 * (CR-A5-4). No real documents are used.
 */
import { expect, test, type Page } from '@playwright/test';

/** The contract the dev harness page must expose. */
interface PdfHarness {
  /** Loads the PDF through loadBrowserPdfJs + createPdfLoader. */
  load(base64: string): Promise<{ pageCount: number } | { error: string; reason: string }>;
  /** Renders a page with offscreenSurfaceFactory. markerWidth = black pixels along the top row. */
  render(
    page: number,
    scale: number,
  ): Promise<
    { width: number; height: number; scale: number; markerWidth: number } | { error: string }
  >;
  /** True if pdf.js used a dedicated Worker rather than the main-thread fallback. */
  usesWorker(): boolean;
  destroy(): Promise<void>;
}

declare global {
  interface Window {
    __catPdfHarness?: PdfHarness;
  }
}

const HARNESS_PATH = '/dev/curriculum/pdf-harness';
const PENDING = 'Waits for the A1-T4 board page and the dev harness route (see file header)';

/**
 * A minimal, valid PDF: A4 pages, page N with a black bar N × 4 pt wide along the top edge, so
 * renders of different pages can be told apart. ASCII only, so string offsets are byte offsets.
 */
function generatePdf(pageCount: number): string {
  const objects: string[] = ['', ''];
  const add = (body: string): number => objects.push(body);
  const kids: number[] = [];
  for (let i = 1; i <= pageCount; i++) {
    const stream = `0 0 0 rg 0 802 ${Math.min(i * 4, 595)} 40 re f`;
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${content} 0 R >>`),
    );
  }
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let pdf = '%PDF-1.7\n';
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1').toString('base64');
}

async function openHarness(page: Page) {
  await page.goto(HARNESS_PATH);
  await page.waitForFunction(() => window.__catPdfHarness !== undefined);
}

const load = (page: Page, base64: string) =>
  page.evaluate((b64) => {
    const h = window.__catPdfHarness;
    if (!h) throw new Error('The PDF harness is not mounted');
    return h.load(b64);
  }, base64);

const render = (page: Page, pageNumber: number, scale: number) =>
  page.evaluate(
    ([n, s]) => {
      const h = window.__catPdfHarness;
      if (!h) throw new Error('The PDF harness is not mounted');
      return h.render(n, s);
    },
    [pageNumber, scale] as const,
  );

const markerWidth = (result: unknown): number =>
  typeof result === 'object' && result !== null && 'markerWidth' in result
    ? Number(result.markerWidth)
    : Number.NaN;

test.describe('PDF reader in the browser (Worker path)', () => {
  test.fixme(true, PENDING);

  test('loads a document off the main thread', async ({ page }) => {
    await openHarness(page);
    expect(await load(page, generatePdf(5))).toEqual({ pageCount: 5 });
    expect(await page.evaluate(() => window.__catPdfHarness?.usesWorker())).toBe(true);
  });

  test('renders the requested page at the requested scale', async ({ page }) => {
    await openHarness(page);
    await load(page, generatePdf(5));
    const r = await render(page, 3, 1);
    expect(r).toMatchObject({ width: 595, height: 842, scale: 1 });
    expect(markerWidth(r)).toBeGreaterThanOrEqual(10);
    expect(markerWidth(r)).toBeLessThanOrEqual(14);
  });

  test('navigates pages: first, middle and last render distinct pages', async ({ page }) => {
    await openHarness(page);
    await load(page, generatePdf(20));
    const widths: number[] = [];
    for (const n of [1, 10, 20]) widths.push(markerWidth(await render(page, n, 1)));
    expect(new Set(widths).size).toBe(3);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });

  test('reports invalid files and out-of-range pages as errors without crashing', async ({
    page,
  }) => {
    await openHarness(page);
    const notPdf = Buffer.from('plain text').toString('base64');
    expect(await load(page, notPdf)).toMatchObject({ reason: 'invalid-pdf' });
    await load(page, generatePdf(2));
    expect(await render(page, 3, 1)).toHaveProperty('error');
    expect(await render(page, 2, 1)).toHaveProperty('width', 595);
  });

  test('handles a large document (300 pages) within a time budget', async ({ page }) => {
    test.setTimeout(120_000);
    await openHarness(page);
    const started = Date.now();
    expect(await load(page, generatePdf(300))).toEqual({ pageCount: 300 });
    expect(await render(page, 300, 0.5)).toHaveProperty('width');
    // A first budget to calibrate on the reference laptop. Not yet an agreed target.
    expect(Date.now() - started).toBeLessThan(15_000);
  });

  test.afterEach(async ({ page }) => {
    await page.evaluate(() => window.__catPdfHarness?.destroy());
  });
});
