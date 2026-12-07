// @vitest-environment node
/**
 * Importing a file into an open board (A5-T2, A5-T3): check → upload → insert batch, applied in
 * the real canvas engine. Generated PDFs and PNG headers only; the uploader is a test stand-in.
 */
import { createDocument, createUuidV7Generator, EngineCore } from '@cat/canvas-engine';
import { createPluginRegistry } from '@cat/canvas-engine/view';
import type { CustomElement } from '@cat/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  createDocumentsPlugin,
  importFileIntoBoard,
  PDF_PAGE_TYPE,
  UploadError,
  type AssetUploader,
  type BoardImportDeps,
  type ImportedAsset,
} from '../../index';
import { A4, generatePdf, nodeLoader, nodeRasteriser } from '../canvas/support';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';
const LIMITS = { maxImageBytes: 10_000_000, maxPdfBytes: 50_000_000 };
const VIEWPORT = { x: 1000, y: 500, width: 1000, height: 800 };

const newDoc = () =>
  createDocument({ boardId: BOARD, firstPageId: PAGE, now: '2026-12-07T00:00:00.000Z' });
const newId = createUuidV7Generator();

const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
/** A PNG header claiming the given size (signature + IHDR only). */
const png = (w: number, h: number) =>
  new File(
    [
      new Uint8Array([
        0x89,
        0x50,
        0x4e,
        0x47,
        0x0d,
        0x0a,
        0x1a,
        0x0a,
        ...be32(13),
        0x49,
        0x48,
        0x44,
        0x52,
        ...be32(w),
        ...be32(h),
        8,
        6,
        0,
        0,
        0,
      ]),
    ],
    'diagram.png',
    { type: 'image/png' },
  );

function uploaderReturning(asset: Partial<ImportedAsset>) {
  const upload = vi.fn<AssetUploader['upload']>(async (_file, filename) => ({
    id: ASSET,
    kind: 'IMAGE',
    mimeType: 'image/png',
    byteSize: 100,
    originalFilename: filename,
    pageCount: null,
    width: null,
    height: null,
    status: 'READY',
    ...asset,
  }));
  return { upload };
}

function deps(uploader: AssetUploader, extra: Partial<BoardImportDeps> = {}): BoardImportDeps {
  return {
    uploader,
    limits: LIMITS,
    target: { doc: newDoc(), pageId: PAGE, newId },
    viewport: VIEWPORT,
    pdfLoader: () => Promise.resolve(nodeLoader),
    ...extra,
  };
}

async function pdfFile(pages: number) {
  const bytes = await generatePdf(Array.from({ length: pages }, () => A4));
  return new File([bytes as Uint8Array<ArrayBuffer>], 'worksheet.pdf', { type: 'application/pdf' });
}

describe('importFileIntoBoard', () => {
  it('uploads a picture and places it inside the visible area', async () => {
    const uploader = uploaderReturning({ width: 640, height: 480 });
    const result = await importFileIntoBoard(png(640, 480), 'picker', deps(uploader));

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.kind).toBe('image');
    expect(uploader.upload).toHaveBeenCalledOnce();
    const [op] = result.operations;
    expect(op?.element).toMatchObject({ type: 'image', assetId: ASSET, width: 640, height: 480 });
    expect(op?.element.x).toBeGreaterThanOrEqual(VIEWPORT.x);
    expect(op?.element.y).toBeGreaterThanOrEqual(VIEWPORT.y);
  });

  it('uploads a PDF and places one pdf-page element per page, applied as one undo step', async () => {
    const uploader = uploaderReturning({ kind: 'PDF', mimeType: 'application/pdf', pageCount: 3 });
    const plugins = createPluginRegistry();
    plugins.registerPlugin(createDocumentsPlugin(nodeRasteriser(nodeLoader)));
    const engine = new EngineCore(
      newDoc(),
      { measureText: () => ({ width: 0, height: 0 }), plugins },
      newId,
    );
    const result = await importFileIntoBoard(
      await pdfFile(3),
      'picker',
      deps(uploader, { target: { doc: engine.doc, pageId: PAGE, newId } }),
    );

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.kind).toBe('pdf');
    expect(result.operations).toHaveLength(3);
    for (const op of result.operations) {
      const element = op.element as CustomElement;
      expect(element).toMatchObject({ type: 'custom', customType: PDF_PAGE_TYPE });
      expect(element.width).toBeCloseTo(VIEWPORT.width * 0.8);
      expect(element.x).toBeCloseTo(VIEWPORT.x + VIEWPORT.width * 0.1);
    }

    engine.applyOperations(PAGE, result.operations);
    const pages = () =>
      Object.values(engine.doc.elements).filter((e) => e.type === 'custom').length;
    expect(pages()).toBe(3);
    engine.commands.undo();
    expect(pages()).toBe(0);
  });

  it('imports only the chosen pages', async () => {
    const uploader = uploaderReturning({ kind: 'PDF', mimeType: 'application/pdf', pageCount: 4 });
    const result = await importFileIntoBoard(
      await pdfFile(4),
      'picker',
      deps(uploader, { pages: '2-3' }),
    );
    expect(result.status === 'ready' && result.operations.length).toBe(2);
  });

  it('refuses a kind the entry does not take, before uploading', async () => {
    const uploader = uploaderReturning({});
    const result = await importFileIntoBoard(
      png(10, 10),
      'picker',
      deps(uploader, { accept: ['pdf'] }),
    );
    expect(result).toMatchObject({
      status: 'rejected',
      code: 'KIND_NOT_ALLOWED',
      message: 'Choose a PDF.',
    });
    expect(uploader.upload).not.toHaveBeenCalled();
  });

  it('refuses PDFs when no PDF reader is available', async () => {
    const uploader = uploaderReturning({});
    const result = await importFileIntoBoard(await pdfFile(1), 'drop', {
      uploader,
      limits: LIMITS,
      target: { doc: newDoc(), pageId: PAGE, newId },
    });
    expect(result).toMatchObject({ status: 'rejected', code: 'KIND_NOT_ALLOWED' });
    expect(uploader.upload).not.toHaveBeenCalled();
  });

  it('fails when the stored PDF does not match the file', async () => {
    const uploader = uploaderReturning({ kind: 'PDF', mimeType: 'application/pdf', pageCount: 9 });
    const result = await importFileIntoBoard(await pdfFile(2), 'picker', deps(uploader));
    expect(result).toMatchObject({ status: 'failed', code: 'page-count-mismatch' });
  });

  it('reports an upload refused by the server', async () => {
    const uploader: AssetUploader = {
      upload: () =>
        Promise.reject(
          new UploadError('The file is too large for this server.', 'PAYLOAD_TOO_LARGE'),
        ),
    };
    const result = await importFileIntoBoard(png(10, 10), 'paste', deps(uploader));
    expect(result).toMatchObject({
      status: 'failed',
      code: 'PAYLOAD_TOO_LARGE',
      message: 'The file is too large for this server.',
    });
  });

  it('reports a cancelled import', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await importFileIntoBoard(
      png(10, 10),
      'picker',
      deps(uploaderReturning({ width: 10, height: 10 }), { signal: controller.signal }),
    );
    expect(result.status).toBe('cancelled');
  });
});
