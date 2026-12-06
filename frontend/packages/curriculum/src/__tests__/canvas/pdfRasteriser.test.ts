// @vitest-environment node
/**
 * PdfPageRasteriser bounds: shared jobs, cancellation through the caller's signal, the render
 * concurrency cap, the bitmap budget, the open-document cap and disposal. Real pdf.js (Node build)
 * on generated PDFs. Public entry point only.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { bitmapBytes } from '../../index';
import { A4, assetUrl, fakeNetworkLoader, generatePdf, nodeRasteriser } from './support';

const ASSETS = [1, 2, 3, 4, 5, 6].map((n) => `0193a0b2-7c1e-7a10-9a3e-2f6d1c7b000${n}`);
const asset = (i: number) => ASSETS[i] ?? '';
let files: Map<string, Uint8Array>;

beforeAll(async () => {
  const pdf = await generatePdf(Array.from({ length: 12 }, () => A4));
  files = new Map(ASSETS.map((id) => [assetUrl(id), pdf]));
});

const resolveUrl = (id: string) => Promise.resolve(assetUrl(id));

/** Requests a page and resolves when the rasteriser reports it settled. */
function want(
  r: ReturnType<typeof nodeRasteriser>,
  assetId: string,
  page: number,
  scale: number,
  signal = new AbortController().signal,
) {
  let settle!: () => void;
  const settled = new Promise<void>((resolve) => (settle = resolve));
  const state = r.request(assetId, page, scale, { resolveUrl, signal, onSettled: settle });
  return { state, settled };
}

describe('PdfPageRasteriser', () => {
  it('shares one job between every caller that wants the same bitmap', async () => {
    const { loader, stats } = fakeNetworkLoader(files);
    const r = nodeRasteriser(loader);
    const a = want(r, asset(0), 1, 1);
    const b = want(r, asset(0), 1, 0.9); // rounds up to the same quarter-step bucket (1)
    const c = want(r, asset(0), 1, 1);
    expect(r.pendingJobs).toBe(1);
    await Promise.all([a.settled, b.settled, c.settled]);
    expect(stats.renders).toBe(1);
    expect(want(r, asset(0), 1, 1).state.status).toBe('ready');
  });

  it('cancels a job once every caller has lost interest, and never renders it', async () => {
    const { loader, stats } = fakeNetworkLoader(files);
    const r = nodeRasteriser(loader, { maxConcurrentRenders: 1 });
    const busy = want(r, asset(0), 1, 1);
    const controller = new AbortController();
    want(r, asset(0), 2, 1, controller.signal);
    expect(r.pendingJobs).toBe(2);
    controller.abort();
    expect(r.pendingJobs).toBe(1);
    await busy.settled;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(stats.renders).toBe(1);
  });

  it('keeps at most maxConcurrentRenders renders running', async () => {
    const { loader, stats } = fakeNetworkLoader(files);
    const r = nodeRasteriser(loader, { maxConcurrentRenders: 2 });
    const all = Array.from({ length: 8 }, (_, i) => want(r, asset(0), i + 1, 0.5));
    await Promise.all(all.map((w) => w.settled));
    expect(stats.renders).toBe(8);
    expect(stats.maxActive).toBeLessThanOrEqual(2);
  });

  it('never holds more bitmap bytes than its budget, and releases evicted bitmaps', async () => {
    const released: unknown[] = [];
    const onePage = bitmapBytes(Math.floor(595 * 0.5), Math.floor(842 * 0.5));
    const budget = Math.floor(onePage * 3.5);
    const { loader } = fakeNetworkLoader(files);
    const r = nodeRasteriser(loader, { cacheBytes: budget, release: (c) => released.push(c) });
    for (let page = 1; page <= 10; page++) {
      await want(r, asset(0), page, 0.5).settled;
      expect(r.cachedBytes).toBeLessThanOrEqual(budget);
    }
    expect(released).toHaveLength(7);
  });

  it('keeps at most maxOpenDocuments documents open', async () => {
    const { loader, stats } = fakeNetworkLoader(files);
    const r = nodeRasteriser(loader, { maxOpenDocuments: 2 });
    for (let i = 0; i < 5; i++) await want(r, asset(i), 1, 0.25).settled;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stats.loads).toHaveLength(5);
    expect(stats.destroyed).toBe(3);
  });

  it('dispose cancels pending work, releases bitmaps and closes documents', async () => {
    const released: unknown[] = [];
    const { loader, stats } = fakeNetworkLoader(files);
    const r = nodeRasteriser(loader, { release: (c) => released.push(c), maxConcurrentRenders: 1 });
    await want(r, asset(0), 1, 0.25).settled;
    want(r, asset(0), 2, 0.25);
    want(r, asset(0), 3, 0.25);
    r.dispose();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(r.cachedBytes).toBe(0);
    expect(released.length).toBeGreaterThanOrEqual(1);
    expect(stats.destroyed).toBe(1);
    expect(r.pendingJobs).toBe(0);
  });
});
