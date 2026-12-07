// @vitest-environment node
/**
 * Placing an asset that is already on the server (`importAssetIntoBoard`) and reading it back
 * (`createApiAssetSource`). The server is a scripted `fetch` behind the real `@cat/api-client`,
 * and PDFs are generated and served by URL like the content endpoint. All responses are
 * test-only.
 */
import { createApiClient } from '@cat/api-client';
import { createDocument, createUuidV7Generator, EngineCore } from '@cat/canvas-engine';
import { createPluginRegistry } from '@cat/canvas-engine/view';
import type { CustomElement, ImageElement } from '@cat/contracts';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createApiAssetSource,
  createDocumentsPlugin,
  importAssetIntoBoard,
  PDF_PAGE_TYPE,
  UploadError,
  type AssetImportDeps,
  type AssetSource,
  type ImportedAsset,
} from '../../index';
import { A4, assetUrl, fakeNetworkLoader, generatePdf, nodeRasteriser } from '../canvas/support';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const PDF_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';
const IMAGE_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0002';
const VIEWPORT = { x: 1000, y: 500, width: 1000, height: 800 };

const newDoc = () =>
  createDocument({ boardId: BOARD, firstPageId: PAGE, now: '2026-12-07T00:00:00.000Z' });
const newId = createUuidV7Generator();

/** TEST ONLY: the contract's `Asset` as the server would send it. */
const assetBody = (id: string, extra: Partial<ImportedAsset> = {}) => ({
  id,
  kind: 'PDF',
  mimeType: 'application/pdf',
  byteSize: 1000,
  originalFilename: 'worksheet.pdf',
  status: 'READY',
  width: null,
  height: null,
  pageCount: 3,
  contentUrl: `/api/v1/assets/${id}/content`,
  createdAt: '2026-12-07T09:00:00Z',
  ...extra,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' },
  });
const notFound = () =>
  json({ status: 404, code: 'NOT_FOUND', title: 'Not found', detail: 'No such asset' }, 404);

/** A real API client whose `fetch` answers from `routes` (path → response). */
function apiSource(routes: Record<string, () => Response>) {
  const calls: { url: string; method: string }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET' });
    const route = routes[String(input)];
    return route ? route() : notFound();
  });
  const client = createApiClient({
    fetch: fetch as unknown as typeof globalThis.fetch,
    readCookie: () => 'csrf-token',
  });
  return { source: createApiAssetSource(client), calls };
}

/** TEST ONLY: an `AssetSource` that returns `asset` and serves PDFs by content URL. */
function fixedSource(asset: ImportedAsset): AssetSource {
  return {
    get: (id) =>
      id === asset.id
        ? Promise.resolve(asset)
        : Promise.reject(
            new UploadError('This picture or document is no longer available.', 'NOT_FOUND'),
          ),
    pdfSource: (id) => ({ url: assetUrl(id) }),
  };
}

let files: Map<string, Uint8Array>;
beforeAll(async () => {
  files = new Map([[assetUrl(PDF_ID), await generatePdf([A4, A4, A4])]]);
});

function deps(source: AssetSource, extra: Partial<AssetImportDeps> = {}) {
  const { loader, stats } = fakeNetworkLoader(files);
  const all: AssetImportDeps = {
    source,
    target: { doc: newDoc(), pageId: PAGE, newId },
    viewport: VIEWPORT,
    pdfLoader: () => Promise.resolve(loader),
    ...extra,
  };
  return { deps: all, stats, loader };
}

describe('createApiAssetSource', () => {
  it('reads the asset with GET /assets/{id} and points pdf.js at the content endpoint', async () => {
    const { source, calls } = apiSource({
      [`/api/v1/assets/${PDF_ID}`]: () => json(assetBody(PDF_ID)),
    });
    await expect(source.get(PDF_ID)).resolves.toMatchObject({
      id: PDF_ID,
      kind: 'PDF',
      pageCount: 3,
    });
    expect(calls).toEqual([{ url: `/api/v1/assets/${PDF_ID}`, method: 'GET' }]);
    expect(source.pdfSource(PDF_ID)).toEqual({ url: `/api/v1/assets/${PDF_ID}/content` });
  });

  it('reports a missing, deleted or foreign asset as NOT_FOUND', async () => {
    const { source } = apiSource({});
    await expect(source.get(PDF_ID)).rejects.toMatchObject({
      name: 'UploadError',
      code: 'NOT_FOUND',
      message: 'This picture or document is no longer available.',
    });
  });

  it('never requests an id that is not a UUID', async () => {
    const { source, calls } = apiSource({});
    await expect(source.get('../boards')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(calls).toEqual([]);
    expect(() => source.pdfSource('../boards')).toThrow(UploadError);
  });

  it('refuses a response that is not the contract Asset', async () => {
    const { source } = apiSource({
      [`/api/v1/assets/${PDF_ID}`]: () => json({ id: PDF_ID, kind: 'SPREADSHEET' }),
    });
    await expect(source.get(PDF_ID)).rejects.toMatchObject({ code: 'UNEXPECTED_RESPONSE' });
  });
});

describe('importAssetIntoBoard', () => {
  it('places chosen pages of an uploaded PDF without uploading it again, as one undo step', async () => {
    const { source, calls } = apiSource({
      [`/api/v1/assets/${PDF_ID}`]: () => json(assetBody(PDF_ID)),
    });
    const plugins = createPluginRegistry();
    const { deps: d, stats, loader } = deps(source, { pages: '2-3' });
    plugins.registerPlugin(createDocumentsPlugin(nodeRasteriser(loader)));
    const engine = new EngineCore(
      newDoc(),
      { measureText: () => ({ width: 0, height: 0 }), plugins },
      newId,
    );
    const result = await importAssetIntoBoard(PDF_ID, {
      ...d,
      target: { doc: engine.doc, pageId: PAGE, newId },
    });

    expect(result).toMatchObject({ status: 'ready', kind: 'pdf', filename: 'worksheet.pdf' });
    if (result.status !== 'ready') return;
    // Only reads: no POST /assets.
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
    // pdf.js read the bytes from the owner-checked content endpoint.
    expect(stats.loads).toEqual([assetUrl(PDF_ID)]);
    const elements = result.operations.map((o) => o.element as CustomElement);
    expect(
      elements.map((e) => [e.customType, (e.data as { pageNumber: number }).pageNumber]),
    ).toEqual([
      [PDF_PAGE_TYPE, 2],
      [PDF_PAGE_TYPE, 3],
    ]);
    expect(elements.every((e) => (e.data as { assetId: string }).assetId === PDF_ID)).toBe(true);

    engine.applyOperations(PAGE, result.operations);
    const count = () =>
      Object.values(engine.doc.elements).filter((e) => e.type === 'custom').length;
    expect(count()).toBe(2);
    engine.commands.undo();
    expect(count()).toBe(0);
  });

  it('places an uploaded picture inside the visible area', async () => {
    const image: ImportedAsset = {
      ...assetBody(IMAGE_ID, {
        kind: 'IMAGE',
        mimeType: 'image/png',
        originalFilename: 'diagram.png',
        width: 640,
        height: 480,
        pageCount: null,
      }),
    } as ImportedAsset;
    const result = await importAssetIntoBoard(IMAGE_ID, deps(fixedSource(image)).deps);
    expect(result).toMatchObject({ status: 'ready', kind: 'image', filename: 'diagram.png' });
    if (result.status !== 'ready') return;
    const element = result.operations[0]?.element as ImageElement;
    expect(element).toMatchObject({ type: 'image', assetId: IMAGE_ID, width: 640, height: 480 });
    expect(element.x).toBeGreaterThanOrEqual(VIEWPORT.x);
    expect(element.y).toBeGreaterThanOrEqual(VIEWPORT.y);
  });

  it('rejects an asset that is gone, and places nothing', async () => {
    const { source } = apiSource({});
    const result = await importAssetIntoBoard(PDF_ID, deps(source).deps);
    expect(result).toEqual({
      status: 'rejected',
      filename: '',
      code: 'NOT_FOUND',
      message: 'This picture or document is no longer available.',
    });
  });

  it('rejects a kind the board does not take', async () => {
    const model = { ...assetBody(PDF_ID), kind: 'MODEL_3D' } as ImportedAsset;
    expect(await importAssetIntoBoard(PDF_ID, deps(fixedSource(model)).deps)).toMatchObject({
      status: 'rejected',
      code: 'KIND_NOT_ALLOWED',
    });

    const pdf = assetBody(PDF_ID) as ImportedAsset;
    expect(
      await importAssetIntoBoard(PDF_ID, deps(fixedSource(pdf), { accept: ['image'] }).deps),
    ).toMatchObject({ status: 'rejected', code: 'KIND_NOT_ALLOWED', message: 'Choose a picture.' });
  });

  it('refuses PDFs when no PDF reader is available (pdfImport off)', async () => {
    const pdf = assetBody(PDF_ID) as ImportedAsset;
    const { deps: d } = deps(fixedSource(pdf));
    const withoutReader: AssetImportDeps = { ...d };
    delete (withoutReader as { pdfLoader?: unknown }).pdfLoader;
    expect(await importAssetIntoBoard(PDF_ID, withoutReader)).toMatchObject({
      status: 'rejected',
      code: 'KIND_NOT_ALLOWED',
    });
  });

  it('applies the same checks as a fresh upload', async () => {
    const pending = assetBody(PDF_ID, { status: 'PENDING' }) as ImportedAsset;
    expect(await importAssetIntoBoard(PDF_ID, deps(fixedSource(pending)).deps)).toMatchObject({
      status: 'failed',
      code: 'asset-not-ready',
    });

    const mismatch = assetBody(PDF_ID, { pageCount: 9 }) as ImportedAsset;
    expect(await importAssetIntoBoard(PDF_ID, deps(fixedSource(mismatch)).deps)).toMatchObject({
      status: 'failed',
      code: 'page-count-mismatch',
    });

    const huge = assetBody(IMAGE_ID, {
      kind: 'IMAGE',
      mimeType: 'image/png',
      width: 10_000,
      height: 6_000,
      pageCount: null,
    }) as ImportedAsset;
    expect(await importAssetIntoBoard(IMAGE_ID, deps(fixedSource(huge)).deps)).toMatchObject({
      status: 'failed',
      code: 'image-too-large',
    });
  });

  it('reports a cancelled import', async () => {
    const controller = new AbortController();
    controller.abort();
    const pdf = assetBody(PDF_ID) as ImportedAsset;
    const result = await importAssetIntoBoard(
      PDF_ID,
      deps(fixedSource(pdf), { signal: controller.signal }).deps,
    );
    expect(result.status).toBe('cancelled');
  });
});
