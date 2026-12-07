import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequestStream, createApiClient } from '../index';
import { cookieJar, problem, scriptedFetch } from './helpers';

/** A response whose body arrives in chunks, like a server-sent event stream. */
function eventStream(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status, headers: { 'Content-Type': 'text/event-stream' } });
}

async function readAll(response: Response): Promise<string> {
  if (!response.body) throw new Error('No body');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    text += decoder.decode(value, { stream: true });
  }
}

const SSE_ACCEPT = 'text/event-stream, application/problem+json';

describe('requestStream (CR-A6-1): raw streaming helper', () => {
  it('is exported for the app as apiRequestStream', () => {
    expect(typeof apiRequestStream).toBe('function');
  });

  it('resolves with the unread 2xx Response so the caller can stream the body', async () => {
    const { fetch, calls } = scriptedFetch(() =>
      eventStream(['event: delta\ndata: {"t":"Hel', 'lo"}\n\n', 'event: done\ndata: {}\n\n']),
    );
    const { readCookie } = cookieJar({ 'XSRF-TOKEN': 'tok' });
    const client = createApiClient({ fetch, readCookie });

    const response = await client.requestStream('/ai/conversations/c1/messages', {
      method: 'POST',
      json: { text: 'Hi' },
      headers: { Accept: SSE_ACCEPT },
    });

    expect(response.bodyUsed).toBe(false);
    expect(response.headers.get('Content-Type')).toBe('text/event-stream');
    expect(await readAll(response)).toBe(
      'event: delta\ndata: {"t":"Hello"}\n\nevent: done\ndata: {}\n\n',
    );
    expect(calls[0]).toMatchObject({
      url: '/api/v1/ai/conversations/c1/messages',
      method: 'POST',
      credentials: 'same-origin',
      body: '{"text":"Hi"}',
    });
    expect(calls[0]?.headers.get('Accept')).toBe(SSE_ACCEPT);
    expect(calls[0]?.headers.get('Content-Type')).toBe('application/json');
    expect(calls[0]?.headers.get('X-XSRF-TOKEN')).toBe('tok');
  });

  it('primes CSRF first when the cookie is missing, like every unsafe request', async () => {
    const { jar, readCookie } = cookieJar();
    const { fetch, calls } = scriptedFetch(
      () => {
        jar.set('XSRF-TOKEN', 'primed');
        return new Response(null, { status: 204 });
      },
      () => eventStream(['data: x\n\n']),
    );
    const client = createApiClient({ fetch, readCookie });
    await client.requestStream('/ai/x', { method: 'POST', json: {} });
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/auth/csrf', '/api/v1/ai/x']);
    expect(calls[1]?.headers.get('X-XSRF-TOKEN')).toBe('primed');
  });

  it('rejects a problem+json error with ApiError and never hands the error body to the caller', async () => {
    const { fetch } = scriptedFetch(() =>
      problem(429, { code: 'RATE_LIMITED', title: 'Too many requests' }, { 'Retry-After': '30' }),
    );
    const client = createApiClient({ fetch, readCookie: () => 'tok' });
    const error = await client
      .requestStream('/ai/x', { method: 'POST', json: {} })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('re-primes and retries once on 403 CSRF_INVALID', async () => {
    const { jar, readCookie } = cookieJar({ 'XSRF-TOKEN': 'stale' });
    const { fetch, calls } = scriptedFetch(
      () => problem(403, { code: 'CSRF_INVALID' }),
      () => {
        jar.set('XSRF-TOKEN', 'fresh');
        return new Response(null, { status: 204 });
      },
      () => eventStream(['data: ok\n\n']),
    );
    const client = createApiClient({ fetch, readCookie });
    const response = await client.requestStream('/ai/x', { method: 'POST', json: {} });
    expect(await readAll(response)).toBe('data: ok\n\n');
    expect(calls).toHaveLength(3);
    expect(calls[2]?.headers.get('X-XSRF-TOKEN')).toBe('fresh');
  });

  it('does not retry a second CSRF_INVALID', async () => {
    const { jar, readCookie } = cookieJar({ 'XSRF-TOKEN': 'stale' });
    const { fetch, calls } = scriptedFetch(
      () => problem(403, { code: 'CSRF_INVALID' }),
      () => {
        jar.set('XSRF-TOKEN', 'fresh');
        return new Response(null, { status: 204 });
      },
      () => problem(403, { code: 'CSRF_INVALID' }),
    );
    const client = createApiClient({ fetch, readCookie });
    const error = await client
      .requestStream('/ai/x', { method: 'POST', json: {} })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: 'CSRF_INVALID' });
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/ai/x', '/api/v1/auth/csrf', '/api/v1/ai/x']);
  });

  it('sends the default JSON Accept header when the caller sets none', async () => {
    const { fetch, calls } = scriptedFetch(() => eventStream(['data: x\n\n']));
    const client = createApiClient({ fetch, readCookie: () => 'tok' });
    const response = await client.requestStream('/ai/x');
    await response.body?.cancel();
    expect(calls[0]?.headers.get('Accept')).toBe('application/json, application/problem+json');
  });

  it('notifies the 401 handlers', async () => {
    const { fetch } = scriptedFetch(() => problem(401, { code: 'UNAUTHENTICATED' }));
    const client = createApiClient({ fetch, readCookie: () => 'tok' });
    const handler = vi.fn();
    client.onUnauthorized(handler);
    await expect(
      client.requestStream('/ai/x', { method: 'POST', json: {} }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('passes the AbortSignal through and rethrows an abort unchanged', async () => {
    const controller = new AbortController();
    const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.signal).toBe(controller.signal);
      controller.abort();
      throw new DOMException('The operation was aborted.', 'AbortError');
    });
    const client = createApiClient({
      fetch: fetch as unknown as typeof globalThis.fetch,
      readCookie: () => 'tok',
    });
    const error = await client
      .requestStream('/ai/x', { method: 'POST', json: {}, signal: controller.signal })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe('AbortError');
  });

  it('maps a network failure to NETWORK_ERROR', async () => {
    const client = createApiClient({
      fetch: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
      readCookie: () => 'tok',
    });
    await expect(client.requestStream('/ai/x')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
    });
  });

  it('keeps API paths relative to the origin', async () => {
    const { fetch, calls } = scriptedFetch(() => eventStream([]));
    const client = createApiClient({ fetch });
    await expect(client.requestStream('https://evil.example/x')).rejects.toThrow(TypeError);
    expect(calls).toHaveLength(0);
  });
});
