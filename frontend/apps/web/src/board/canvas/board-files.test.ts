import { createApiClient } from '@cat/api-client';
import {
  createDocument,
  createPage,
  embedAssetBytes,
  planImport,
  serializeBoardFile,
  type CanvasDocument,
  type EngineCore,
  type Element,
} from '@cat/canvas-engine';
import type { CanvasController } from '@cat/canvas-engine/view';
import { BOARD_FILE_LIMITS } from '@cat/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createBoardFileApi, type AssetUpload, type BoardFileDeps } from './board-files';

const BOARD = '0193a1b2-0000-7000-8000-0000000000b1';
const PAGE = '0193a1b2-0000-7000-8000-0000000000a1';
const PAGE_2 = '0193a1b2-0000-7000-8000-0000000000a2';
const ASSET = '0193a1b2-0000-7000-8000-0000000000c1';
const ASSET_2 = '0193a1b2-0000-7000-8000-0000000000c2';
const NEW_BOARD = '0193a1b2-0000-7000-8000-0000000000d1';
const UPLOADED = '0193a1b2-0000-7000-8000-0000000000e1';

const BYTES = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

function image(id: string, assetId: string, index: string): Element {
  return {
    id,
    type: 'image',
    pageId: PAGE,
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

function boardDoc(...elements: Element[]): CanvasDocument {
  const d = createDocument({ boardId: BOARD, firstPageId: PAGE, now: '2026-12-07T09:00:00Z' });
  return {
    ...d,
    pages: { ...d.pages, [PAGE_2]: createPage(PAGE_2) },
    pageOrder: [PAGE, PAGE_2],
    elements: Object.fromEntries(elements.map((e) => [e.id, e])),
  };
}

function sequentialV7(): () => string {
  let n = 0;
  return () => `0193a1b2-0000-7000-8000-${(++n).toString(16).padStart(12, '0')}`;
}

interface Call {
  method: string;
  path: string;
  body: unknown;
  ifMatch: string | null;
}

/** Test-only scripted server: asset metadata and content, POST /boards, PUT and DELETE. */
function server(script: { content?: Record<string, number>; putStatus?: number } = {}) {
  const calls: Call[] = [];
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace('/api/v1', '');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    calls.push({ method, path, body, ifMatch: new Headers(init?.headers).get('If-Match') });
    const asset = /^\/assets\/([^/]+)(\/content)?$/.exec(path);
    if (method === 'GET' && asset?.[1]) {
      const status = script.content?.[asset[1]] ?? 200;
      if (asset[2]) {
        return Promise.resolve(
          status === 200 ? new Response(BYTES, { status }) : new Response(null, { status }),
        );
      }
      return Promise.resolve(
        json({ id: asset[1], mimeType: 'image/png', originalFilename: 'cat.png', byteSize: 8 }),
      );
    }
    if (method === 'POST' && path === '/boards') {
      const title = (body as { title: string }).title;
      return Promise.resolve(
        json(
          {
            id: NEW_BOARD,
            title,
            createdAt: 'now',
            updatedAt: 'now',
            revision: 1,
            thumbnailUrl: null,
            pageCount: 1,
          },
          201,
        ),
      );
    }
    if (method === 'PUT') {
      const status = script.putStatus ?? 200;
      return Promise.resolve(
        status === 200
          ? json({ revision: 2, updatedAt: 'now' })
          : new Response(JSON.stringify({ status, code: 'INTERNAL_ERROR' }), {
              status,
              headers: { 'Content-Type': 'application/problem+json' },
            }),
      );
    }
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  const client = createApiClient({
    fetch: fetch as typeof globalThis.fetch,
    readCookie: () => 't',
  });
  return { client, calls, fetch: fetch as typeof globalThis.fetch };
}

function api(
  doc: CanvasDocument,
  options: {
    script?: Parameters<typeof server>[0];
    controller?: Partial<CanvasController> | null;
    uploader?: AssetUpload;
  } = {},
) {
  const backend = server(options.script);
  const engine = { doc, newId: sequentialV7() } as unknown as EngineCore;
  const deps: BoardFileDeps = {
    engine,
    client: backend.client,
    controller: () =>
      options.controller === null ? null : (options.controller as CanvasController),
    pageOnScreen: () => PAGE,
    layoutText: () => {
      throw new Error('no text in these boards');
    },
    resolveAsset: () => Promise.resolve(null),
    fetch: backend.fetch,
    ...(options.uploader
      ? { uploader: () => Promise.resolve(options.uploader as AssetUpload) }
      : {}),
  };
  return { files: createBoardFileApi(deps), calls: backend.calls };
}

const boardFileOf = (text: string) => new File([text], 'lesson.board.json');

describe('page pictures', () => {
  it('exports every page in order for printing, and the page on screen for export', async () => {
    const exportPng = vi.fn((opts: { pageId: string }) =>
      Promise.resolve({ blob: new Blob([opts.pageId]), width: 1, height: 1, pixelRatio: 1 }),
    );
    const { files } = api(boardDoc(), { controller: { exportPng } });
    const pngs = await files.pagePngs();
    expect(pngs).toHaveLength(2);
    expect(exportPng.mock.calls.map(([o]) => o.pageId)).toEqual([PAGE, PAGE_2]);
    await files.pagePng();
    expect(exportPng).toHaveBeenLastCalledWith({ pageId: PAGE });
  });

  it('fails plainly while the canvas is not running', async () => {
    const { files } = api(boardDoc(), { controller: null });
    await expect(files.pagePng()).rejects.toThrow(/not running/);
  });
});

describe('saving a board file (board-file-format §6)', () => {
  it('embeds each picture with its stored metadata', async () => {
    const { files, calls } = api(
      boardDoc(image('0193a1b2-0000-7000-8000-0000000000f1', ASSET, 'a0')),
    );
    const outcome = await files.boardFile({ title: 'Fractions', withAssets: true });
    if (!outcome.ok) throw new Error(outcome.reason);
    expect(outcome.missing).toBe(0);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `GET /assets/${ASSET}`,
      `GET /assets/${ASSET}/content`,
    ]);
    const plan = planImport(await outcome.blob.text(), { newId: sequentialV7() });
    expect(plan.title).toBe('Fractions');
    expect(plan.assetsToUpload).toHaveLength(1);
    expect(plan.assetsToUpload[0]).toMatchObject({
      mimeType: 'image/png',
      originalFilename: 'cat.png',
    });
  });

  it('leaves out pictures it cannot fetch, and says how many', async () => {
    const { files } = api(
      boardDoc(
        image('0193a1b2-0000-7000-8000-0000000000f1', ASSET, 'a0'),
        image('0193a1b2-0000-7000-8000-0000000000f2', ASSET_2, 'a1'),
      ),
      { script: { content: { [ASSET_2]: 404 } } },
    );
    const outcome = await files.boardFile({ title: 'Fractions', withAssets: true });
    expect(outcome).toMatchObject({ ok: true, missing: 1 });
  });

  it('fetches nothing when saving without pictures', async () => {
    const { files, calls } = api(
      boardDoc(image('0193a1b2-0000-7000-8000-0000000000f1', ASSET, 'a0')),
    );
    const outcome = await files.boardFile({ title: 'Fractions', withAssets: false });
    expect(outcome).toMatchObject({ ok: true, missing: 0 });
    expect(calls).toEqual([]);
  });

  it('offers the file without pictures when there are too many to embed', async () => {
    const many = Array.from({ length: BOARD_FILE_LIMITS.maxEmbeddedAssets + 1 }, (_, i) => {
      const n = (i + 1).toString(16).padStart(4, '0');
      return image(
        `0193a1b2-0000-7000-8000-0000000a${n}00`,
        `0193a1b2-0000-7000-8000-0000000b${n}00`,
        `a${n}`,
      );
    });
    const { files, calls } = api(boardDoc(...many));
    await expect(files.boardFile({ title: 'Big', withAssets: true })).resolves.toEqual({
      ok: false,
      reason: 'too-many-assets',
    });
    expect(calls).toEqual([]);
  });
});

describe('opening a board file (board-file-format §4)', () => {
  const source = boardDoc(image('0193a1b2-0000-7000-8000-0000000000f1', ASSET, 'a0'));
  const withPicture = serializeBoardFile(source, {
    title: 'Fractions',
    assets: {
      [ASSET]: embedAssetBytes(BYTES, { mimeType: 'image/png', originalFilename: 'cat.png' }),
    },
  });

  it('uploads the pictures, then creates the board and saves it on revision 1', async () => {
    const upload = vi.fn(() => Promise.resolve({ id: UPLOADED }));
    const { files, calls } = api(boardDoc(), { uploader: { upload } });
    const outcome = await files.openBoardFile(boardFileOf(withPicture));
    expect(outcome).toEqual({ ok: true, boardId: NEW_BOARD, title: 'Fractions', unresolved: 0 });
    expect(upload).toHaveBeenCalledWith(expect.any(Blob), 'cat.png');
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /boards',
      `PUT /boards/${NEW_BOARD}/document`,
    ]);
    const put = calls[1];
    expect(put?.ifMatch).toBe('"1"');
    const saved = put?.body as CanvasDocument;
    expect(saved.boardId).toBe(NEW_BOARD);
    expect(Object.values(saved.elements).map((e) => (e as { assetId?: string }).assetId)).toEqual([
      UPLOADED,
    ]);
    // Fresh ids: nothing of the source board's ids is reused.
    expect(Object.keys(saved.elements)).not.toContain('0193a1b2-0000-7000-8000-0000000000f1');
  });

  it('counts the pictures whose upload was refused', async () => {
    const upload = vi.fn(() => Promise.reject(new Error('415')));
    const { files } = api(boardDoc(), { uploader: { upload } });
    await expect(files.openBoardFile(boardFileOf(withPicture))).resolves.toMatchObject({
      ok: true,
      unresolved: 1,
    });
  });

  it('removes the new board again when its document cannot be saved', async () => {
    const upload = vi.fn(() => Promise.resolve({ id: UPLOADED }));
    const { files, calls } = api(boardDoc(), { uploader: { upload }, script: { putStatus: 500 } });
    await expect(files.openBoardFile(boardFileOf(withPicture))).resolves.toEqual({
      ok: false,
      reason: 'not-saved',
    });
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: `/boards/${NEW_BOARD}` });
  });

  it('refuses files that are not board files or are too big, before touching the server', async () => {
    const { files, calls } = api(boardDoc());
    await expect(files.openBoardFile(boardFileOf('not json'))).resolves.toEqual({
      ok: false,
      reason: 'not-a-board-file',
    });
    await expect(files.openBoardFile(boardFileOf('{"format":"something-else"}'))).resolves.toEqual({
      ok: false,
      reason: 'not-a-board-file',
    });
    const huge = { size: BOARD_FILE_LIMITS.maxFileBytes + 1, text: () => Promise.resolve('') };
    await expect(files.openBoardFile(huge as unknown as File)).resolves.toEqual({
      ok: false,
      reason: 'too-large',
    });
    expect(calls).toEqual([]);
  });
});
