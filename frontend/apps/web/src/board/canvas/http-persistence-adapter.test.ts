import { ApiError, createApiClient } from '@cat/api-client';
import { PersistenceError, type CanvasDocument } from '@cat/canvas-engine';
import { describe, expect, it } from 'vitest';
import { createHttpPersistenceAdapter, toPersistenceFailure } from './http-persistence-adapter';

const ID = '0193a1b2-0000-7000-8000-00000000000a';

/** Test-only: answers every request with the same response (or failure). */
function adapterAnswering(answer: () => Response | Promise<Response>) {
  const calls: { method: string; url: string; headers: Headers }[] = [];
  const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      method: init?.method ?? 'GET',
      url: String(input),
      headers: new Headers(init?.headers),
    });
    return Promise.resolve().then(answer);
  };
  const client = createApiClient({
    fetch: fetch as typeof globalThis.fetch,
    readCookie: () => 't',
  });
  return { adapter: createHttpPersistenceAdapter(client), calls };
}

const problem = (status: number, members: Record<string, unknown> = {}, headers = {}) =>
  new Response(JSON.stringify({ status, ...members }), {
    status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });

const doc = { schemaVersion: 1, boardId: ID } as unknown as CanvasDocument;

async function saveFailure(answer: () => Response | Promise<Response>) {
  const { adapter } = adapterAnswering(answer);
  const error = await adapter.save(ID, doc, 3).then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(PersistenceError);
  return error as PersistenceError;
}

describe('HTTP persistence adapter (persistence.md §9)', () => {
  it('loads the document with its revision from the ETag', async () => {
    const { adapter, calls } = adapterAnswering(
      () =>
        new Response(JSON.stringify(doc), {
          headers: { 'Content-Type': 'application/json', ETag: '"4"' },
        }),
    );
    await expect(adapter.load(ID)).resolves.toEqual({ doc, revision: 4 });
    expect(calls[0]).toMatchObject({ method: 'GET', url: `/api/v1/boards/${ID}/document` });
  });

  it('saves with If-Match on the base revision and resolves with the 200 body', async () => {
    const { adapter, calls } = adapterAnswering(
      () =>
        new Response(JSON.stringify({ revision: 4, updatedAt: '2026-12-06T10:00:00Z' }), {
          headers: { 'Content-Type': 'application/json', ETag: '"4"' },
        }),
    );
    await expect(adapter.save(ID, doc, 3)).resolves.toEqual({
      revision: 4,
      updatedAt: '2026-12-06T10:00:00Z',
    });
    expect(calls[0]?.method).toBe('PUT');
    expect(calls[0]?.headers.get('If-Match')).toBe('"3"');
  });

  it('maps 412 to conflict with the current revision', async () => {
    const error = await saveFailure(() =>
      problem(412, { code: 'REVISION_MISMATCH', currentRevision: 9 }),
    );
    expect(error).toMatchObject({ kind: 'conflict', status: 412, currentRevision: 9 });
    expect(error.retryable).toBe(false);
  });

  it('maps 429 to rate-limited with retryAfterMs from the body, or else the header', async () => {
    const fromBody = await saveFailure(() =>
      problem(429, { code: 'RATE_LIMITED', retryAfterSeconds: 12 }),
    );
    expect(fromBody).toMatchObject({ kind: 'rate-limited', retryAfterMs: 12_000 });
    expect(fromBody.retryable).toBe(true);
    const fromHeader = await saveFailure(() =>
      problem(429, { code: 'RATE_LIMITED' }, { 'Retry-After': '5' }),
    );
    expect(fromHeader.retryAfterMs).toBe(5_000);
  });

  it.each([
    [400, 'VALIDATION_FAILED', 'invalid'],
    [401, 'UNAUTHENTICATED', 'unauthenticated'],
    [404, 'NOT_FOUND', 'not-found'],
    [413, 'PAYLOAD_TOO_LARGE', 'too-large'],
    [422, 'VALIDATION_FAILED', 'schema-version'],
    [428, 'PRECONDITION_REQUIRED', 'precondition-required'],
  ] as const)('maps %i %s to %s, with no automatic retry', async (status, code, kind) => {
    const error = await saveFailure(() => problem(status, { code }));
    expect(error).toMatchObject({ kind, status, code });
    expect(error.retryable).toBe(false);
  });

  it.each([500, 502, 503])('maps %i to server, which is retried', async (status) => {
    const error = await saveFailure(() => problem(status, { code: 'INTERNAL_ERROR' }));
    expect(error).toMatchObject({ kind: 'server', status });
    expect(error.retryable).toBe(true);
  });

  it('maps a proxy error page (not problem+json) to server', async () => {
    const error = await saveFailure(
      () => new Response('<html>Bad gateway</html>', { status: 502 }),
    );
    expect(error.kind).toBe('server');
  });

  it('maps a 403 that survived the CSRF retry to server', async () => {
    const error = await saveFailure(() => problem(403, { code: 'CSRF_INVALID' }));
    expect(error).toMatchObject({ kind: 'server', status: 403 });
  });

  it('maps no response at all to offline', async () => {
    const error = await saveFailure(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(error.kind).toBe('offline');
    expect(error.retryable).toBe(true);
  });

  it('maps an unusable 200 (no ETag) and anything else to unknown', async () => {
    const { adapter } = adapterAnswering(
      () => new Response(JSON.stringify(doc), { headers: { 'Content-Type': 'application/json' } }),
    );
    await expect(adapter.load(ID)).rejects.toMatchObject({ kind: 'unknown' });
    expect(toPersistenceFailure(new Error('boom'))).toMatchObject({ kind: 'unknown' });
    expect(
      toPersistenceFailure(
        new ApiError({ status: 0, code: 'CSRF_UNAVAILABLE', method: 'PUT', path: '/x' }),
      ),
    ).toMatchObject({ kind: 'unknown' });
  });

  it('treats an id that cannot be a board as not found, without a request', async () => {
    const { adapter, calls } = adapterAnswering(() => new Response(null, { status: 500 }));
    await expect(adapter.load('demo')).rejects.toMatchObject({ kind: 'not-found' });
    await expect(adapter.save('demo', doc, 1)).rejects.toMatchObject({ kind: 'not-found' });
    expect(calls).toHaveLength(0);
  });
});
