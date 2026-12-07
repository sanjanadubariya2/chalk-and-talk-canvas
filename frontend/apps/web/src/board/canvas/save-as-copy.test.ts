import { createApiClient } from '@cat/api-client';
import type { CanvasDocument } from '@cat/canvas-engine';
import { describe, expect, it } from 'vitest';
import { copyTitle, saveAsCopy } from './save-as-copy';

const ORIGINAL = '0193a1b2-0000-7000-8000-0000000000a1';
const COPY = '0193a1b2-0000-7000-8000-0000000000c3';

/** Test-only scripted server for POST /boards, PUT document and DELETE. */
function server(putStatus: number) {
  const calls: { method: string; path: string; body: unknown; ifMatch: string | null }[] = [];
  const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace('/api/v1', '');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    calls.push({ method, path, body, ifMatch: new Headers(init?.headers).get('If-Match') });
    const json = (value: unknown, status = 200) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    if (method === 'POST') {
      return Promise.resolve(
        json(
          {
            id: COPY,
            title: 'x',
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
      return Promise.resolve(
        putStatus === 200
          ? json({ revision: 2, updatedAt: 'now' })
          : new Response(JSON.stringify({ status: putStatus, code: 'INTERNAL_ERROR' }), {
              status: putStatus,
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
  return { client, calls };
}

const snapshot = { schemaVersion: 1, boardId: ORIGINAL, pages: {} } as unknown as CanvasDocument;

describe('save as a copy (persistence.md §6)', () => {
  it('creates a board, then saves the snapshot into it on its first revision', async () => {
    const { client, calls } = server(200);
    await expect(saveAsCopy(client, { snapshot: () => snapshot }, 'Fractions')).resolves.toBe(COPY);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /boards',
      `PUT /boards/${COPY}/document`,
    ]);
    expect(calls[0]?.body).toEqual({ title: 'Fractions (copy)' });
    expect(calls[1]?.body).toMatchObject({ boardId: COPY });
    expect(calls[1]?.ifMatch).toBe('"1"');
  });

  it('removes the empty copy again when the snapshot cannot be saved', async () => {
    const { client, calls } = server(500);
    await expect(saveAsCopy(client, { snapshot: () => snapshot }, 'Fractions')).rejects.toThrow();
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: `/boards/${COPY}` });
  });

  it('names the copy within the title limit', () => {
    expect(copyTitle(undefined)).toBe('Untitled board (copy)');
    const long = copyTitle('x'.repeat(200));
    expect(long).toHaveLength(200);
    expect(long.endsWith(' (copy)')).toBe(true);
  });
});
