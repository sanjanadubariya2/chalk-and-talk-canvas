import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient, readDocumentCookie } from '../index';
import { cookieJar, json, noContent, problem, scriptedFetch } from './helpers';

describe('apiFetch: requests and JSON', () => {
  it('prefixes /api/v1, sends cookies same-origin and parses JSON', async () => {
    const { fetch, calls } = scriptedFetch(() => json({ ok: true }));
    const client = createApiClient({ fetch, readCookie: () => undefined });

    await expect(client.fetch('/boards')).resolves.toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      url: '/api/v1/boards',
      method: 'GET',
      credentials: 'same-origin',
    });
    expect(calls[0]?.headers.get('Accept')).toBe('application/json, application/problem+json');
    expect(calls[0]?.headers.has('X-XSRF-TOKEN')).toBe(false);
  });

  it('serialises `json` bodies and resolves undefined for 204', async () => {
    const { fetch, calls } = scriptedFetch(noContent);
    const client = createApiClient({ fetch, readCookie: () => 'tok' });

    await expect(client.fetch('/boards/1', { method: 'put', json: { title: 'A' } })).resolves.toBe(
      undefined,
    );
    expect(calls[0]?.method).toBe('PUT');
    expect(calls[0]?.body).toBe('{"title":"A"}');
    expect(calls[0]?.headers.get('Content-Type')).toBe('application/json');
  });

  it('exposes the Response through request() for headers such as ETag', async () => {
    const { fetch } = scriptedFetch(() => json({ id: 'b' }, 200, { ETag: '"7"' }));
    const client = createApiClient({ fetch });
    const { data, response } = await client.request<{ id: string }>('/boards/b/document');
    expect(data.id).toBe('b');
    expect(response.headers.get('ETag')).toBe('"7"');
  });

  it('rejects absolute and protocol-relative URLs so the session never leaves the origin', async () => {
    const { fetch, calls } = scriptedFetch(() => json({}));
    const client = createApiClient({ fetch });
    await expect(client.fetch('https://evil.example/x')).rejects.toThrow(TypeError);
    await expect(client.fetch('//evil.example/x')).rejects.toThrow(TypeError);
    await expect(client.fetch('boards')).rejects.toThrow(TypeError);
    await expect(client.fetch('//evil.example/x', { method: 'POST' })).rejects.toThrow(TypeError);
    expect(calls).toHaveLength(0);
  });

  it('refuses both `json` and `body`', async () => {
    const client = createApiClient({ fetch: scriptedFetch(() => json({})).fetch });
    await expect(client.fetch('/x', { json: {}, body: 'x' })).rejects.toThrow(TypeError);
  });

  it('maps a fetch failure to NETWORK_ERROR with status 0', async () => {
    const client = createApiClient({
      fetch: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    });
    const error = await client.fetch('/system/capabilities').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR', path: '/system/capabilities' });
  });

  it('passes aborts through unchanged', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    const client = createApiClient({ fetch: vi.fn().mockRejectedValue(abort) });
    await expect(client.fetch('/boards')).rejects.toBe(abort);
  });

  it('reports a non-JSON success body (for example a proxy HTML page) as UNEXPECTED_RESPONSE', async () => {
    const html = () =>
      new Response('<html>gateway</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    const client = createApiClient({ fetch: scriptedFetch(html).fetch });
    await expect(client.fetch('/boards')).rejects.toMatchObject({ code: 'UNEXPECTED_RESPONSE' });
  });
});

describe('apiFetch: problem+json errors', () => {
  it('maps the stable code, field errors and requestId', async () => {
    const { fetch } = scriptedFetch(() =>
      problem(400, {
        title: 'Validation failed',
        detail: 'title must not be blank',
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'title', message: 'must not be blank' }, { bogus: true }],
        requestId: 'req-1',
      }),
    );
    const client = createApiClient({ fetch, readCookie: () => 't' });
    const error = (await client
      .fetch('/boards', { method: 'POST', json: {} })
      .catch((e) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.message).toBe('title must not be blank');
    expect(error.fieldErrors).toEqual([{ field: 'title', message: 'must not be blank' }]);
    expect(error.requestId).toBe('req-1');
    expect(error.problem?.title).toBe('Validation failed');
  });

  it('exposes the CC-2 members: 429 limit, retryAfterSeconds, resetsAt', async () => {
    const { fetch } = scriptedFetch(() =>
      problem(
        429,
        {
          code: 'RATE_LIMITED',
          limit: 10,
          retryAfterSeconds: 90,
          resetsAt: '2026-12-06T10:00:00Z',
        },
        { 'Retry-After': '90' },
      ),
    );
    const error = (await createApiClient({ fetch })
      .fetch('/x')
      .catch((e) => e)) as ApiError;
    expect(error).toMatchObject({
      code: 'RATE_LIMITED',
      limit: 10,
      retryAfterSeconds: 90,
      resetsAt: '2026-12-06T10:00:00Z',
    });
  });

  it('falls back to the Retry-After header when the body has no retryAfterSeconds', async () => {
    const { fetch } = scriptedFetch(() =>
      problem(429, { code: 'RATE_LIMITED' }, { 'Retry-After': '30' }),
    );
    const error = (await createApiClient({ fetch })
      .fetch('/x')
      .catch((e) => e)) as ApiError;
    expect(error.retryAfterSeconds).toBe(30);
  });

  it('exposes the CC-2 members: 409 reason and 412 currentRevision', async () => {
    const { fetch } = scriptedFetch(
      () => problem(409, { code: 'CONFLICT', reason: 'EMAIL_TAKEN' }),
      () => problem(412, { code: 'REVISION_MISMATCH', currentRevision: 38 }),
    );
    const client = createApiClient({ fetch, readCookie: () => 't' });
    const conflict = (await client.fetch('/a', { method: 'POST' }).catch((e) => e)) as ApiError;
    const mismatch = (await client.fetch('/b', { method: 'PUT' }).catch((e) => e)) as ApiError;
    expect(conflict).toMatchObject({ code: 'CONFLICT', reason: 'EMAIL_TAKEN' });
    expect(mismatch).toMatchObject({ code: 'REVISION_MISMATCH', currentRevision: 38 });
  });

  it('derives the code from the status when the body is not problem+json', async () => {
    const { fetch } = scriptedFetch(
      () => new Response('Bad gateway', { status: 502, headers: { 'Content-Type': 'text/plain' } }),
      () => new Response(null, { status: 404 }),
      () => problem(422, { title: 'Wrong schema version' }),
    );
    const client = createApiClient({ fetch });
    await expect(client.fetch('/a')).rejects.toMatchObject({
      status: 502,
      code: 'UNEXPECTED_RESPONSE',
      problem: undefined,
    });
    await expect(client.fetch('/b')).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    await expect(client.fetch('/c')).rejects.toMatchObject({
      status: 422,
      code: 'VALIDATION_FAILED',
    });
  });

  it('does not trust an unknown code string from the server', async () => {
    const { fetch } = scriptedFetch(() => problem(503, { code: 'SOMETHING_NEW' }));
    const error = (await createApiClient({ fetch })
      .fetch('/x')
      .catch((e) => e)) as ApiError;
    expect(error.code).toBe('FEATURE_DISABLED');
    expect(error.problem?.code).toBe('SOMETHING_NEW');
  });
});

describe('apiFetch: CSRF', () => {
  it('sends the XSRF-TOKEN cookie as X-XSRF-TOKEN on state-changing requests only', async () => {
    const { fetch, calls } = scriptedFetch(() => json({}));
    const client = createApiClient({ fetch, ...cookieJar({ 'XSRF-TOKEN': 'abc' }) });

    await client.fetch('/boards');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
      await client.fetch('/boards', { method });

    expect(calls.map((c) => c.headers.get('X-XSRF-TOKEN'))).toEqual([
      null,
      'abc',
      'abc',
      'abc',
      'abc',
    ]);
  });

  it('primes the cookie through GET /auth/csrf when it is missing', async () => {
    const { jar, readCookie } = cookieJar();
    const { fetch, calls } = scriptedFetch(
      () => {
        jar.set('XSRF-TOKEN', 'primed');
        return noContent();
      },
      () => json({ id: 'b' }, 201),
    );
    const client = createApiClient({ fetch, readCookie });

    await expect(
      client.fetch('/boards', { method: 'POST', json: { title: 'x' } }),
    ).resolves.toEqual({ id: 'b' });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /api/v1/auth/csrf',
      'POST /api/v1/boards',
    ]);
    expect(calls[1]?.headers.get('X-XSRF-TOKEN')).toBe('primed');
  });

  it('shares one priming request between concurrent mutations', async () => {
    const { jar, readCookie } = cookieJar();
    const { fetch, calls } = scriptedFetch(
      async () => {
        await Promise.resolve();
        jar.set('XSRF-TOKEN', 't');
        return noContent();
      },
      () => noContent(),
    );
    const client = createApiClient({ fetch, readCookie });
    await Promise.all([
      client.fetch('/a', { method: 'POST' }),
      client.fetch('/b', { method: 'POST' }),
    ]);
    expect(calls.filter((c) => c.url.endsWith('/auth/csrf'))).toHaveLength(1);
  });

  it('fails with CSRF_UNAVAILABLE when priming sets no readable cookie', async () => {
    const { fetch, calls } = scriptedFetch(noContent);
    const client = createApiClient({ fetch, readCookie: () => undefined });
    await expect(client.fetch('/boards', { method: 'POST' })).rejects.toMatchObject({
      code: 'CSRF_UNAVAILABLE',
    });
    expect(calls).toHaveLength(1);
  });

  it('reports a failed priming request as its own error', async () => {
    const { fetch } = scriptedFetch(() => problem(500, { code: 'INTERNAL_ERROR' }));
    const client = createApiClient({ fetch, readCookie: () => undefined });
    await expect(client.fetch('/boards', { method: 'POST' })).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      path: '/auth/csrf',
    });
  });

  it('on 403 CSRF_INVALID re-primes and retries once with the new token', async () => {
    const { jar, readCookie } = cookieJar({ 'XSRF-TOKEN': 'stale' });
    const { fetch, calls } = scriptedFetch(
      () => problem(403, { code: 'CSRF_INVALID' }),
      () => {
        jar.set('XSRF-TOKEN', 'fresh');
        return noContent();
      },
      () => json({ saved: true }),
    );
    const client = createApiClient({ fetch, readCookie });

    await expect(
      client.fetch('/boards/1', { method: 'PATCH', json: { title: 'B' } }),
    ).resolves.toEqual({
      saved: true,
    });
    expect(
      calls.map((c) => `${c.method} ${c.url} ${c.headers.get('X-XSRF-TOKEN') ?? '-'}`),
    ).toEqual([
      'PATCH /api/v1/boards/1 stale',
      'GET /api/v1/auth/csrf -',
      'PATCH /api/v1/boards/1 fresh',
    ]);
    expect(calls[2]?.body).toBe('{"title":"B"}');
  });

  it('retries only once: a second CSRF_INVALID is thrown', async () => {
    const { fetch, calls } = scriptedFetch(
      () => problem(403, { code: 'CSRF_INVALID' }),
      noContent,
      () => problem(403, { code: 'CSRF_INVALID' }),
    );
    const client = createApiClient({ fetch, readCookie: () => 't' });
    await expect(client.fetch('/x', { method: 'POST' })).rejects.toMatchObject({
      code: 'CSRF_INVALID',
    });
    expect(calls).toHaveLength(3);
  });

  it('reads and decodes the cookie from document.cookie', () => {
    document.cookie = 'other=1';
    document.cookie = 'XSRF-TOKEN=a%2Fb%3D';
    expect(readDocumentCookie('XSRF-TOKEN')).toBe('a/b=');
    expect(readDocumentCookie('missing')).toBeUndefined();
  });
});

describe('apiFetch: 401 handler', () => {
  it('calls registered handlers on 401 and still rejects', async () => {
    const { fetch } = scriptedFetch(() => problem(401, { code: 'UNAUTHENTICATED' }));
    const client = createApiClient({ fetch });
    const handler = vi.fn();
    client.onUnauthorized(handler);

    await expect(client.fetch('/boards')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0]?.[0]).toBeInstanceOf(ApiError);
  });

  it('skips handlers when asked, and after unsubscribe', async () => {
    const { fetch } = scriptedFetch(() => problem(401, { code: 'UNAUTHENTICATED' }));
    const client = createApiClient({ fetch });
    const handler = vi.fn();
    const off = client.onUnauthorized(handler);

    await client.fetch('/auth/me', { skipUnauthorizedHandler: true }).catch(() => undefined);
    off();
    await client.fetch('/boards').catch(() => undefined);
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not call handlers for other errors', async () => {
    const { fetch } = scriptedFetch(() => problem(404, { code: 'NOT_FOUND' }));
    const client = createApiClient({ fetch });
    const handler = vi.fn();
    client.onUnauthorized(handler);
    await client.fetch('/x').catch(() => undefined);
    expect(handler).not.toHaveBeenCalled();
  });
});
