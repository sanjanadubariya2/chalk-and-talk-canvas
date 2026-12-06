// @vitest-environment node
/**
 * PDF import: an uploaded PDF asset becomes a vertical column of `curriculum/pdf-page` inserts,
 * bounded by LIMITS. Real pdf.js (Node build) on generated PDFs. Public entry points only.
 */
import { createDocument, createUuidV7Generator, indicesOnTop } from '@cat/canvas-engine';
import { LIMITS, type CanvasDocument, type CustomElement } from '@cat/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildPdfPageInserts,
  DEFAULT_PDF_PAGE_GAP,
  DocumentImportError,
  importPdfAsset,
  MAX_PDF_IMPORT_PAGES,
  PDF_PAGE_TYPE,
  WORLD_UNITS_PER_POINT,
  type DocumentImportErrorCode,
  type PdfPageData,
} from '../../index';
import { defined } from '../helpers';
import { A4, generatePdf, LANDSCAPE, nodeLoader } from './support';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';

const newDoc = () =>
  createDocument({ boardId: BOARD, firstPageId: PAGE, now: '2026-12-06T00:00:00.000Z' });
const newId = createUuidV7Generator();
const pdfAsset = (pageCount: number | null) =>
  ({ id: ASSET, kind: 'PDF', status: 'READY', pageCount }) as const;

let fivePages: Uint8Array;

beforeAll(async () => {
  fivePages = await generatePdf([A4, A4, LANDSCAPE, A4, A4]);
});

async function expectImportError(promise: Promise<unknown>, code: DocumentImportErrorCode) {
  const err: unknown = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(DocumentImportError);
  expect((err as DocumentImportError).code).toBe(code);
}

const pages = (ops: Awaited<ReturnType<typeof importPdfAsset>>) =>
  ops.map((o) => o.element as CustomElement<PdfPageData>);

describe('importPdfAsset', () => {
  it('lays every page out in one column at printed size, keyed above the page top', async () => {
    const doc = newDoc();
    const ops = await importPdfAsset({
      asset: pdfAsset(5),
      bytes: fivePages,
      loader: nodeLoader,
      doc,
      pageId: PAGE,
      newId,
      origin: { x: 100, y: 50 },
    });
    expect(ops.map((o) => o.op)).toEqual(['insert', 'insert', 'insert', 'insert', 'insert']);
    const els = pages(ops);
    expect(els.map((e) => e.data.pageNumber)).toEqual([1, 2, 3, 4, 5]);
    for (const el of els) {
      expect(el).toMatchObject({ type: 'custom', customType: PDF_PAGE_TYPE, customVersion: 1 });
      expect(el.pageId).toBe(PAGE);
      expect(Object.keys(el.data).sort()).toEqual(['assetId', 'pageNumber', 'pageSize']);
      expect(el.data.assetId).toBe(ASSET);
    }
    const first = defined(els[0]);
    expect(first).toMatchObject({ y: 50, width: 595 * WORLD_UNITS_PER_POINT });
    expect(first.height).toBeCloseTo(842 * WORLD_UNITS_PER_POINT);
    // The column is as wide as the widest (landscape) page; narrower pages are centred in it.
    const third = defined(els[2]);
    expect(third.data.pageSize).toEqual({ width: 842, height: 595 });
    expect(third.x).toBeCloseTo(100);
    expect(first.x).toBeCloseTo(100 + ((842 - 595) * WORLD_UNITS_PER_POINT) / 2);
    // Each page starts below the previous one plus the gap.
    for (let i = 1; i < els.length; i++) {
      const prev = defined(els[i - 1]);
      expect(defined(els[i]).y).toBeCloseTo(prev.y + prev.height + DEFAULT_PDF_PAGE_GAP);
    }
    // Unique ids, strictly increasing indices.
    expect(new Set(els.map((e) => e.id)).size).toBe(5);
    const indices = els.map((e) => e.index);
    expect([...indices].sort()).toEqual(indices);
  });

  it('imports a page range, at a target width', async () => {
    const ops = await importPdfAsset({
      asset: pdfAsset(5),
      bytes: fivePages,
      loader: nodeLoader,
      doc: newDoc(),
      pageId: PAGE,
      newId,
      pages: '2, 4-5',
      targetWidth: 600,
    });
    const els = pages(ops);
    expect(els.map((e) => e.data.pageNumber)).toEqual([2, 4, 5]);
    expect(els.every((e) => e.width === 600)).toBe(true);
  });

  it('refuses the wrong asset kind, an unfinished asset and a mismatched file', async () => {
    const base = { bytes: fivePages, loader: nodeLoader, doc: newDoc(), pageId: PAGE, newId };
    await expectImportError(
      importPdfAsset({ ...base, asset: { id: ASSET, kind: 'IMAGE', pageCount: null } }),
      'wrong-asset-kind',
    );
    await expectImportError(
      importPdfAsset({ ...base, asset: { ...pdfAsset(5), status: 'PENDING' } }),
      'asset-not-ready',
    );
    await expectImportError(importPdfAsset({ ...base, asset: pdfAsset(7) }), 'page-count-mismatch');
  });

  it('refuses bad page selections', async () => {
    const base = {
      asset: pdfAsset(5),
      bytes: fivePages,
      loader: nodeLoader,
      doc: newDoc(),
      pageId: PAGE,
      newId,
    };
    await expectImportError(importPdfAsset({ ...base, pages: '3-1' }), 'invalid-page-selection');
    await expectImportError(importPdfAsset({ ...base, pages: [6] }), 'invalid-page-selection');
    await expectImportError(importPdfAsset({ ...base, pages: [] }), 'invalid-page-selection');
  });

  it(`imports at most ${MAX_PDF_IMPORT_PAGES} pages at a time`, async () => {
    const long = await generatePdf(Array.from({ length: MAX_PDF_IMPORT_PAGES + 1 }, () => A4));
    const base = {
      asset: pdfAsset(null),
      bytes: long,
      loader: nodeLoader,
      doc: newDoc(),
      pageId: PAGE,
      newId,
    };
    await expectImportError(importPdfAsset(base), 'too-many-pages');
    const ops = await importPdfAsset({ ...base, pages: `1-${MAX_PDF_IMPORT_PAGES}` });
    expect(ops).toHaveLength(MAX_PDF_IMPORT_PAGES);
  });
});

describe('buildPdfPageInserts bounds (LIMITS)', () => {
  const sizes = [1, 2, 3].map((pageNumber) => ({ pageNumber, width: 595, height: 842 }));

  function withElements(count: number): CanvasDocument {
    const doc = newDoc();
    const elements: CanvasDocument['elements'] = {};
    const indices = indicesOnTop({}, PAGE, count);
    for (let i = 0; i < count; i++) {
      const id = newId();
      elements[id] = {
        id,
        type: 'shape',
        shape: 'rectangle',
        pageId: PAGE,
        index: indices[i] ?? '',
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        rotation: 0,
        opacity: 1,
        locked: false,
        style: { color: '#000000', size: 2, dash: 'solid' },
        fill: null,
      } as unknown as CanvasDocument['elements'][string];
    }
    return { ...doc, elements };
  }

  it('refuses a batch that would pass the elements-per-page limit', () => {
    const doc = withElements(LIMITS.maxElementsPerPage - 2);
    expect(() => buildPdfPageInserts({ doc, pageId: PAGE, newId }, ASSET, sizes)).toThrow(
      expect.objectContaining({ code: 'too-many-elements' }),
    );
    expect(
      buildPdfPageInserts({ doc, pageId: PAGE, newId }, ASSET, sizes.slice(0, 2)),
    ).toHaveLength(2);
  });

  it('refuses a batch that would pass the document size limit', () => {
    const doc = newDoc();
    const big = { ...doc, meta: { ...doc.meta, note: 'x'.repeat(LIMITS.maxDocumentBytes - 1500) } };
    expect(() =>
      buildPdfPageInserts({ doc: big as CanvasDocument, pageId: PAGE, newId }, ASSET, sizes),
    ).toThrow(expect.objectContaining({ code: 'document-too-large' }));
  });

  it('refuses a board page that does not exist', () => {
    expect(() =>
      buildPdfPageInserts(
        { doc: newDoc(), pageId: '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9eff', newId },
        ASSET,
        sizes,
      ),
    ).toThrow(expect.objectContaining({ code: 'no-such-board-page' }));
  });

  it('refuses page sizes outside the data schema', () => {
    expect(() =>
      buildPdfPageInserts({ doc: newDoc(), pageId: PAGE, newId }, ASSET, [
        { pageNumber: 1, width: 20_000, height: 842 },
      ]),
    ).toThrow(expect.objectContaining({ code: 'invalid-element' }));
  });
});
