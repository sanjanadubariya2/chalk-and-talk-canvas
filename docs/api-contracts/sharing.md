# Sharing API Contract: v1

Status: **Approved for implementation (Lead Architect, 2026-11-22)**, implementing ADR-019 · Backend: Agent 3 (A3-T9, `board` module) · Frontend: Agent 1 (A1-T7)
All conventions in `initial-api-contracts.md` §1 apply: base path `/api/v1`, problem+json errors with stable codes, CSRF on state-changing requests, and `404` for anything not owned.

## 1. Scope

| In v1 | Deferred |
|---|---|
| Owner creates, lists and revokes **view links** for a board | Named viewers, named editors |
| Anyone with a valid link views the board **read-only**, without signing in | Comments, presence, simultaneous editing |
| A signed-in teacher uses the **Copy board** action from a view link | Snapshot (frozen-revision) links |

**Copy board is an action, not an access level.** A view link grants exactly one permission: reading one board's *current saved* document and the assets it references.

## 2. Types

```ts
type ShareLink = {
  id: string;                    // UUID
  createdAt: string;
  expiresAt: string | null;      // null = no expiry
  revokedAt: string | null;
  lastAccessedAt: string | null; // updated at most once per minute
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
};

type CreatedShareLink = ShareLink & {
  url: string;                   // "<origin>/s/<token>"; returned ONCE, never again
};

type SharedBoardView = {
  title: string;
  revision: number;
  updatedAt: string;
  // No owner id, name or email, ever.
};
```

## 3. Owner endpoints (authenticated, owner-only)

| Method and path | Request | Response |
|---|---|---|
| `POST /boards/{id}/share-links` | `{ expiresAt?: string \| null }` (must be in the future, at most 365 days ahead) | `201` with `CreatedShareLink` |
| `GET /boards/{id}/share-links` | — | `200` with `ShareLink[]`, newest first. Tokens and URLs are never returned. |
| `DELETE /boards/{id}/share-links/{linkId}` | — | `204`. Revokes the link (sets `revokedAt`); revoking an already revoked link is a no-op. |
| `DELETE /boards/{id}/share-links` | — | `204`. Revokes every active link on the board. |

Rules:
- A board not owned by the caller returns `404` for every verb.
- At most **20 active links per board**; the 21st returns `409 CONFLICT` with `reason: "SHARE_LINK_LIMIT"`.
- `400 VALIDATION_FAILED` for an `expiresAt` in the past or more than 365 days ahead.
- Deleting a board makes all its links unusable immediately: viewer endpoints return `404`.
- Revocation takes effect for every request that starts after the `DELETE` returns. No caching may extend it.

## 4. Viewer endpoints (public, no session required)

`{token}` is the opaque link token from the URL.

| Method and path | Response |
|---|---|
| `GET /shared/{token}` | `200` with `SharedBoardView` |
| `GET /shared/{token}/document` | `200` with the current `CanvasDocument` and `ETag: "<revision>"`. Read-only: there is no `PUT`. |
| `GET /shared/{token}/assets/{assetId}/content` | Streams the asset, with `Range` support, **only if the current document references `assetId`** (§5). Otherwise `404`. |
| `POST /shared/{token}/copy` | **Authenticated and CSRF-protected.** `201` with `Board` (owned by the caller) and `Location`. Unauthenticated callers get `401`. |

Rules:
- An unknown, revoked or expired token, or a token for a deleted board, returns `404 NOT_FOUND` with an identical body. Error responses must not reveal which case applies.
- Response headers on every `/shared/**` response:
  - `Cache-Control: private, no-store`, except asset content, which may use `private, max-age=300`
  - `Referrer-Policy: no-referrer`
  - `X-Robots-Tag: noindex, nofollow`
  - `X-Content-Type-Options: nosniff`
- **Rate limits (per client IP):** 120 requests per minute across `/shared/**`, and 10 copies per hour per user. Over the limit returns `429 RATE_LIMITED` with the CC-2 members and `Retry-After`.
- Viewer endpoints never set a session and never return owner identity.

## 5. Asset scope

An asset is reachable through a link only if the board's **current** document references it in one of these places:
- `image.assetId`
- `custom.data.assetId` for a `customType` registered in `canvas-document-schema.md` §4.7 as asset-bearing (`curriculum/pdf-page`, `teaching-tools/model-3d`)

The backend extracts references from those known fields only. Any other `custom.data` stays opaque and never grants access. When an asset is removed from the document, it stops being reachable through the link.

## 6. Copy board

`POST /shared/{token}/copy` creates a new board owned by the caller:
- **Title:** `"Copy of <title>"`, trimmed to 200 characters.
- **Document:** a deep copy of the current document. `boardId` is replaced and the revision starts at 1. Page and element IDs are preserved; they are unique per board.
- **Assets:** each referenced asset gets a new `asset` row owned by the caller, pointing at the same stored object (no byte copy). The document's `assetId`s are rewritten to the new rows.
- **No live link:** later changes to the source never affect the copy, and the source's share links are not copied.

Copying your own board through its own link is allowed, and produces the same result as duplicating it (A3-T6).

## 7. Token security

- Tokens are 32 random bytes from a CSPRNG, encoded base64url: 43 characters, 256 bits.
- Only `SHA-256(token)` is stored, and lookups compare in constant time.
- The token appears only in the URL returned by `POST /boards/{id}/share-links`.
- Logs, metrics and traces redact `/shared/{token}` path segments.

## 8. Capabilities

`GET /system/capabilities` gains `features.sharing: boolean`. It is `true` only when A3-T9 is deployed. The Share dialog shows its honest "no link is created" state while it is `false`.

## 9. Frontend (A1-T7)

- **Share dialog** (prototype location and design):
  - create a link, with an optional expiry
  - copy the URL, which is shown once with a clear note that it can't be shown again
  - list links with their status and last access
  - revoke one link, or revoke all
- **Viewer route** `/s/{token}`:
  - a read-only canvas with no editing tools
  - a "Copy to my boards" action, which asks the teacher to sign in when they aren't
  - a not-found page that doesn't distinguish revoked, expired and unknown links

## 10. Database (summary; details in `database-design.md` §3.2.1)

`board_share_link (id, board_id FK board ON DELETE CASCADE, created_by FK app_user, token_hash bytea UNIQUE, created_at, expires_at NULL, revoked_at NULL, last_accessed_at NULL)`.
