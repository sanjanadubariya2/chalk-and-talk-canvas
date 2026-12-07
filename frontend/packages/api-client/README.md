# @cat/api-client

**Owner:** Agent 1 (Shell and design system)

The only way any package talks to the backend (module-boundaries §2). Public entry point: `src/index.ts`. Imports only `@cat/contracts` (and `@tanstack/query-core`).

## `apiFetch` (A1-T5)

```ts
import { apiFetch, isApiError } from '@cat/api-client';

const board = await apiFetch<Board>('/boards', { method: 'POST', json: { title } });
```

- Paths are relative to `/api/v1` and must start with a single `/`; absolute URLs are refused so the session cookie never leaves the origin. Requests are `credentials: 'same-origin'`.
- `json` is serialised with `Content-Type: application/json`. A 204 or empty body resolves to `undefined`. A non-JSON success body (for example a proxy error page) rejects with `UNEXPECTED_RESPONSE`.
- `apiRequest` returns `{ data, response }` when headers such as `ETag` are needed.
- **CSRF** (API contract §1): POST, PUT, PATCH and DELETE send `X-XSRF-TOKEN` from the `XSRF-TOKEN` cookie. Without the cookie the client first calls `GET /auth/csrf` (concurrent callers share one call). A `403 CSRF_INVALID` re-primes the token and retries the request **once** (CR-A3-1). Bodies passed as streams cannot be replayed; use `json` or a string body.
- **Errors**: every non-2xx response rejects with `ApiError`: `status`, the stable `code` (API contract §1; derived from the status when the body has none, never guessed as `CSRF_INVALID`), `problem` (the raw problem document), `fieldErrors`, `requestId` and the CC-2 members `limit`, `retryAfterSeconds` (body, else the `Retry-After` header), `resetsAt` (429), `reason` (409) and `currentRevision` (412). Client-side codes: `NETWORK_ERROR` (status 0), `UNEXPECTED_RESPONSE`, `CSRF_UNAVAILABLE`. Aborts are rethrown unchanged.
- **Streaming (CR-A6-1)**: `apiRequestStream(path, init)` (the client method is `requestStream`) runs the same pipeline (path check, credentials, CSRF priming and the single `CSRF_INVALID` retry, `ApiError` mapping and 401 handlers). It resolves with the 2xx `Response` **unread**, for example a `text/event-stream` body that the caller decodes incrementally.
  - **Set `Accept` yourself** and keep `application/problem+json` in it, for example `text/event-stream, application/problem+json`, so errors still arrive as problem documents. If `Accept` is omitted, the default is the JSON one (`application/json, application/problem+json`).
  - **The caller owns the body**: read it to the end or call `response.body?.cancel()`, otherwise the connection stays open. Cancelling (or aborting through `signal`) is how a stream is stopped.
  - **No success-body checks**: unlike `apiFetch`, it does not check the `Content-Type` of a 2xx response, and a 204 resolves with a `null` body. Check both before decoding.
- **401**: `onUnauthorized(handler)` registers a handler (returns an unsubscribe function); the error is still thrown. Pass `skipUnauthorizedHandler: true` where a 401 is an expected answer (`GET /auth/me`, the login form). The shell wires the redirect in A1-T3.

## Server state

- `createQueryClient()`: retries only network failures and 5xx other than `FEATURE_DISABLED`, at most twice; mutations are not retried.
- `queryKey(module, resource, ...params)`: the key convention `[module, resource, ...params]`, for example `queryKey('curriculum', 'course', id)`.
- `fetchCapabilities(client)` and `capabilitiesQueryKey`: `GET /system/capabilities`, checked against the contract shape (a missing feature counts as off). The `Capabilities` type is hand-written until A1-T3 generates the API types from `contracts/openapi/openapi.json`.

Tests: `src/__tests__` (mocked `fetch`; no network).
