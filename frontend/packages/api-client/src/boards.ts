import type { ApiClient } from './client';
import { API_BASE_PATH } from './client';
import { ApiError } from './problem';
import { queryKey } from './query';
import type { Schemas } from './schema';

/**
 * Boards and their canvas documents (API contract §4). Types come from the generated OpenAPI
 * schemas (`pnpm gen:api`); the export marks every response member optional, so the domain types
 * make them required and the parsers check them at runtime. `thumbnailUrl` is `string | null`
 * (contract §4).
 */

type WithNullableThumbnail<T> = Omit<Required<T>, 'thumbnailUrl'> & { thumbnailUrl: string | null };

export type BoardSummary = WithNullableThumbnail<Schemas['BoardSummaryResponse']>;
export type Board = WithNullableThumbnail<Schemas['BoardResponse']>;
export type CreateBoardRequest = Schemas['CreateBoardRequest'];
export type UpdateBoardRequest = Schemas['UpdateBoardRequest'];

/** `Page<T>` (API contract §1, pagination). */
export interface PageOf<T> {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
}

export interface BoardListParams {
  /** Case-insensitive title search. */
  q?: string;
  page?: number;
  /** At most 100 (API contract §1). */
  size?: number;
}

/** Title limits from the API contract §4. The server validates too. */
export const BOARD_TITLE_MAX = 200;

export const BOARDS_PATH = '/boards';

/** Query keys: `['boards', 'list', params]` and `['boards', 'board', id]`. */
export const boardsQueryKey = queryKey('boards', 'list');
export const boardListQueryKey = (params: BoardListParams = {}) =>
  queryKey('boards', 'list', {
    q: params.q ?? '',
    page: params.page ?? 0,
    size: params.size ?? 20,
  });
export const boardQueryKey = (id: string) => queryKey('boards', 'board', id);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether `id` is a UUID, as every board and asset id is (API contract §1). */
export function isUuid(id: string): boolean {
  return UUID.test(id);
}

function boardPath(id: string, suffix = ''): string {
  // Ids go into the path: only UUIDs, so nothing can change which resource is addressed.
  if (!isUuid(id)) throw new TypeError(`Not a board id: "${id}"`);
  return `${BOARDS_PATH}/${id}${suffix}`;
}

/** `GET /boards?page&size&q`: newest `updatedAt` first. */
export async function fetchBoards(
  client: ApiClient,
  params: BoardListParams = {},
  signal?: AbortSignal,
): Promise<PageOf<BoardSummary>> {
  const search = new URLSearchParams();
  search.set('page', String(params.page ?? 0));
  search.set('size', String(params.size ?? 20));
  const q = params.q?.trim();
  if (q) search.set('q', q);
  const path = `${BOARDS_PATH}?${search.toString()}`;
  const body = await client.fetch<unknown>(path, signal ? { signal } : {});
  const page = parsePage(body, parseBoardSummary);
  if (!page) throw unexpected('GET', path);
  return page;
}

/** `GET /boards/{id}`. */
export async function fetchBoard(
  client: ApiClient,
  id: string,
  signal?: AbortSignal,
): Promise<Board> {
  const path = boardPath(id);
  const body = await client.fetch<unknown>(path, signal ? { signal } : {});
  return requireBoard(body, 'GET', path);
}

/** `POST /boards`: the server creates one empty page at revision 1. */
export async function createBoard(client: ApiClient, title: string): Promise<Board> {
  const request: CreateBoardRequest = { title };
  const body = await client.fetch<unknown>(BOARDS_PATH, { method: 'POST', json: request });
  return requireBoard(body, 'POST', BOARDS_PATH);
}

/** `PATCH /boards/{id}` with a new title. */
export async function renameBoard(client: ApiClient, id: string, title: string): Promise<Board> {
  const path = boardPath(id);
  const request: UpdateBoardRequest = { title };
  const body = await client.fetch<unknown>(path, { method: 'PATCH', json: request });
  return requireBoard(body, 'PATCH', path);
}

/** `DELETE /boards/{id}` (soft delete). */
export async function deleteBoard(client: ApiClient, id: string): Promise<void> {
  await client.fetch(boardPath(id), { method: 'DELETE' });
}

/** A board document as the server returned it, with its revision from the `ETag`. */
export interface BoardDocumentResponse {
  /** Unknown on purpose: it may be at an older schema version and must be migrated. */
  doc: unknown;
  revision: number;
}

/** `ETag: "<revision>"` → the revision, or `undefined` if the header is missing or malformed. */
export function parseRevisionEtag(etag: string | null | undefined): number | undefined {
  if (!etag) return undefined;
  const match = /^(?:W\/)?"(\d{1,15})"$/.exec(etag.trim());
  if (!match?.[1]) return undefined;
  const revision = Number(match[1]);
  return Number.isSafeInteger(revision) && revision >= 1 ? revision : undefined;
}

/** `GET /boards/{id}/document` → the body and `Number(ETag)`. */
export async function fetchBoardDocument(
  client: ApiClient,
  id: string,
  signal?: AbortSignal,
): Promise<BoardDocumentResponse> {
  const path = boardPath(id, '/document');
  const { data, response } = await client.request<unknown>(path, {
    cache: 'no-store',
    ...(signal ? { signal } : {}),
  });
  const revision = parseRevisionEtag(response.headers.get('ETag'));
  if (revision === undefined || data === null || typeof data !== 'object') {
    throw unexpected('GET', path);
  }
  return { doc: data, revision };
}

export type DocumentSaveResult = Required<Schemas['SaveDocumentResponse']>;

/** `PUT /boards/{id}/document` with `If-Match: "<baseRevision>"` → the `200` body. */
export async function putBoardDocument(
  client: ApiClient,
  id: string,
  doc: unknown,
  baseRevision: number,
): Promise<DocumentSaveResult> {
  if (!Number.isSafeInteger(baseRevision) || baseRevision < 1) {
    throw new TypeError(`Not a revision: ${String(baseRevision)}`);
  }
  const path = boardPath(id, '/document');
  const body = await client.fetch<unknown>(path, {
    method: 'PUT',
    json: doc,
    headers: { 'If-Match': `"${baseRevision}"` },
  });
  if (
    !isRecord(body) ||
    typeof body['revision'] !== 'number' ||
    !Number.isSafeInteger(body['revision']) ||
    typeof body['updatedAt'] !== 'string'
  ) {
    throw unexpected('PUT', path);
  }
  return { revision: body['revision'], updatedAt: body['updatedAt'] };
}

/**
 * The same-origin content URL of an asset the signed-in teacher owns (API contract §5), or `null`
 * when `id` is not an asset id. The URL carries the session cookie, so it never leaves the origin.
 */
export function assetContentPath(id: string): string | null {
  return isUuid(id) ? `${API_BASE_PATH}/assets/${id}/content` : null;
}

// ---------------------------------------------------------------- parsing

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function unexpected(method: string, path: string): ApiError {
  return new ApiError({ status: 200, code: 'UNEXPECTED_RESPONSE', method, path });
}

export function parseBoardSummary(value: unknown): BoardSummary | undefined {
  if (!isRecord(value)) return undefined;
  const { id, title, createdAt, updatedAt, revision, thumbnailUrl } = value;
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    typeof createdAt !== 'string' ||
    typeof updatedAt !== 'string' ||
    typeof revision !== 'number' ||
    !(thumbnailUrl === null || thumbnailUrl === undefined || typeof thumbnailUrl === 'string')
  ) {
    return undefined;
  }
  return { id, title, createdAt, updatedAt, revision, thumbnailUrl: thumbnailUrl ?? null };
}

export function parseBoard(value: unknown): Board | undefined {
  const summary = parseBoardSummary(value);
  if (!summary || !isRecord(value) || typeof value['pageCount'] !== 'number') return undefined;
  return { ...summary, pageCount: value['pageCount'] };
}

function requireBoard(body: unknown, method: string, path: string): Board {
  const board = parseBoard(body);
  if (!board) throw unexpected(method, path);
  return board;
}

function parsePage<T>(body: unknown, item: (v: unknown) => T | undefined): PageOf<T> | undefined {
  if (!isRecord(body) || !Array.isArray(body['items'])) return undefined;
  const { page, size, totalItems } = body;
  if (typeof page !== 'number' || typeof size !== 'number' || typeof totalItems !== 'number') {
    return undefined;
  }
  const items: T[] = [];
  for (const raw of body['items']) {
    const parsed = item(raw);
    if (parsed === undefined) return undefined;
    items.push(parsed);
  }
  return { items, page, size, totalItems };
}
