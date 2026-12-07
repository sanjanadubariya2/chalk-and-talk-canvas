import { describe, expect, it, vi } from 'vitest';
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
import { json, noContent, problem, scriptedFetch } from './helpers';

const ID = '0193a1b2-0000-7000-8000-000000000042';
const summary = {
  id: ID,
  title: 'Fractions',
  createdAt: '2026-12-06T09:00:00Z',
  updatedAt: '2026-12-06T10:00:00Z',
  revision: 3,
  thumbnailUrl: null,
};
const board = { ...summary, pageCount: 2 };

function client(...responders: Parameters<typeof scriptedFetch>) {
  const scripted = scriptedFetch(...responders);
  return {
    c: createApiClient({ fetch: scripted.fetch, readCookie: () => 'tok' }),
    calls: scripted.calls,
  };
}

describe('boards API (API contract §4)', () => {
  it('lists boards with page, size and a trimmed search, and checks the page shape', async () => {
    const { c, calls } = client(() => json({ items: [summary], page: 0, size: 20, totalItems: 1 }));
    await expect(fetchBoards(c, { q: '  frac  ' })).resolves.toEqual({
      items: [summary],
      page: 0,
      size: 20,
      totalItems: 1,
    });
    expect(calls[0]?.url).toBe('/api/v1/boards?page=0&size=20&q=frac');

    const noSearch = client(() => json({ items: [], page: 1, size: 48, totalItems: 0 }));
    await fetchBoards(noSearch.c, { page: 1, size: 48, q: '   ' });
    expect(noSearch.calls[0]?.url).toBe('/api/v1/boards?page=1&size=48');
  });

  it('rejects a list the contract does not describe', async () => {
    const { c } = client(() =>
      json({ items: [{ ...summary, title: 7 }], page: 0, size: 20, totalItems: 1 }),
    );
    await expect(fetchBoards(c)).rejects.toMatchObject({ code: 'UNEXPECTED_RESPONSE' });
  });

  it('keys lists by search, page and size', () => {
    expect(boardListQueryKey({ q: 'a' })).toEqual([
      'boards',
      'list',
      { q: 'a', page: 0, size: 20 },
    ]);
  });

  it('creates, reads, renames and deletes a board with CSRF on writes', async () => {
    const { c, calls } = client(
      () => json(board, 201),
      () => json(board),
      () => json({ ...board, title: 'Decimals' }),
      noContent,
    );
    await expect(createBoard(c, 'Fractions')).resolves.toEqual(board);
    await expect(fetchBoard(c, ID)).resolves.toEqual(board);
    await expect(renameBoard(c, ID, 'Decimals')).resolves.toMatchObject({ title: 'Decimals' });
    await expect(deleteBoard(c, ID)).resolves.toBeUndefined();
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'POST /api/v1/boards',
      `GET /api/v1/boards/${ID}`,
      `PATCH /api/v1/boards/${ID}`,
      `DELETE /api/v1/boards/${ID}`,
    ]);
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ title: 'Fractions' });
    expect(calls[0]?.headers.get('X-XSRF-TOKEN')).toBe('tok');
    expect(calls[2]?.headers.get('X-XSRF-TOKEN')).toBe('tok');
  });

  it('never puts anything but a UUID into a board path', async () => {
    const { c, calls } = client(() => json(board));
    await expect(fetchBoard(c, '../auth/me')).rejects.toThrow(TypeError);
    await expect(deleteBoard(c, 'demo')).rejects.toThrow(TypeError);
    expect(calls).toHaveLength(0);
  });

  it('passes server problems through as ApiError', async () => {
    const { c } = client(() =>
      problem(400, { code: 'VALIDATION_FAILED', errors: [{ field: 'title', message: 'blank' }] }),
    );
    await expect(createBoard(c, ' ')).rejects.toMatchObject({
      status: 400,
      fieldErrors: [{ field: 'title', message: 'blank' }],
    });
  });
});

describe('board documents (API contract §4, persistence.md §9)', () => {
  it('reads the revision from the ETag', () => {
    expect(parseRevisionEtag('"7"')).toBe(7);
    expect(parseRevisionEtag('W/"12"')).toBe(12);
    for (const bad of [null, '', '7', '"0"', '"-1"', '"abc"', '"1.5"']) {
      expect(parseRevisionEtag(bad), String(bad)).toBeUndefined();
    }
  });

  it('loads the document without the cache and with its revision', async () => {
    const doc = { schemaVersion: 1, boardId: ID };
    const { c, calls } = client(() => json(doc, 200, { ETag: '"5"' }));
    await expect(fetchBoardDocument(c, ID)).resolves.toEqual({ doc, revision: 5 });
    expect(calls[0]?.url).toBe(`/api/v1/boards/${ID}/document`);

    const noEtag = client(() => json(doc));
    await expect(fetchBoardDocument(noEtag.c, ID)).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('saves with If-Match on the base revision and returns the new revision', async () => {
    const { c, calls } = client(() => json({ revision: 6, updatedAt: '2026-12-06T10:00:00Z' }));
    await expect(putBoardDocument(c, ID, { schemaVersion: 1 }, 5)).resolves.toEqual({
      revision: 6,
      updatedAt: '2026-12-06T10:00:00Z',
    });
    expect(calls[0]?.method).toBe('PUT');
    expect(calls[0]?.headers.get('If-Match')).toBe('"5"');
    await expect(putBoardDocument(c, ID, {}, 0)).rejects.toThrow(TypeError);
  });

  it('passes a 412 through with the current revision', async () => {
    const { c } = client(() => problem(412, { code: 'REVISION_CONFLICT', currentRevision: 9 }));
    await expect(putBoardDocument(c, ID, {}, 5)).rejects.toMatchObject({
      status: 412,
      currentRevision: 9,
    });
  });

  it('leaves a 401 on the document to the board, not the global sign-in redirect', async () => {
    const { c } = client(() => problem(401, { code: 'UNAUTHENTICATED' }));
    const onUnauthorized = vi.fn();
    c.onUnauthorized(onUnauthorized);
    await expect(putBoardDocument(c, ID, {}, 5)).rejects.toMatchObject({ status: 401 });
    await expect(fetchBoardDocument(c, ID)).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('builds same-origin asset URLs for asset ids only', () => {
    expect(assetContentPath(ID)).toBe(`/api/v1/assets/${ID}/content`);
    expect(assetContentPath('https://evil.example/x.png')).toBeNull();
  });
});
