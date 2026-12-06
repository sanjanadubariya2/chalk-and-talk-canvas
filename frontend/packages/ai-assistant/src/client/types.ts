/**
 * The provider-independent assistant client.
 *
 * The browser never talks to an AI provider (system-architecture §6). It talks only to our
 * backend's `/api/v1/ai/**` contract, and the backend's `AiProvider` port (ADR-009, Agent 3)
 * hides which provider and model answer. So this interface has no provider concepts at all:
 * switching to a different provider is a server configuration change, invisible here.
 *
 * Implementations:
 * - `createHttpAiClient` (live): the backend contract over an injected `AiHttpTransport`.
 * - `createDemoAiClient` (demo): replays recorded contract fixtures. Always reports
 *   `mode: 'demo'`, and the panel labels every demo reply. It is not AI.
 */
import type {
  AiConversation,
  AiConversationPage,
  CreateAiConversationRequest,
  PostAiMessageRequest,
} from '../protocol/schemas';
import type { AiStreamItem } from '../sse/stream-decoder';

export type AiClientMode = 'live' | 'demo';

export interface RequestOptions {
  readonly signal?: AbortSignal;
}

export interface ListConversationsParams {
  readonly page?: number;
  readonly size?: number;
  readonly boardId?: string;
}

export interface AiAssistantClient {
  readonly mode: AiClientMode;
  createConversation(
    request: CreateAiConversationRequest,
    options?: RequestOptions,
  ): Promise<AiConversation>;
  listConversations(
    params?: ListConversationsParams,
    options?: RequestOptions,
  ): Promise<AiConversationPage>;
  getConversation(id: string, options?: RequestOptions): Promise<AiConversation>;
  /**
   * Hard-deletes a conversation and its messages (CC-4, `204`). Exempt from the feature gate, so
   * it works while AI is disabled. A conversation that is streaming returns `409 STREAM_IN_PROGRESS`.
   */
  deleteConversation(id: string, options?: RequestOptions): Promise<void>;
  /**
   * Sends a message and yields validated stream items until exactly one terminal item
   * (`done`, `error` or `failure`). Pre-stream failures reject with `AiClientError`.
   * Aborting `signal` stops the stream; the iterator then yields an `ABORTED` failure.
   */
  sendMessage(
    conversationId: string,
    request: PostAiMessageRequest,
    options: RequestOptions,
  ): AsyncIterable<AiStreamItem>;
}

/**
 * The HTTP port. `@cat/api-client` provides the implementation (change request CR-A6-1): it
 * prefixes `/api/v1`, sends the session cookie, adds `X-XSRF-TOKEN` to POSTs and returns the
 * raw `Response` without reading the body, so the stream can be consumed incrementally.
 */
export interface AiHttpTransport {
  request(init: {
    readonly method: 'GET' | 'POST' | 'DELETE';
    /** Path below `/api/v1`, for example `/ai/conversations`. */
    readonly path: string;
    readonly query?: Readonly<Record<string, string>>;
    readonly body?: unknown;
    readonly accept: 'application/json' | 'text/event-stream';
    readonly signal?: AbortSignal;
  }): Promise<Response>;
}
