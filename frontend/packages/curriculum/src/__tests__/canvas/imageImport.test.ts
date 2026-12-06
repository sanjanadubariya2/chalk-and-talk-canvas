/**
 * Image import (A5-T2): an uploaded image asset becomes one core `image` element, fitted to the
 * visible board and applied in the real canvas engine as one undo step. Public entry points only.
 */
import {
  createDocument,
  createUuidV7Generator,
  EngineCore,
  indicesOnTop,
  validateElement,
} from '@cat/canvas-engine';
import { LIMITS, type CanvasDocument, type ImageElement } from '@cat/contracts';
import { describe, expect, it } from 'vitest';
import {
  buildImageInsert,
  DocumentImportError,
  IMAGE_VIEWPORT_FILL,
  type DocumentImportErrorCode,
  type ImageImportInput,
} from '../../index';
import { defined } from '../helpers';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';
const newDoc = () =>
  createDocument({ boardId: BOARD, firstPageId: PAGE, now: '2026-12-06T00:00:00.000Z' });
const newId = createUuidV7Generator();
const image = (width: number | null, height: number | null) =>
  ({ id: ASSET, kind: 'IMAGE', status: 'READY', width, height }) as const;

const only = (input: ImageImportInput) =>
  defined(buildImageInsert(input)[0]).element as ImageElement;

function expectCode(fn: () => unknown, code: DocumentImportErrorCode) {
  let err: unknown;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(DocumentImportError);
  expect((err as DocumentImportError).code).toBe(code);
}

describe('buildImageInsert', () => {
  it('fits a large image into the visible area, centred, keeping its aspect ratio', () => {
    const viewport = { x: 1000, y: 500, width: 1600, height: 900 };
    const el = only({ doc: newDoc(), pageId: PAGE, newId, asset: image(4000, 3000), viewport });
    expect(el).toMatchObject({
      type: 'image',
      assetId: ASSET,
      crop: null,
      rotation: 0,
      opacity: 1,
    });
    expect(el.height).toBeCloseTo(900 * IMAGE_VIEWPORT_FILL);
    expect(el.width / el.height).toBeCloseTo(4 / 3);
    expect(el.x + el.width / 2).toBeCloseTo(1800);
    expect(el.y + el.height / 2).toBeCloseTo(950);
    expect(validateElement(el)).toEqual([]);
  });

  it('never scales a small image up', () => {
    const viewport = { x: 0, y: 0, width: 1600, height: 900 };
    const el = only({ doc: newDoc(), pageId: PAGE, newId, asset: image(200, 100), viewport });
    expect(el).toMatchObject({ width: 200, height: 100, x: 700, y: 400 });
  });

  it('without a viewport, places the image at its pixel size at the origin', () => {
    const el = only({
      doc: newDoc(),
      pageId: PAGE,
      newId,
      asset: image(640, 480),
      origin: { x: 10, y: 20 },
    });
    expect(el).toMatchObject({ x: 10, y: 20, width: 640, height: 480 });
  });

  it('refuses the wrong kind, an unfinished asset, unknown sizes and images over 50 MP', () => {
    const base = { doc: newDoc(), pageId: PAGE, newId };
    expectCode(
      () => buildImageInsert({ ...base, asset: { ...image(10, 10), kind: 'PDF' } }),
      'wrong-asset-kind',
    );
    expectCode(
      () => buildImageInsert({ ...base, asset: { ...image(10, 10), status: 'PENDING' } }),
      'asset-not-ready',
    );
    expectCode(() => buildImageInsert({ ...base, asset: image(null, 10) }), 'invalid-size');
    expectCode(() => buildImageInsert({ ...base, asset: image(10.5, 10) }), 'invalid-size');
    expectCode(
      () =>
        buildImageInsert({
          ...base,
          asset: image(10, 10),
          viewport: { x: 0, y: 0, width: 0, height: 5 },
        }),
      'invalid-size',
    );
    expect(buildImageInsert({ ...base, asset: image(10_000, 5_000) })).toHaveLength(1);
    expectCode(() => buildImageInsert({ ...base, asset: image(10_000, 5_001) }), 'image-too-large');
  });

  it('refuses an image on a full page', () => {
    const doc = newDoc();
    const elements: CanvasDocument['elements'] = {};
    const indices = indicesOnTop({}, PAGE, LIMITS.maxElementsPerPage);
    for (const index of indices) {
      const id = newId();
      elements[id] = { ...only({ doc, pageId: PAGE, newId, asset: image(1, 1) }), id, index };
    }
    expectCode(
      () =>
        buildImageInsert({ doc: { ...doc, elements }, pageId: PAGE, newId, asset: image(1, 1) }),
      'too-many-elements',
    );
  });

  it('applies in the canvas engine above existing elements, as one undo step', () => {
    const engine = new EngineCore(
      newDoc(),
      { measureText: () => ({ width: 0, height: 0 }) },
      newId,
    );
    const first = buildImageInsert({ doc: engine.doc, pageId: PAGE, newId, asset: image(50, 50) });
    engine.commands.insertElements(first.map((o) => o.element));
    const second = buildImageInsert({ doc: engine.doc, pageId: PAGE, newId, asset: image(60, 60) });
    engine.commands.insertElements(second.map((o) => o.element));

    const images = () => Object.values(engine.doc.elements).filter((e) => e.type === 'image');
    expect(images()).toHaveLength(2);
    const [a, b] = [defined(first[0]).element, defined(second[0]).element];
    expect(b.index > a.index).toBe(true);
    engine.commands.undo();
    expect(images()).toHaveLength(1);
  });
});
