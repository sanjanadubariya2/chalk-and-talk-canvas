/**
 * Live client for the `/api/v1/ai/**` contract (draft, revision 4).
 * Requests are validated before sending; responses are validated before use.
 */
import type { z } from 'zod';
import {
  AiClientError,
  clientFailure,
  problemToFailure,
  type AiFailure,
  type ProblemMappingOptions,
} from '../protocol/errors';
import {
  AiConversationPageSchema,
  AiConversationSchema,
  LIMITS,
  ProblemDetailSchema,
  type PostAiMessageRequest,
} from '../protocol/schemas';
import { SseParser } from '../sse/sse-parser';
import { AiStreamDecoder, type AiStreamItem } from '../sse/stream-decoder';
import {
  validateCreateConversationRequest,
  validatePostMessageRequest,
} from '../validation/request-validation';
import type { AiAssistantClient, AiHttpTransport, RequestOptions } from './types';

export interface HttpAiClientOptions {
  readonly transport: AiHttpTransport;
  /** Client idle timeout (§5.3). Default 45 s. */
  readonly idleTimeoutMs?: number;
}

function mediaType(response: Response): string {
  return (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

async function failureFromResponse(
  response: Response,
  options: ProblemMappingOptions = {},
): Promise<AiFailure> {
  let problem = null;
  if (mediaType(response) === 'application/problem+json') {
    try {
      const parsed = ProblemDetailSchema.safeParse(await response.json());
      if (parsed.success) problem = parsed.data;
    } catch {
      // A malformed problem body still maps by status.
    }
  }
  return problemToFailure(response.status, problem, options);
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function send(
  transport: AiHttpTransport,
  init: Parameters<AiHttpTransport['request']>[0],
): Promise<Response> {
  try {
    return await transport.request(init);
  } catch (error) {
    if (isAbort(error)) throw new AiClientError(clientFailure('ABORTED'));
    throw new AiClientError(clientFailure('STREAM_INTERRUPTED', String(error)));
  }
}

async function readJson<S extends z.ZodType>(response: Response, schema: S): Promise<z.infer<S>> {
  if (!response.ok) throw new AiClientError(await failureFromResponse(response));
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new AiClientError(clientFailure('PROTOCOL_ERROR', 'response body is not JSON'));
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new AiClientError(
      clientFailure('PROTOCOL_ERROR', parsed.error.issues[0]?.message ?? 'invalid response'),
    );
  }
  return parsed.data;
}

export function createHttpAiClient(options: HttpAiClientOptions): AiAssistantClient {
  const { transport } = options;
  const idleTimeoutMs = options.idleTimeoutMs ?? LIMITS.clientIdleTimeoutMs;
  const signalOf = (o?: RequestOptions) => (o?.signal ? { signal: o.signal } : {});

  return {
    mode: 'live',

    async createConversation(request, opts) {
      const checked = validateCreateConversationRequest(request);
      if (!checked.ok) throw new AiClientError(checked.failure);
      const response = await send(transport, {
        method: 'POST',
        path: '/ai/conversations',
        body: checked.value,
        accept: 'application/json',
        ...signalOf(opts),
      });
      return readJson(response, AiConversationSchema);
    },

    async listConversations(params = {}, opts) {
      const query: Record<string, string> = {};
      if (params.page !== undefined) query.page = String(params.page);
      if (params.size !== undefined) query.size = String(params.size);
      if (params.boardId !== undefined) query.boardId = params.boardId;
      const response = await send(transport, {
        method: 'GET',
        path: '/ai/conversations',
        query,
        accept: 'application/json',
        ...signalOf(opts),
      });
      return readJson(response, AiConversationPageSchema);
    },

    async getConversation(id, opts) {
      const response = await send(transport, {
        method: 'GET',
        path: `/ai/conversations/${encodeURIComponent(id)}`,
        accept: 'application/json',
        ...signalOf(opts),
      });
      return readJson(response, AiConversationSchema);
    },

    async deleteConversation(id, opts) {
      const response = await send(transport, {
        method: 'DELETE',
        path: `/ai/conversations/${encodeURIComponent(id)}`,
        accept: 'application/json',
        ...signalOf(opts),
      });
      if (response.status !== 204) {
        throw new AiClientError(await failureFromResponse(response, { operation: 'delete' }));
      }
    },

    sendMessage(conversationId, request, opts) {
      return streamMessage(transport, conversationId, request, opts, idleTimeoutMs);
    },
  };
}

async function* streamMessage(
  transport: AiHttpTransport,
  conversationId: string,
  request: PostAiMessageRequest,
  opts: RequestOptions,
  idleTimeoutMs: number,
): AsyncGenerator<AiStreamItem> {
  const checked = validatePostMessageRequest(request);
  if (!checked.ok) throw new AiClientError(checked.failure);

  // One controller for the request: aborted by the caller's signal or by the idle timer.
  const controller = new AbortController();
  let idleExpired = false;
  const onCallerAbort = () => controller.abort();
  if (opts.signal?.aborted) controller.abort();
  opts.signal?.addEventListener('abort', onCallerAbort, { once: true });

  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const armIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleExpired = true;
      controller.abort();
    }, idleTimeoutMs);
  };

  const stopped = (): AiStreamItem => ({
    kind: 'failure',
    failure: idleExpired
      ? clientFailure('STREAM_INTERRUPTED', `no data for ${idleTimeoutMs} ms`)
      : clientFailure('ABORTED'),
  });

  try {
    armIdle();
    let response: Response;
    try {
      response = await transport.request({
        method: 'POST',
        path: `/ai/conversations/${encodeURIComponent(conversationId)}/messages`,
        body: checked.value,
        accept: 'text/event-stream',
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        yield stopped();
        return;
      }
      throw new AiClientError(clientFailure('STREAM_INTERRUPTED', String(error)));
    }

    // §4.4: check the media type before parsing. problem+json means a pre-stream error.
    if (!response.ok || mediaType(response) !== 'text/event-stream') {
      if (response.ok) {
        throw new AiClientError(
          clientFailure('PROTOCOL_ERROR', `unexpected ${mediaType(response)}`),
        );
      }
      throw new AiClientError(await failureFromResponse(response));
    }
    if (!response.body)
      throw new AiClientError(clientFailure('PROTOCOL_ERROR', 'no response body'));

    const parser = new SseParser();
    const decoder = new AiStreamDecoder({ intent: checked.value.intent });
    const reader = response.body.getReader();
    // Resolves when the request is aborted, so a pending read never outlives Stop or the idle
    // timeout, whether or not the transport ties the body stream to the signal.
    const aborted = new Promise<'aborted'>((resolve) => {
      if (controller.signal.aborted) resolve('aborted');
      controller.signal.addEventListener('abort', () => resolve('aborted'), { once: true });
    });
    try {
      for (;;) {
        let chunk: ReadableStreamReadResult<Uint8Array> | 'aborted';
        try {
          chunk = await Promise.race([reader.read(), aborted]);
        } catch {
          if (controller.signal.aborted) {
            yield stopped();
            return;
          }
          yield* decoder.finish();
          return;
        }
        if (chunk === 'aborted') {
          yield stopped();
          return;
        }
        if (chunk.done) break;
        armIdle();
        for (const item of decoder.accept(parser.push(chunk.value))) {
          yield item;
        }
        if (decoder.terminated) return;
        if (controller.signal.aborted) {
          yield stopped();
          return;
        }
      }
      yield* decoder.accept(parser.end());
      yield* decoder.finish();
    } finally {
      // Closing the body tells the server the client is gone (§6.1).
      reader.cancel().catch(() => undefined);
    }
  } finally {
    clearTimeout(idleTimer);
    opts.signal?.removeEventListener('abort', onCallerAbort);
    if (!controller.signal.aborted) controller.abort();
  }
}
