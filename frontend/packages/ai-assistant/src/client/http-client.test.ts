import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiClientError } from '../protocol/errors';
import type { PostAiMessageRequest } from '../protocol/schemas';
import type { AiStreamItem } from '../sse/stream-decoder';
import { fixtureJson, fixtureText, randomByteChunks } from '../test-support/fixtures';
import { createHttpAiClient } from './http-client';
import type { AiHttpTransport } from './types';

type Init = Parameters<AiHttpTransport['request']>[0];
const request = fixtureJson('post-message.request.worked-example') as PostAiMessageRequest;

function streamResponse(chunks: Uint8Array[], keepOpen = false): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(c);
      if (!keepOpen) controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
  });
}

const problemResponse = (status: number, name: string) =>
  new Response(fixtureText(name), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });

function transport(respond: (init: Init) => Response | Promise<Response>) {
  const calls: Init[] = [];
  const t: AiHttpTransport = {
    request: async (init) => {
      calls.push(init);
      return respond(init);
    },
  };
  return { t, calls };
}

async function collect(it: AsyncIterable<AiStreamItem>): Promise<AiStreamItem[]> {
  const out: AiStreamItem[] = [];
  for await (const item of it) out.push(item);
  return out;
}

afterEach(() => vi.useRealTimers());

describe('createHttpAiClient', () => {
  it('posts a validated request to the contract path and decodes the stream', async () => {
    const { t, calls } = transport(() =>
      streamResponse(randomByteChunks(fixtureText('stream.worked-example'), 7)),
    );
    const items = await collect(
      createHttpAiClient({ transport: t }).sendMessage('c1', request, {}),
    );
    expect(items.map((i) => i.kind)).toEqual(['delta', 'delta', 'proposal', 'done']);
    expect(calls[0]).toMatchObject({
      method: 'POST',
      path: '/ai/conversations/c1/messages',
      accept: 'text/event-stream',
      body: request,
    });
  });

  it('never calls the transport for an invalid request', async () => {
    const { t, calls } = transport(() => streamResponse([]));
    const it = createHttpAiClient({ transport: t }).sendMessage(
      'c1',
      { ...request, text: ' ' },
      {},
    );
    await expect(collect(it)).rejects.toBeInstanceOf(AiClientError);
    expect(calls).toHaveLength(0);
  });

  it('turns a pre-stream problem response into a typed failure', async () => {
    const { t } = transport(() => problemResponse(429, 'problem.rate-limited.per-minute'));
    const err = await collect(
      createHttpAiClient({ transport: t }).sendMessage('c1', request, {}),
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiClientError);
    expect((err as AiClientError).failure).toMatchObject({
      source: 'http',
      status: 429,
      retryAfterSeconds: 23,
    });
  });

  it('treats a 200 that is not an event stream as a protocol error', async () => {
    const { t } = transport(
      () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    const err = await collect(
      createHttpAiClient({ transport: t }).sendMessage('c1', request, {}),
    ).catch((e: unknown) => e);
    expect((err as AiClientError).failure.code).toBe('PROTOCOL_ERROR');
  });

  // A raw streaming transport (CR-A6-1) does not check 2xx bodies, so the client must.
  it.each([
    ['a 204 with no body', () => new Response(null, { status: 204 })],
    [
      'an event-stream 200 with a null body',
      () =>
        new Response(null, {
          status: 200,
          headers: { 'content-type': 'text/event-stream; charset=utf-8' },
        }),
    ],
  ])('treats %s as a protocol error', async (_name, respond) => {
    const { t } = transport(respond);
    const err = await collect(
      createHttpAiClient({ transport: t }).sendMessage('c1', request, {}),
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiClientError);
    expect((err as AiClientError).failure.code).toBe('PROTOCOL_ERROR');
  });

  it('aborts the request on cancel and yields ABORTED', async () => {
    const text =
      'id: 1\nevent: delta\ndata: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011","blockIndex":0,"text":"Hi"}\n\n';
    const { t, calls } = transport(() => streamResponse([new TextEncoder().encode(text)], true));
    const controller = new AbortController();
    const items: AiStreamItem[] = [];
    for await (const item of createHttpAiClient({ transport: t }).sendMessage('c1', request, {
      signal: controller.signal,
    })) {
      items.push(item);
      if (item.kind === 'delta') controller.abort();
    }
    expect(items.map((i) => i.kind)).toEqual(['delta', 'failure']);
    expect(items[1]).toMatchObject({ failure: { code: 'ABORTED' } });
    expect(calls[0]?.signal?.aborted).toBe(true);
  });

  it('reports STREAM_INTERRUPTED when nothing arrives within the idle timeout', async () => {
    const { t } = transport(() => streamResponse([new TextEncoder().encode(': open\n\n')], true));
    const items = await collect(
      createHttpAiClient({ transport: t, idleTimeoutMs: 20 }).sendMessage('c1', request, {}),
    );
    expect(items).toEqual([
      { kind: 'failure', failure: expect.objectContaining({ code: 'STREAM_INTERRUPTED' }) },
    ]);
  });

  it('validates JSON endpoints', async () => {
    const ok = transport(() => Response.json(fixtureJson('list-conversations.response')));
    const page = await createHttpAiClient({ transport: ok.t }).listConversations({
      boardId: 'b',
      size: 5,
    });
    expect(page.totalItems).toBe(2);
    expect(ok.calls[0]).toMatchObject({
      method: 'GET',
      path: '/ai/conversations',
      query: { boardId: 'b', size: '5' },
    });

    const bad = transport(() => Response.json({ items: 'nope' }));
    const err = await createHttpAiClient({ transport: bad.t })
      .getConversation('x')
      .catch((e: unknown) => e);
    expect((err as AiClientError).failure.code).toBe('PROTOCOL_ERROR');

    const disabled = transport(() => problemResponse(503, 'problem.feature-disabled'));
    const err2 = await createHttpAiClient({ transport: disabled.t })
      .createConversation(fixtureJson('create-conversation.request') as never)
      .catch((e: unknown) => e);
    expect((err2 as AiClientError).failure.userMessage).toBe(
      'AI assistant is not configured on this server.',
    );
  });
});
