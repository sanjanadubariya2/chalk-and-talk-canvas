// @vitest-environment node
import { BOARD_FILE_LIMITS, CANVAS_SCHEMA_VERSION } from '@cat/contracts';
import { describe, expect, it } from 'vitest';
import type { CanvasDocument, CustomElement, Element, ImageElement } from '../model/types';
import { validateDocument } from '../model/validate';
import type { CustomElementModel, PluginCatalog } from '../plugins/plugin-api';
import { docWith, PAGE_ID, rect, sequentialIds, stroke, text, uid } from '../test-support/fixtures';
import { base64Decode, base64Encode, sha256Hex } from '../util/bytes';
import {
  applyAssetMap,
  BoardFileError,
  boardFileAssetIds,
  embedAssetBytes,
  planImport,
  serializeBoardFile,
} from './board-file';

const withoutIds = (e: Element): Record<string, unknown> => {
  const copy: Record<string, unknown> = { ...e };
  delete copy.id;
  delete copy.pageId;
  delete copy.groupId;
  return copy;
};
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

/** A sample plugin like `curriculum/pdf-page`: data holds an asset id and an element id. */
interface PageData {
  assetId: string;
  next?: string;
}
const pdfModel: CustomElementModel<PageData> = {
  customType: 'sample/pdf-page',
  version: 1,
  dataSchema: {
    safeParse: (d) =>
      typeof d === 'object' && d !== null && typeof (d as PageData).assetId === 'string'
        ? { success: true, data: d as PageData }
        : { success: false, error: { issues: [{ path: [], message: 'bad' }] } },
  },
  assetRefs: (d) => [d.assetId],
  remapRefs: (d, map) => ({
    assetId: map.assets.get(d.assetId) ?? d.assetId,
    ...(d.next ? { next: map.elements.get(d.next) ?? d.next } : {}),
  }),
};
const catalog = (model: CustomElementModel<PageData> = pdfModel): PluginCatalog => ({
  elementModel: (t) => (t === model.customType ? (model as CustomElementModel) : undefined),
  snapProviders: () => [],
  subscribe: () => () => undefined,
});

const A1 = uid('asA');
const A2 = uid('asB');
const A3 = uid('asC');

function image(id: string, assetId: string, index: string): ImageElement {
  return {
    id,
    type: 'image',
    pageId: PAGE_ID,
    index,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    opacity: 1,
    locked: false,
    assetId,
    crop: null,
  };
}

function pdf(id: string, data: PageData, index: string): CustomElement {
  return {
    id,
    type: 'custom',
    pageId: PAGE_ID,
    index,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType: 'sample/pdf-page',
    customVersion: 1,
    data: data as unknown as CustomElement['data'],
  };
}

function board(): CanvasDocument {
  const group = {
    id: uid('grp'),
    type: 'group',
    pageId: PAGE_ID,
    index: 'a2',
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
  } as Element;
  return docWith(
    stroke(uid('pen'), { index: 'a0' }),
    rect(uid('box'), { index: 'a1' }),
    group,
    rect(uid('m1'), { index: 'a3', groupId: uid('grp') }),
    text(uid('m2'), { index: 'a4', groupId: uid('grp') }),
    image(uid('img'), A1, 'a5'),
    pdf(uid('pdf'), { assetId: A2, next: uid('box') }, 'a6'),
    image(uid('gone'), A3, 'a7'),
  );
}

const bytesA = ascii('PNG-bytes-one');
const bytesB = ascii('PDF bytes two!');
const assets = () => ({
  [A1]: embedAssetBytes(bytesA, { mimeType: 'image/png', originalFilename: 'one.png' }),
  [A2]: embedAssetBytes(bytesB, { mimeType: 'application/pdf', originalFilename: 'two.pdf' }),
});

describe('bytes helpers', () => {
  it('computes SHA-256 (FIPS 180-4 vectors) and standard base64', () => {
    expect(sha256Hex(new Uint8Array())).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex(ascii('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    const long = ascii('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq');
    expect(sha256Hex(long)).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    // RFC 4648 §10 test vectors.
    const vectors = {
      '': '',
      f: 'Zg==',
      fo: 'Zm8=',
      foo: 'Zm9v',
      foob: 'Zm9vYg==',
      fooba: 'Zm9vYmE=',
      foobar: 'Zm9vYmFy',
    };
    for (const [s, b64] of Object.entries(vectors)) {
      const enc = base64Encode(ascii(s));
      expect(enc).toBe(b64);
      expect(base64Decode(enc)).toEqual(ascii(s));
    }
    expect(base64Decode('abc')).toBeNull();
    expect(base64Decode('ab!=')).toBeNull();
    expect(base64Decode('a=bc')).toBeNull();
  });
});

describe('board file export (board-file-format §6)', () => {
  it('collects image and plugin asset ids', () => {
    expect(boardFileAssetIds(board(), catalog())).toEqual([A1, A2, A3].sort());
    expect(boardFileAssetIds(board())).toEqual([A1, A3].sort());
  });

  it('writes a file that parses back, and refuses ones import would refuse', () => {
    const text = serializeBoardFile(board(), {
      title: '  Fractions  ',
      exportedAt: new Date('2026-12-07T10:00:00Z'),
      assets: assets(),
    });
    const file = JSON.parse(text) as Record<string, unknown>;
    expect(file).toMatchObject({
      format: 'cat-board',
      formatVersion: 1,
      title: 'Fractions',
      exportedAt: '2026-12-07T10:00:00.000Z',
    });
    const many = Object.fromEntries(
      Array.from({ length: BOARD_FILE_LIMITS.maxEmbeddedAssets + 1 }, (_, i) => [
        uid(`a${i.toString(36)}`),
        embedAssetBytes(ascii('x'), { mimeType: 'image/png', originalFilename: 'x.png' }),
      ]),
    );
    expect(() => serializeBoardFile(board(), { title: 'x', assets: many })).toThrow(
      expect.objectContaining({ reason: 'too-many-assets' }) as Error,
    );
    const bad = { ...board(), pageOrder: [] };
    expect(() => serializeBoardFile(bad, { title: 'x' })).toThrow(BoardFileError);
  });
});

describe('board file import (board-file-format §4)', () => {
  const exported = () => serializeBoardFile(board(), { title: 'Fractions', assets: assets() });

  it('round-trips: same content with fresh, unique UUID v7 ids and remapped references', () => {
    const source = board();
    const plan = planImport(exported(), { plugins: catalog() });
    expect(plan.title).toBe('Fractions');
    const doc = plan.document;
    const ids = [...Object.keys(doc.pages), ...Object.keys(doc.elements)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(UUID_V7);
    for (const id of Object.keys(source.elements)) expect(doc.elements[id]).toBeUndefined();
    expect(doc.pageOrder).toEqual(source.pageOrder.map((p) => plan.pageIds.get(p)));

    const back = (id: string) => [...plan.elementIds].find(([, n]) => n === id)?.[0];
    for (const el of Object.values(doc.elements)) {
      const original = source.elements[back(el.id) as string] as Element;
      expect(withoutIds(el)).toEqual(withoutIds(original)); // index and content kept
      expect(el.pageId).toBe(plan.pageIds.get(original.pageId));
      if (original.groupId) expect(el.groupId).toBe(plan.elementIds.get(original.groupId));
    }
    expect(validateDocument(doc)).toEqual({ ok: true });

    expect(plan.assetsToUpload.map((a) => [a.assetId, a.mimeType, a.originalFilename])).toEqual(
      expect.arrayContaining([
        [A1, 'image/png', 'one.png'],
        [A2, 'application/pdf', 'two.pdf'],
      ]),
    );
    expect(plan.assetsToUpload.find((a) => a.assetId === A1)?.bytes).toEqual(bytesA);
    expect(plan.unresolved).toEqual([{ assetId: A3, reason: 'not-embedded' }]);

    const N1 = uid('new1');
    const N2 = uid('new2');
    const applied = applyAssetMap(
      plan,
      new Map([
        [A1, N1],
        [A2, N2],
      ]),
      { plugins: catalog() },
    );
    const els = Object.values(applied.document.elements);
    expect(els.find((e) => e.type === 'image' && e.assetId === N1)).toBeDefined();
    const page = els.find((e) => e.type === 'custom') as CustomElement;
    expect(page.data).toEqual({ assetId: N2, next: plan.elementIds.get(uid('box')) });
    // Unresolved: kept with its reference, so it renders the missing-asset placeholder.
    expect(els.find((e) => e.type === 'image' && e.assetId === A3)).toBeDefined();
    expect(applied.unresolved).toEqual([{ assetId: A3, reason: 'not-embedded' }]);
    expect(applied.remapFailures).toEqual([]);
    expect(plan.document).toBe(doc); // applyAssetMap does not change the plan
  });

  it('uses the injected id generator', () => {
    const plan = planImport(exported(), { newId: sequentialIds(500) });
    expect(Object.keys(plan.document.pages)[0]).toBe('00000000-0000-7000-8000-0000000001f5');
  });

  it('drops embedded assets that fail their size or hash check, not the import', () => {
    const file = JSON.parse(exported()) as {
      assets: Record<string, { sha256: string; byteSize: number }>;
    };
    (file.assets[A1] as { sha256: string }).sha256 = '0'.repeat(64);
    (file.assets[A2] as { byteSize: number }).byteSize += 1;
    const plan = planImport(JSON.stringify(file), { plugins: catalog() });
    expect(plan.assetsToUpload).toEqual([]);
    expect(plan.unresolved).toEqual(
      expect.arrayContaining([
        { assetId: A1, reason: 'hash-mismatch' },
        { assetId: A2, reason: 'size-mismatch' },
        { assetId: A3, reason: 'not-embedded' },
      ]),
    );
  });

  it('reports refused uploads and failed plugin remaps', () => {
    const throwing = {
      ...pdfModel,
      remapRefs: () => {
        throw new Error('bug');
      },
    };
    const plan = planImport(exported(), { plugins: catalog(throwing) });
    const applied = applyAssetMap(plan, new Map([[A1, uid('new1')]]), {
      plugins: catalog(throwing),
    });
    expect(applied.unresolved).toEqual(
      expect.arrayContaining([{ assetId: A2, reason: 'not-uploaded' }]),
    );
    expect(applied.remapFailures).toEqual([plan.elementIds.get(uid('pdf'))]);
    const invalid = { ...pdfModel, remapRefs: () => ({ nope: true }) as unknown as PageData };
    expect(
      applyAssetMap(plan, new Map(), { plugins: catalog(invalid) }).remapFailures,
    ).toHaveLength(1);
    // Without the plugin, the element is imported unchanged.
    const plain = applyAssetMap(plan, new Map());
    const custom = Object.values(plain.document.elements).find((e) => e.type === 'custom');
    expect((custom as CustomElement).data).toEqual({ assetId: A2, next: uid('box') });
    expect(plain.remapFailures).toEqual([]);
  });

  it('refuses files that are not boards, newer, damaged or over the limits', () => {
    const expectReason = (text: string, reason: string) =>
      expect(() => planImport(text)).toThrow(expect.objectContaining({ reason }) as Error);
    expectReason('not json', 'not-json');
    expectReason('{"format":"other"}', 'not-a-board-file');
    const file = JSON.parse(exported()) as Record<string, unknown> & { document: CanvasDocument };
    expectReason(JSON.stringify({ ...file, formatVersion: 2 }), 'newer-version');
    expectReason(
      JSON.stringify({
        ...file,
        document: { ...file.document, schemaVersion: CANVAS_SCHEMA_VERSION + 1 },
      }),
      'newer-version',
    );
    expectReason(
      JSON.stringify({ ...file, document: { ...file.document, pageOrder: [] } }),
      'invalid',
    );
    expectReason(JSON.stringify({ ...file, extra: 1 }), 'invalid');
    expectReason(' '.repeat(BOARD_FILE_LIMITS.maxFileBytes + 1), 'too-large');

    // The canvas limits: 10,000 elements per page.
    const crowded: Record<string, Element> = {};
    for (let i = 0; i <= 10_000; i++) {
      const id = `0193a0b2-0000-7000-8000-${i.toString(16).padStart(12, '0')}`;
      crowded[id] = stroke(id, { index: `a${i.toString(36).padStart(4, '0')}` });
    }
    expectReason(
      JSON.stringify({
        ...file,
        assets: undefined,
        document: { ...file.document, elements: crowded },
      }),
      'invalid',
    );
  });
});
