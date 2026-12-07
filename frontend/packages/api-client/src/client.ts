import { ApiError, apiErrorFromResponse } from './problem';

/** Base path of the REST API (API contract §1). */
export const API_BASE_PATH = '/api/v1';
export const CSRF_COOKIE = 'XSRF-TOKEN';
export const CSRF_HEADER = 'X-XSRF-TOKEN';
/** Primes the `XSRF-TOKEN` cookie (API contract §3). */
export const CSRF_PRIME_PATH = '/auth/csrf';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);

export interface ApiRequestInit extends Omit<RequestInit, 'body' | 'method'> {
  method?: string;
  /** Serialised as JSON with `Content-Type: application/json`. Mutually exclusive with `body`. */
  json?: unknown;
  body?: BodyInit | null;
  /**
   * Do not call the 401 handlers for this request, for example when probing `GET /auth/me`
   * or submitting the login form, where a 401 is an expected answer rather than an expired session.
   */
  skipUnauthorizedHandler?: boolean;
}

export interface ApiResponse<T> {
  data: T;
  response: Response;
}

export type UnauthorizedHandler = (error: ApiError) => void;

export interface ApiClientOptions {
  /** Defaults to `/api/v1`. */
  basePath?: string;
  /** Defaults to the global `fetch`, looked up per call. */
  fetch?: typeof fetch;
  /** Reads a cookie by name. Defaults to `document.cookie`. */
  readCookie?: (name: string) => string | undefined;
}

export interface ApiClient {
  /** Sends a request and resolves with the parsed JSON body (`undefined` for an empty body). */
  fetch<T = unknown>(path: string, init?: ApiRequestInit): Promise<T>;
  /** Like `fetch`, but also returns the `Response`, for headers such as `ETag`. */
  request<T = unknown>(path: string, init?: ApiRequestInit): Promise<ApiResponse<T>>;
  /**
   * Like `request`, but resolves with the 2xx `Response` **unread**, so the caller can stream its
   * body (for example `text/event-stream`). CSRF, the one CSRF retry, credentials, problem+json
   * errors (`ApiError`) and the 401 handlers behave exactly as for `fetch`. Pass `signal` to abort.
   * Set `Accept` for the media type you expect; keep `application/problem+json` in it so errors
   * stay readable. The caller must read or cancel the body.
   */
  requestStream(path: string, init?: ApiRequestInit): Promise<Response>;
  /** Calls `GET /auth/csrf`. Concurrent calls share one request. */
  primeCsrf(): Promise<void>;
  /** Registers a handler for 401 responses. Returns a function that removes it. */
  onUnauthorized(handler: UnauthorizedHandler): () => void;
}

/**
 * Creates an API client. The app uses the default instance (`apiFetch`); tests create their own
 * with an injected `fetch` and cookie reader.
 *
 * - Every state-changing request carries `X-XSRF-TOKEN` from the `XSRF-TOKEN` cookie. Without the
 *   cookie, the client primes it first through `GET /auth/csrf`.
 * - A `403 CSRF_INVALID` re-primes the token and retries the request once (CR-A3-1).
 * - Non-2xx responses reject with `ApiError`. A 401 also notifies the registered handlers.
 */
export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const basePath = (options.basePath ?? API_BASE_PATH).replace(/\/+$/, '');
  const doFetch: typeof fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const readCookie = options.readCookie ?? readDocumentCookie;
  const unauthorizedHandlers = new Set<UnauthorizedHandler>();
  let priming: Promise<void> | null = null;

  function urlFor(path: string): string {
    // Only API-relative paths: an absolute or protocol-relative URL would send the session elsewhere.
    if (!/^\/(?!\/)/.test(path)) {
      throw new TypeError(`API paths must start with a single "/", got "${path}"`);
    }
    return basePath + path;
  }

  async function send(path: string, init: RequestInit & { method: string }): Promise<Response> {
    const url = urlFor(path);
    try {
      return await doFetch(url, { credentials: 'same-origin', ...init });
    } catch (cause) {
      if (isAbortError(cause)) throw cause;
      throw new ApiError({ status: 0, code: 'NETWORK_ERROR', method: init.method, path, cause });
    }
  }

  function primeCsrf(): Promise<void> {
    priming ??= (async () => {
      const response = await send(CSRF_PRIME_PATH, {
        method: 'GET',
        headers: { Accept: 'application/json, application/problem+json' },
      });
      if (!response.ok) throw await apiErrorFromResponse(response, 'GET', CSRF_PRIME_PATH);
    })().finally(() => {
      priming = null;
    });
    return priming;
  }

  async function csrfToken(method: string, path: string): Promise<string> {
    const existing = readCookie(CSRF_COOKIE);
    if (existing) return existing;
    await primeCsrf();
    const primed = readCookie(CSRF_COOKIE);
    if (!primed) throw new ApiError({ status: 0, code: 'CSRF_UNAVAILABLE', method, path });
    return primed;
  }

  /** Sends the request with CSRF and error handling; resolves with the unread 2xx response. */
  async function execute(
    path: string,
    init: ApiRequestInit,
  ): Promise<{ response: Response; method: string }> {
    const {
      json,
      body,
      skipUnauthorizedHandler,
      method: rawMethod,
      headers: rawHeaders,
      ...rest
    } = init;
    if (json !== undefined && body !== undefined) {
      throw new TypeError('Pass either `json` or `body`, not both');
    }
    urlFor(path); // validate before any network activity, including CSRF priming
    const method = (rawMethod ?? 'GET').toUpperCase();
    const unsafe = !SAFE_METHODS.has(method);

    for (let attempt = 0; ; attempt += 1) {
      const headers = new Headers(rawHeaders);
      if (!headers.has('Accept'))
        headers.set('Accept', 'application/json, application/problem+json');
      if (json !== undefined) headers.set('Content-Type', 'application/json');
      if (unsafe) headers.set(CSRF_HEADER, await csrfToken(method, path));

      const response = await send(path, {
        ...rest,
        method,
        headers,
        body: json !== undefined ? JSON.stringify(json) : (body ?? null),
      });

      if (response.ok) return { response, method };

      const error = await apiErrorFromResponse(response, method, path);
      if (error.code === 'CSRF_INVALID' && unsafe && attempt === 0) {
        await primeCsrf();
        continue;
      }
      if (error.status === 401 && !skipUnauthorizedHandler) {
        for (const handler of [...unauthorizedHandlers]) handler(error);
      }
      throw error;
    }
  }

  async function request<T>(path: string, init: ApiRequestInit = {}): Promise<ApiResponse<T>> {
    const { response, method } = await execute(path, init);
    return { data: (await readBody(response, method, path)) as T, response };
  }

  return {
    fetch: async <T>(path: string, init?: ApiRequestInit) => (await request<T>(path, init)).data,
    request,
    requestStream: async (path: string, init: ApiRequestInit = {}) =>
      (await execute(path, init)).response,
    primeCsrf,
    onUnauthorized(handler) {
      unauthorizedHandlers.add(handler);
      return () => {
        unauthorizedHandlers.delete(handler);
      };
    },
  };
}

async function readBody(response: Response, method: string, path: string): Promise<unknown> {
  if (response.status === 204 || response.status === 205 || method === 'HEAD') return undefined;
  const text = await response.text();
  if (text === '') return undefined;
  const type = response.headers.get('Content-Type') ?? '';
  if (/\bjson\b/i.test(type)) {
    try {
      return JSON.parse(text) as unknown;
    } catch (cause) {
      throw new ApiError({
        status: response.status,
        code: 'UNEXPECTED_RESPONSE',
        method,
        path,
        cause,
      });
    }
  }
  // The API only answers with JSON. Anything else (for example an HTML error page from a proxy)
  // is reported rather than handed to the caller as data.
  throw new ApiError({ status: response.status, code: 'UNEXPECTED_RESPONSE', method, path });
}

function isAbortError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

export function readDocumentCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  for (const part of document.cookie.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const value = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(value) || undefined;
    } catch {
      return value || undefined;
    }
  }
  return undefined;
}
