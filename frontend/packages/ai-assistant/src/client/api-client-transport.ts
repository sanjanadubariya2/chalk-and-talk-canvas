/**
 * `AiHttpTransport` over `@cat/api-client`'s raw streaming helper (CR-A6-1, A6-T4).
 *
 * The shell passes `apiRequestStream`, so every AI request goes through the one API client:
 * `/api/v1` prefix, session cookie, CSRF priming and the single `CSRF_INVALID` retry, and the 401
 * handlers. The helper resolves with the unread 2xx `Response`, which `createHttpAiClient` checks
 * (media type, body) and decodes incrementally.
 *
 * The helper rejects non-2xx responses with `ApiError`. The AI client maps problem responses
 * itself (contract §10.1), so an HTTP error is handed back as a `application/problem+json`
 * `Response` rebuilt from the problem the server sent. Anything that is not an HTTP answer
 * (no network, an abort, a CSRF token that could not be primed) is rethrown, and the AI client
 * reports it as an interrupted stream or a stop.
 */
import { ApiError, type ApiRequestInit } from '@cat/api-client';
import type { AiHttpTransport } from './types';

/** The shape of `apiRequestStream` / `ApiClient.requestStream` from `@cat/api-client`. */
export type RequestStream = (path: string, init?: ApiRequestInit) => Promise<Response>;

/** Accept headers: keep `application/problem+json`, so errors stay readable (CR-A6-1). */
const ACCEPT: Record<Parameters<AiHttpTransport['request']>[0]['accept'], string> = {
  'application/json': 'application/json, application/problem+json',
  'text/event-stream': 'text/event-stream, application/problem+json',
};

function problemResponse(error: ApiError): Response {
  const problem: Record<string, unknown> = { ...error.problem, status: error.status };
  // The server's code when it sent one; otherwise the one `@cat/api-client` derived from the status.
  problem['code'] = typeof error.problem?.code === 'string' ? error.problem.code : error.code;
  // `Retry-After` (header) is folded into the problem when the body had no `retryAfterSeconds`.
  if (problem['retryAfterSeconds'] === undefined && error.retryAfterSeconds !== undefined) {
    problem['retryAfterSeconds'] = error.retryAfterSeconds;
  }
  return new Response(JSON.stringify(problem), {
    status: error.status,
    headers: { 'content-type': 'application/problem+json' },
  });
}

/**
 * Builds the transport for `createHttpAiClient`, for example
 * `createHttpAiClient({ transport: createApiClientTransport(apiRequestStream) })`.
 */
export function createApiClientTransport(requestStream: RequestStream): AiHttpTransport {
  return {
    async request({ method, path, query, body, accept, signal }) {
      const search = query && Object.keys(query).length > 0 ? `?${new URLSearchParams(query)}` : '';
      try {
        return await requestStream(`${path}${search}`, {
          method,
          headers: { Accept: ACCEPT[accept] },
          ...(body !== undefined ? { json: body } : {}),
          ...(signal ? { signal } : {}),
        });
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400 && error.status <= 599) {
          return problemResponse(error);
        }
        throw error;
      }
    },
  };
}
