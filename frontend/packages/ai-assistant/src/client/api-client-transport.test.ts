import { ApiError, apiErrorFromResponse, type ApiRequestInit } from '@cat/api-client';
import { describe, expect, it } from 'vitest';
import { AiClientError } from '../protocol/errors';
import type { PostAiMessageRequest } from '../protocol/schemas';
import type { AiStreamItem } from '../sse/stream-decoder';
import { fixtureJson, fixtureText } from '../test-support/fixtures';
import { createApiClientTransport, type RequestStream } from './api-client-transport';
import { createHttpAiClient } from './http-client';

const request = fixtureJson('post-message.request.worked-example') as PostAiMessageRequest;

/**
 * Behaves like `apiRequestStream` (CR-A6-1): resolves with the unread 2xx response and rejects
 * every other status with the `ApiError` that `@cat/api-client` builds from it.
 */
function fakeRequestStream(respond: (path: string, init: ApiRequestInit) => Response) {
  const calls: { path: string; init: ApiRequestInit }[] = [];
  const stream: RequestStream = async (path, init = {}) => {
    calls.push({ path, init });
    init.signal?.throwIfAborted();
    const response = respond(path, init);
    if (response.ok) return response;
    throw await apiErrorFromResponse(response, init.method ?? 'GET', path);
  };
  return { stream, calls };
}

const problem = (status: number, body: object, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ status, ...body }), {
    status,
    headers: { 'content-type': 'application/problem+json', ...headers },
  });

const eventStream = (text: string) =>
  new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream' } });

async function collect(it: AsyncIterable<AiStreamItem>): Promise<AiStreamItem[]> {
  const out: AiStreamItem[] = [];
  for await (const item of it) out.push(item);
  return out;
}

async function failureOf(promise: Promise<unknown>) {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AiClientError);
  return (error as AiClientError).failure;
}

describe('createApiClientTransport', () => {
  it('sends JSON requests with the query string and a JSON Accept that keeps problem+json', async () => {
    const page = { items: [], page: 0, size: 20, totalItems: 0 };
    const { stream, calls } = fakeRequestStream(() => Response.json(page));
    const client = createHttpAiClient({ transport: createApiClientTransport(stream) });

    await expect(client.listConversations({ page: 0, size: 20 })).resolves.toEqual(page);
    expect(calls[0]?.path).toBe('/ai/conversations?page=0&size=20');
    expect(calls[0]?.init).toMatchObject({
      method: 'GET',
      headers: { Accept: 'application/json, application/problem+json' },
    });
    expect(calls[0]?.init).not.toHaveProperty('json');
  });

  it('posts the message as JSON with an event-stream Accept and decodes the unread body', async () => {
    const { stream, calls } = fakeRequestStream(() =>
      eventStream(fixtureText('stream.worked-example')),
    );
    const client = createHttpAiClient({ transport: createApiClientTransport(stream) });
    const controller = new AbortController();

    const items = await collect(client.sendMessage('c1', request, { signal: controller.signal }));

    expect(items.map((i) => i.kind)).toEqual(['delta', 'delta', 'proposal', 'done']);
    expect(calls[0]?.path).toBe('/ai/conversations/c1/messages');
    expect(calls[0]?.init).toMatchObject({
      method: 'POST',
      headers: { Accept: 'text/event-stream, application/problem+json' },
      json: request,
    });
    expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('accepts the 204 of a delete', async () => {
    const { stream, calls } = fakeRequestStream(() => new Response(null, { status: 204 }));
    const client = createHttpAiClient({ transport: createApiClientTransport(stream) });
    await expect(client.deleteConversation('c1')).resolves.toBeUndefined();
    expect(calls[0]?.init.method).toBe('DELETE');
  });

  it('hands HTTP errors back as problem responses, so the contract messages apply', async () => {
    const { stream } = fakeRequestStream(() =>
      problem(409, { code: 'CONFLICT', reason: 'STREAM_IN_PROGRESS', title: 'Conflict' }),
    );
    const client = createHttpAiClient({ transport: createApiClientTransport(stream) });
    const failure = await failureOf(collect(client.sendMessage('c1', request, {})));
    expect(failure).toMatchObject({
      source: 'http',
      status: 409,
      code: 'CONFLICT',
      retryable: true,
      userMessage: 'Wait for the current answer to finish, or stop it.',
    });
  });

  it('keeps Retry-After from the header when the problem has no retryAfterSeconds', async () => {
    const { stream } = fakeRequestStream(() =>
      problem(429, { code: 'RATE_LIMITED', limit: 'REQUESTS_PER_MINUTE' }, { 'Retry-After': '7' }),
    );
    const client = createHttpAiClient({ transport: createApiClientTransport(stream) });
    const failure = await failureOf(collect(client.sendMessage('c1', request, {})));
    expect(failure.userMessage).toBe("You're sending messages quickly. Try again in 7 seconds.");
  });

  it('reports a disabled assistant with the contract message', async () => {
    const { stream } = fakeRequestStream(() => problem(503, { code: 'FEATURE_DISABLED' }));
    const client = createHttpAiClient({ transport: createApiClientTransport(stream) });
    const failure = await failureOf(client.listConversations());
    expect(failure).toMatchObject({ code: 'FEATURE_DISABLED', retryable: false });
  });

  it('derives the code from the status when the error body is not a problem', async () => {
    const { stream } = fakeRequestStream(
      () => new Response('<html>bad gateway</html>', { status: 502 }),
    );
    const client = createHttpAiClient({ transport: createApiClientTransport(stream) });
    const failure = await failureOf(client.listConversations());
    expect(failure).toMatchObject({ source: 'http', status: 502, retryable: true });
  });

  it('rethrows errors that are not HTTP answers: the stream is reported as interrupted', async () => {
    const offline: RequestStream = () =>
      Promise.reject(
        new ApiError({
          status: 0,
          code: 'NETWORK_ERROR',
          method: 'POST',
          path: '/ai/conversations/c1/messages',
        }),
      );
    const client = createHttpAiClient({ transport: createApiClientTransport(offline) });
    const failure = await failureOf(collect(client.sendMessage('c1', request, {})));
    expect(failure.code).toBe('STREAM_INTERRUPTED');
  });

  it('reports Stop before the response as a stop, not an error', async () => {
    const { stream } = fakeRequestStream(() => eventStream(''));
    const client = createHttpAiClient({ transport: createApiClientTransport(stream) });
    const controller = new AbortController();
    controller.abort();
    const items = await collect(client.sendMessage('c1', request, { signal: controller.signal }));
    expect(items).toEqual([
      { kind: 'failure', failure: expect.objectContaining({ code: 'ABORTED' }) },
    ]);
  });
});
