import { parseRevisionEtag, isUuid, type BoardDocumentResponse } from './boards';
import { API_BASE_PATH, type ApiClient } from './client';
import { ApiError, isApiError } from './problem';
import { queryKey } from './query';

/**
 * Sharing API (docs/api-contracts/sharing.md, ADR-019): owner-managed view links, the public
 * read-only viewer and Copy board. Bodies are checked at runtime because the generated OpenAPI
 * schemas mark every response member optional.
 */

export type ShareLinkStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

/** A view link as the owner sees it. Tokens and URLs are never returned after creation. */
export interface ShareLink {
  id: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastAccessedAt: string | null;
  status: ShareLinkStatus;
}

/** The link just created. `url` is returned this once and can never be shown again. */
export interface CreatedShareLink extends ShareLink {
  url: string;
}

/** What a viewer learns about a shared board: never the owner's identity. */
export interface SharedBoardView {
  title: string;
  revision: number;
  updatedAt: string;
}

/** The caller's new board from Copy board. */
export interface CopiedBoard {
  id: string;
  title: string;
}

/** Limits from sharing.md §3. */
export const SHARING_LIMITS = {
  activeLinksPerBoard: 20,
  maxExpiryDays: 365,
} as const;

export const shareLinksQueryKey = (boardId: string) => queryKey('sharing', 'links', boardId);
export const sharedBoardQueryKey = (token: string) => queryKey('sharing', 'view', token);
export const sharedDocumentQueryKey = (token: string) => queryKey('sharing', 'document', token);

/** A token as issued (32 random bytes, base64url: 43 characters, sharing.md §7). */
export function isShareToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

const STATUSES: readonly ShareLinkStatus[] = ['ACTIVE', 'EXPIRED', 'REVOKED'];
const isString = (v: unknown): v is string => typeof v === 'string';
const isNullableString = (v: unknown): v is string | null => v === null || typeof v === 'string';

export function parseShareLink(body: unknown): ShareLink | undefined {
  if (body === null || typeof body !== 'object') return undefined;
  const b = body as Record<string, unknown>;
  if (!isString(b['id']) || !isString(b['createdAt'])) return undefined;
  const expiresAt = b['expiresAt'] ?? null;
  const revokedAt = b['revokedAt'] ?? null;
  const lastAccessedAt = b['lastAccessedAt'] ?? null;
  if (!isNullableString(expiresAt) || !isNullableString(revokedAt)) return undefined;
  if (!isNullableString(lastAccessedAt)) return undefined;
  if (!STATUSES.includes(b['status'] as ShareLinkStatus)) return undefined;
  return {
    id: b['id'],
    createdAt: b['createdAt'],
    expiresAt,
    revokedAt,
    lastAccessedAt,
    status: b['status'] as ShareLinkStatus,
  };
}

function unexpected(method: string, path: string): ApiError {
  return new ApiError({ status: 200, code: 'UNEXPECTED_RESPONSE', method, path });
}

const linksPath = (boardId: string) => `/boards/${encodeURIComponent(boardId)}/share-links`;
const sharedPath = (token: string) => `/shared/${encodeURIComponent(token)}`;

/** `GET /boards/{id}/share-links`: newest first. */
export async function listShareLinks(
  client: ApiClient,
  boardId: string,
  signal?: AbortSignal,
): Promise<ShareLink[]> {
  const path = linksPath(boardId);
  const body = await client.fetch(path, signal ? { signal } : {});
  if (!Array.isArray(body)) throw unexpected('GET', path);
  return body.map((item) => parseShareLink(item) ?? throwError(unexpected('GET', path)));
}

/**
 * `POST /boards/{id}/share-links`. `expiresAt` must be in the future and at most 365 days ahead;
 * the 21st active link rejects with `409` and `reason: "SHARE_LINK_LIMIT"`.
 */
export async function createShareLink(
  client: ApiClient,
  boardId: string,
  expiresAt: string | null = null,
): Promise<CreatedShareLink> {
  const path = linksPath(boardId);
  const body = await client.fetch(path, { method: 'POST', json: { expiresAt } });
  const link = parseShareLink(body);
  const url = (body as Record<string, unknown> | null)?.['url'];
  if (!link || !isString(url)) throw unexpected('POST', path);
  return { ...link, url };
}

/** `DELETE /boards/{id}/share-links/{linkId}`. Revoking a revoked link is a no-op. */
export async function revokeShareLink(
  client: ApiClient,
  boardId: string,
  linkId: string,
): Promise<void> {
  await client.fetch(`${linksPath(boardId)}/${encodeURIComponent(linkId)}`, { method: 'DELETE' });
}

/** `DELETE /boards/{id}/share-links`: revokes every active link on the board. */
export async function revokeAllShareLinks(client: ApiClient, boardId: string): Promise<void> {
  await client.fetch(linksPath(boardId), { method: 'DELETE' });
}

/**
 * `GET /shared/{token}`. Resolves `null` for a link that doesn't work: unknown, revoked, expired
 * or for a deleted board look the same (sharing.md §4). A malformed token is never sent.
 */
export async function fetchSharedBoard(
  client: ApiClient,
  token: string,
  signal?: AbortSignal,
): Promise<SharedBoardView | null> {
  if (!isShareToken(token)) return null;
  const path = sharedPath(token);
  let body: unknown;
  try {
    body = await client.fetch(path, {
      skipUnauthorizedHandler: true,
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (isApiError(error) && error.status === 404) return null;
    throw error;
  }
  const b = body as Record<string, unknown> | null;
  if (!b || !isString(b['title']) || typeof b['revision'] !== 'number' || !isString(b['updatedAt']))
    throw unexpected('GET', path);
  return { title: b['title'], revision: b['revision'], updatedAt: b['updatedAt'] };
}

/**
 * `GET /shared/{token}/document`: the board's current document, read-only, with the revision from
 * the `ETag`. Resolves `null` for a link that doesn't work (sharing.md §4).
 */
export async function fetchSharedDocument(
  client: ApiClient,
  token: string,
  signal?: AbortSignal,
): Promise<BoardDocumentResponse | null> {
  if (!isShareToken(token)) return null;
  const path = `${sharedPath(token)}/document`;
  try {
    const { data, response } = await client.request<unknown>(path, {
      cache: 'no-store',
      skipUnauthorizedHandler: true,
      ...(signal ? { signal } : {}),
    });
    const revision = parseRevisionEtag(response.headers.get('ETag'));
    if (revision === undefined || data === null || typeof data !== 'object') {
      throw unexpected('GET', path);
    }
    return { doc: data, revision };
  } catch (error) {
    if (isApiError(error) && error.status === 404) return null;
    throw error;
  }
}

/**
 * Same-origin URL path of an asset seen through a link (sharing.md §5), or null for an id that
 * isn't an asset id. The server serves it only while the current document references it.
 */
export function sharedAssetContentPath(token: string, assetId: string): string | null {
  if (!isShareToken(token) || !isUuid(assetId)) return null;
  return `${API_BASE_PATH}${sharedPath(token)}/assets/${assetId}/content`;
}

/**
 * `POST /shared/{token}/copy`: copies the board into the signed-in teacher's boards. Signed out,
 * it rejects with `401` without running the global sign-out handlers; the caller asks the
 * teacher to sign in.
 */
export async function copySharedBoard(client: ApiClient, token: string): Promise<CopiedBoard> {
  const path = `${sharedPath(token)}/copy`;
  const body = await client.fetch(path, { method: 'POST', skipUnauthorizedHandler: true });
  const b = body as Record<string, unknown> | null;
  if (!b || !isString(b['id']) || !isString(b['title'])) throw unexpected('POST', path);
  return { id: b['id'], title: b['title'] };
}

function throwError(error: Error): never {
  throw error;
}
