import {
  fetchBoardDocument,
  isApiError,
  isUuid,
  putBoardDocument,
  type ApiClient,
} from '@cat/api-client';
import {
  PersistenceError,
  type PersistenceAdapter,
  type PersistenceErrorKind,
} from '@cat/canvas-engine';

/**
 * The engine's `PersistenceAdapter` over HTTP (persistence.md §9, API contract §4):
 *  - `load`: `GET /boards/{id}/document` → `{ doc: body, revision: Number(ETag) }`;
 *  - `save`: `PUT /boards/{id}/document` with `If-Match: "<baseRevision>"` → the `200` body.
 * Every failure is a `PersistenceError` (persistence.md §4), so the engine decides on retries.
 */
export function createHttpPersistenceAdapter(client: ApiClient): PersistenceAdapter {
  return {
    async load(boardId) {
      if (!isUuid(boardId)) throw notFound(boardId);
      try {
        return await fetchBoardDocument(client, boardId);
      } catch (error) {
        throw toPersistenceFailure(error);
      }
    },
    async save(boardId, doc, baseRevision) {
      if (!isUuid(boardId)) throw notFound(boardId);
      try {
        return await putBoardDocument(client, boardId, doc, baseRevision);
      } catch (error) {
        throw toPersistenceFailure(error);
      }
    },
  };
}

function notFound(boardId: string): PersistenceError {
  return new PersistenceError('not-found', `There is no board "${boardId}"`, { status: 404 });
}

/** HTTP status → `PersistenceError` kind (persistence.md §4). */
const KIND_BY_STATUS: Readonly<Record<number, PersistenceErrorKind>> = {
  400: 'invalid',
  401: 'unauthenticated',
  404: 'not-found',
  412: 'conflict',
  413: 'too-large',
  422: 'schema-version',
  428: 'precondition-required',
  429: 'rate-limited',
};

/**
 * Maps whatever the API client rejected with to a `PersistenceError`:
 * no response → `offline`; the documented statuses → their kinds; `412` carries
 * `currentRevision` and `429` carries `retryAfterMs`; any other HTTP failure (5xx, a `403` that
 * survived the CSRF retry, a proxy error page) → `server`; anything else → `unknown`.
 */
export function toPersistenceFailure(error: unknown): PersistenceError {
  if (error instanceof PersistenceError) return error;
  if (!isApiError(error)) {
    const message = error instanceof Error ? error.message : String(error);
    return new PersistenceError('unknown', message, { cause: error });
  }
  if (error.code === 'NETWORK_ERROR') {
    return new PersistenceError('offline', error.message, { code: error.code, cause: error });
  }
  if (error.status === 0) {
    return new PersistenceError('unknown', error.message, { code: error.code, cause: error });
  }
  const kind: PersistenceErrorKind =
    KIND_BY_STATUS[error.status] ??
    (error.status >= 200 && error.status < 300 ? 'unknown' : 'server');
  return new PersistenceError(kind, error.message, {
    status: error.status,
    code: error.code,
    cause: error,
    ...(kind === 'conflict' && error.currentRevision !== undefined
      ? { currentRevision: error.currentRevision }
      : {}),
    ...(kind === 'rate-limited' && error.retryAfterSeconds !== undefined
      ? { retryAfterMs: error.retryAfterSeconds * 1000 }
      : {}),
  });
}
