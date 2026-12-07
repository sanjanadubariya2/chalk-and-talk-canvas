import { ApiError, createApiClient } from '@cat/api-client';
import { PersistenceError } from '@cat/canvas-engine';
import { describe, expect, it } from 'vitest';
import { problemResponse } from '../../test/render-app';
import { createHttpPersistenceAdapter, toPersistenceFailure } from './http-persistence-adapter';

const ID = '0193a1b2-0000-7000-8000-000000000042';

function adapterWith(respond: (path: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { path: string; method: string; ifMatch: string | null }[] = [];
  const fetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = String(input).replace(/^\/api\/v1/, '');
    calls.push({
      path,
      method: init.method ?? 'GET',
      ifMatch: new Headers(init.headers).get('If-Match'),
    });
    return Promise.resolve(respond(path, init));
  };
  const client = createApiClient({
    fetch: fetch as typeof globalThis.fetch,
    readCookie: () => 't',
  });
  return { adapter: createHttpPersistenceAdapter(client), calls };
}

const problem = (status: number, members: Record<string, unknown> = {}) =>
  new ApiError({
    status,
    code: 'INTERNAL_ERROR',
    method: 'PUT',
    path: '/boards',
    problem: members,
  });

describe('HTTP persistence adapter (persistence.md §9)', () => {
  it('loads the document with the revision from the ETag', async () => {
    const doc = { schemaVersion: 1, boardId: ID };
    const { adapter } = adapterWith(
      () =>
        new Response(JSON.stringify(doc), {
          headers: { 'Content-Type': 'application/json', ETag: '"4"' },
        }),
    );
    await expect(adapter.load(ID)).resolves.toEqual({ doc, revision: 4 });
  });

  it('saves with If-Match and returns the new revision', async () => {
    const { adapter, calls } = adapterWith(
      () =>
        new Response(JSON.stringify({ revision: 5, updatedAt: '2026-12-07T09:00:00Z' }), {
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    await expect(adapter.save(ID, { schemaVersion: 1 } as never, 4)).resolves.toEqual({
      revision: 5,
      updatedAt: '2026-12-07T09:00:00Z',
    });
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', ifMatch: '"4"' });
  });

  it('turns a 412 into a conflict that carries the current revision', async () => {
    const { adapter } = adapterWith(() =>
      problemResponse(412, { code: 'REVISION_CONFLICT', currentRevision: 9 }),
    );
    await expect(adapter.save(ID, {} as never, 4)).rejects.toMatchObject({
      kind: 'conflict',
      status: 412,
      currentRevision: 9,
    });
  });

  it('reports an id that cannot be a board as not found, without a request', async () => {
    const { adapter, calls } = adapterWith(() => new Response(null, { status: 500 }));
    await expect(adapter.load('demo')).rejects.toMatchObject({ kind: 'not-found' });
    expect(calls).toHaveLength(0);
  });

  it('reports no connection as offline', async () => {
    const client = createApiClient({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
      readCookie: () => 't',
    });
    await expect(createHttpPersistenceAdapter(client).load(ID)).rejects.toMatchObject({
      kind: 'offline',
    });
  });
});

describe('toPersistenceFailure', () => {
  it.each([
    [400, 'invalid'],
    [401, 'unauthenticated'],
    [403, 'server'],
    [404, 'not-found'],
    [413, 'too-large'],
    [422, 'schema-version'],
    [428, 'precondition-required'],
    [500, 'server'],
    [503, 'server'],
  ])('maps status %i to %s', (status, kind) => {
    expect(toPersistenceFailure(problem(status)).kind).toBe(kind);
  });

  it('carries Retry-After on 429 as milliseconds', () => {
    const failure = toPersistenceFailure(problem(429, { retryAfterSeconds: 3 }));
    expect(failure).toMatchObject({ kind: 'rate-limited', retryAfterMs: 3000 });
  });

  it('keeps PersistenceErrors and wraps anything else as unknown', () => {
    const own = new PersistenceError('offline', 'x');
    expect(toPersistenceFailure(own)).toBe(own);
    expect(toPersistenceFailure(new Error('boom'))).toMatchObject({
      kind: 'unknown',
      message: 'boom',
    });
  });
});
