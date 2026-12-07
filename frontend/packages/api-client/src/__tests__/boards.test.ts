import { describe, expect, it } from 'vitest';
import {
  assetContentPath,
  boardListQueryKey,
  createApiClient,
  createBoard,
  deleteBoard,
  fetchBoard,
  fetchBoardDocument,
  fetchBoards,
  parseRevisionEtag,
  putBoardDocument,
  renameBoard,
} from '../index';
import { cookieJar, json, noContent, problem, scriptedFetch } from './helpers';

const ID = '0193a1b2-0000-7000-8000-00000000000a';
const summary = {
  id: ID,
  title: 'Week 3 — Fractions',
  createdAt: '2026-11-20T09:00:00Z',
  updatedAt: '2026-11-21T08:12:44Z',
  revision: 37,
  thumbnailUrl: null,
};
const board = { ...summary, pageCount: 1 };

function client(...responders: Parameters<typeof scriptedFetch>) {
  const scripted = scriptedFetch(...responders);
  const { readCookie } = cookieJar({ 'XSRF-TOKEN': 'token' });
  return { api: createApiClient({ fetch: scripted.fetch, readCookie }), calls: scripted.calls };
}

describe('boards (API contract §4)', () => {
  it('lists boards with page, size and a trimmed search', async () => {
    const { api, calls } = client(() =>
      json({ items: [summary], page: 0, size: 20, totalItems: 1 }),
    );
    const page = await fetchBoards(api, { q: '  fractions ', size: 20 });
    expect(page.items).toEqual([summary]);
    expect(calls[0]?.url).toBe('/api/v1/boards?page=0&size=20&q=fractions');
    expect(boardListQueryKey({ q: 'x' })).toEqual([
      'boards',
      'list',
      { q: 'x', page: 0, size: 20 },
    ]);
  });

  it('rejects a list the contract does not describe', async () => {
    const { api } = client(() => json({ items: [{ id: 1 }], page: 0, size: 20, totalItems: 1 }));
    await expect(fetchBoards(api)).rejects.toMatchObject({ code: 'UNEXPECTED_RESPONSE' });
  });

  it('creates, reads, renames and deletes, with CSRF on the writes', async () => {
    const { api, calls } = client(
      () => json(board, 201),
      () => json(board),
      () => json({ ...board, title: 'Renamed' }),
      noContent,
    );
    await expect(createBoard(api, 'Week 3 — Fractions')).resolves.toEqual(board);
    await expect(fetchBoard(api, ID)).resolves.toEqual(board);
    await expect(renameBoard(api, ID, 'Renamed')).resolves.toMatchObject({ title: 'Renamed' });
    await expect(deleteBoard(api, ID)).resolves.toBeUndefined();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST /api/v1/boards',
      `GET /api/v1/boards/${ID}`,
      `PATCH /api/v1/boards/${ID}`,
      `DELETE /api/v1/boards/${ID}`,
    ]);
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ title: 'Week 3 — Fractions' });
    expect(calls[2]?.headers.get('X-XSRF-TOKEN')).toBe('token');
  });

  it('never puts something that is not a board id into a path', async () => {
    const { api, calls } = client(() => json(board));
    await expect(fetchBoard(api, '../users')).rejects.toThrow(TypeError);
    expect(calls).toHaveLength(0);
  });
});

describe('board document', () => {
  it('reads the revision from the ETag', async () => {
    const doc = { schemaVersion: 1, boardId: ID };
    const { api, calls } = client(() => json(doc, 200, { ETag: '"7"' }));
    await expect(fetchBoardDocument(api, ID)).resolves.toEqual({ doc, revision: 7 });
    expect(calls[0]?.url).toBe(`/api/v1/boards/${ID}/document`);
  });

  it('refuses a document without a usable ETag', async () => {
    const { api } = client(() => json({ schemaVersion: 1 }));
    await expect(fetchBoardDocument(api, ID)).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('parses ETags strictly', () => {
    expect(parseRevisionEtag('"12"')).toBe(12);
    expect(parseRevisionEtag('W/"3"')).toBe(3);
    for (const bad of [null, '', '12', '"0"', '"-1"', '"1.5"', '"abc"', '"1", "2"']) {
      expect(parseRevisionEtag(bad), String(bad)).toBeUndefined();
    }
  });

  it('saves with If-Match and returns the 200 body', async () => {
    const { api, calls } = client(() =>
      json({ revision: 8, updatedAt: '2026-12-06T10:00:00Z' }, 200, { ETag: '"8"' }),
    );
    const result = await putBoardDocument(api, ID, { schemaVersion: 1 }, 7);
    expect(result).toEqual({ revision: 8, updatedAt: '2026-12-06T10:00:00Z' });
    expect(calls[0]?.method).toBe('PUT');
    expect(calls[0]?.headers.get('If-Match')).toBe('"7"');
    expect(calls[0]?.headers.get('Content-Type')).toBe('application/json');
  });

  it('keeps the 412 problem members for the caller', async () => {
    const { api } = client(() => problem(412, { code: 'REVISION_MISMATCH', currentRevision: 9 }));
    await expect(putBoardDocument(api, ID, {}, 7)).rejects.toMatchObject({
      status: 412,
      code: 'REVISION_MISMATCH',
      currentRevision: 9,
    });
  });

  it('refuses to send a save without a valid base revision', async () => {
    const { api, calls } = client(() => json({}));
    await expect(putBoardDocument(api, ID, {}, 0)).rejects.toThrow(TypeError);
    expect(calls).toHaveLength(0);
  });
});

describe('asset content', () => {
  it('is a same-origin API path for asset ids only', () => {
    expect(assetContentPath(ID)).toBe(`/api/v1/assets/${ID}/content`);
    expect(assetContentPath('https://evil.example/x')).toBeNull();
    expect(assetContentPath('../boards')).toBeNull();
  });
});
