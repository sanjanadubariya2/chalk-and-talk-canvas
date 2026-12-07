# Initial API Contracts: v1

Status: §2–§6 **Approved**. §7 Curriculum is **Approved (draft for phase 3)**. §8 AI is **Approved** (AR-T10, 2026-12-07; detail in `ai/ai-contract-proposal.md` revision 4). §9 Sharing is **Approved** (2026-11-22).
Owner: Lead Architect · Backend implementer: Agent 3 · Frontend consumer: `@cat/api-client` plus the feature packages

## 1. Conventions

- **Base path:** `/api/v1`. JSON is UTF-8. Field names are `camelCase`. Timestamps are ISO-8601 UTC strings. IDs are UUID strings.
- **Authentication:** a session cookie (`SESSION`, HttpOnly). Every endpoint except those marked *public* requires authentication. If the user is not authenticated, the API returns `401`.
- **CSRF:** every state-changing request (POST, PUT, PATCH, DELETE) must send an `X-XSRF-TOKEN` header that matches the `XSRF-TOKEN` cookie. `GET /api/v1/auth/csrf` primes the cookie.
- **Ownership:** a resource the caller does not own returns `404`.
- **Errors:** `application/problem+json` (RFC 9457):
  ```json
  { "type": "https://chalkandtalk.app/problems/validation", "title": "Validation failed",
    "status": 400, "detail": "title must not be blank", "instance": "/api/v1/boards",
    "code": "VALIDATION_FAILED", "errors": [{ "field": "title", "message": "must not be blank" }],
    "requestId": "..." }
  ```
  A body value of the wrong JSON type (for example a string or fraction where an integer is required) returns `400 VALIDATION_FAILED` with an `errors[]` entry naming the field as a dotted path (for example `options.questionCount`). JSON that does not parse returns `400 VALIDATION_FAILED` without `errors[]` (A3-T7 review, 2026-12-07; additive).

  Stable `code` values and their problem `type` slugs (`https://chalkandtalk.app/problems/<slug>`, CR-A3-2: explicit per code):

  | `code` | HTTP | slug |
  |---|---|---|
  | `VALIDATION_FAILED` | 400 | `validation` |
  | `UNAUTHENTICATED` | 401 | `unauthenticated` |
  | `CSRF_INVALID` | 403 | `csrf-invalid` (CR-A3-1; the client re-primes the token and retries once) |
  | `NOT_FOUND` | 404 | `not-found` |
  | `METHOD_NOT_ALLOWED` | 405 | `method-not-allowed` (CR-A3-3) |
  | `CONFLICT` | 409 | `conflict` |
  | `REVISION_MISMATCH` | 412 | `revision-mismatch` |
  | `PAYLOAD_TOO_LARGE` | 413 | `payload-too-large` |
  | `UNSUPPORTED_MEDIA_TYPE` | 415 | `unsupported-media-type` |
  | `PRECONDITION_REQUIRED` | 428 | `precondition-required` (CR-A3-3; for example a missing `If-Match`) |
  | `RATE_LIMITED` | 429 | `rate-limited` |
  | `INTERNAL_ERROR` | 500 | `internal` |
  | `FEATURE_DISABLED` | 503 | `feature-disabled` |

  `422` has exactly one use, which is approved in §4: `422 VALIDATION_FAILED` (slug `validation`) when a document's `schemaVersion` is not the current one, so the client knows to migrate. Every other validation failure is `400 VALIDATION_FAILED` (CR-A3-3). **AI stream-only codes (CC-1, approved with the AI contract):** `AI_PROVIDER_UNAVAILABLE`, `AI_TIMEOUT`, `AI_CONTENT_BLOCKED` and `AI_OUTPUT_INVALID` appear only in SSE `error` events (AI contract §5.4, §10.2), never as HTTP problem codes. Clients treat unknown codes generically.
- **Problem extension members (CC-2):** `429` responses carry `limit`, `retryAfterSeconds` and `resetsAt`, plus a `Retry-After` header. A concurrency limit (`CONCURRENT_STREAMS`) has no reset time, so it omits `resetsAt`; clients treat `resetsAt` as optional. `409` responses carry `reason`. `412` responses carry `currentRevision`.
- **Pagination:** query parameters `?page=0&size=20` (size at most 100). The response looks like this:
  ```json
  { "items": [...], "page": 0, "size": 20, "totalItems": 42 }
  ```
- **OpenAPI:** springdoc exports the specification to `contracts/openapi/openapi.json`. Frontend types are generated from it. This Markdown document is the approval source. If the two disagree, the code is wrong.

## 2. System

### `GET /api/v1/system/capabilities`: *public*

```json
{ "canvasSchemaVersion": 1,
  "features": { "ai": false, "curriculum": false, "curriculumSearch": false, "pdfImport": false, "revisions": false, "sharing": false },
  "limits": { "maxDocumentBytes": 5242880, "maxImageBytes": 20971520, "maxPdfBytes": 52428800 } }
```

The frontend uses `features` to hide or disable modules honestly. A feature is `true` only when its backend is implemented and configured. For example, `ai` is `true` only when a provider key is present.

### Health checks

`GET /actuator/health` is *public* and returns `{ "status": "UP" }`.

## 3. Auth

| Method and path | Request | Response |
|---|---|---|
| `GET /auth/csrf` *public* | — | `204`. Sets the `XSRF-TOKEN` cookie. |
| `POST /auth/register` *public* | `{ email, password, displayName }` | `201` with `User`. Starts a session. |
| `POST /auth/login` *public* | `{ email, password }` | `200` with `User`. Rotates the session ID. |
| `POST /auth/logout` | — | `204`. Invalidates the session. |
| `GET /auth/me` | — | `200` with `User`, or `401` |

```ts
type User = { id: string; email: string; displayName: string; role: 'TEACHER' | 'ADMIN'; createdAt: string };
```

Validation:
- `email` must be RFC 5322-ish and at most 320 characters.
- `password` must be 12–128 characters.
- `displayName` must be 1–100 characters after trimming.

`register` returns `409 CONFLICT` if the email is already taken. `login` returns `401` with a generic message for any failure. After 10 failures in 15 minutes for one email or IP, it returns `429`. `register` is limited per client IP to 50 attempts per hour by default (`AUTH_REGISTER_PER_HOUR_PER_IP`); every attempt counts, including ones that return `409`, so email probing is throttled too. The default allows a school's staff to sign up together from one network (operational readiness, 2026-12-07).

## 4. Boards

```ts
type BoardSummary = { id: string; title: string; createdAt: string; updatedAt: string; revision: number; thumbnailUrl: string | null };
type Board = BoardSummary & { pageCount: number };
```

| Method and path | Request | Response |
|---|---|---|
| `GET /boards?page&size&q` | `q` is an optional case-insensitive title search | `200` with `Page<BoardSummary>`, newest `updatedAt` first |
| `POST /boards` | `{ title }` (1–200 characters) | `201` with `Board`. The server creates an initial document: 1 empty page with the default background, revision 1. |
| `GET /boards/{id}` | — | `200` with `Board` |
| `PATCH /boards/{id}` | `{ title? }` | `200` with `Board` |
| `DELETE /boards/{id}` | — | `204` (soft delete). Publishes a `BoardDeleted` event. |
| `POST /boards/{id}/duplicate` | `{ title? }` | `201` with `Board` (phase 2) |

### Thumbnails (A3-T8, approved 2026-12-07)

The server never renders documents, so the client renders the thumbnail with the engine's PNG export (A2-T7) and uploads it after a successful save, debounced.

| Method and path | Request | Response |
|---|---|---|
| `PUT /boards/{id}/thumbnail` | Owner only. Multipart `file` (PNG or WebP, checked by magic bytes, at most 256 KB and 640×640 px) and `revision`, the board revision it was rendered from. | `200` with `Board`. The image is stored as an `IMAGE` asset owned by the board owner. Any previous thumbnail asset is soft-deleted and goes through the normal sweeper. |
| `DELETE /boards/{id}/thumbnail` | Owner only | `204` |

Errors:
- `409 CONFLICT` with `reason: "STALE_THUMBNAIL"` when `revision` is older than the stored thumbnail's revision, so a late upload never replaces a newer thumbnail.
- `400 VALIDATION_FAILED` (field `revision`) when `revision` is higher than the board's current revision. Otherwise a bogus high value would make every later upload stale.
- `413` and `415` as for asset uploads (§5).
- `404` for a board the caller does not own.

`thumbnailUrl` is `/api/v1/assets/{thumbnailAssetId}/content` (owner-checked), or `null`. Shared viewers (§9) never receive it. Duplicate and Copy board do not copy the thumbnail.

### Canvas document

| Method and path | Request | Response |
|---|---|---|
| `GET /boards/{id}/document` | — | `200` with `CanvasDocument` (schema doc). Header `ETag: "<revision>"`. |
| `PUT /boards/{id}/document` | `CanvasDocument`, header `If-Match: "<revision>"` (required) | `200` with `{ revision: number, updatedAt: string }` and a new `ETag` |

The `PUT` returns these errors:
- `412 REVISION_MISMATCH` if the revision is stale. The body includes `currentRevision`. The client must not overwrite blindly. In phase 1 it shows "This board was changed elsewhere", with options to reload or save as a copy.
- `428` if `If-Match` is missing.
- `400 VALIDATION_FAILED` if the document fails schema validation or the invariants. Each entry in `errors` has `field` as a **JSON Pointer** into the submitted document (for example `/elements/abc/points/3`) and a human-readable `message`, which is not part of the contract. At most **20** errors are returned (A3-T3b).
- `413 PAYLOAD_TOO_LARGE` if the document exceeds 5 MB.
- `422` if the `schemaVersion` is not the current one.

Revisions (phase 2):
- `GET /boards/{id}/revisions` returns `Page<{ revision, createdAt }>`.
- `GET /boards/{id}/revisions/{rev}` returns the `CanvasDocument`.
- `POST /boards/{id}/revisions/{rev}/restore` returns `{ revision }`.

## 5. Assets

`POST /assets` is limited per user: 60 uploads per hour (`ASSET_UPLOADS_PER_HOUR`) and 1 GiB of uploaded bytes per UTC day (`ASSET_UPLOAD_BYTES_PER_DAY`). Over either limit it returns `429 RATE_LIMITED` with the CC-2 members (§1). Like the login, AI and sharing limits, these are kept in memory per instance (operational readiness, 2026-12-07).

```ts
type Asset = { id: string; kind: 'IMAGE' | 'PDF' | 'MODEL_3D'; mimeType: string; byteSize: number;
  originalFilename: string; status: 'PENDING' | 'READY' | 'FAILED'; width: number | null; height: number | null;
  pageCount: number | null; contentUrl: string; createdAt: string };
```

| Method and path | Request | Response |
|---|---|---|
| `POST /assets` | `multipart/form-data` with a `file` field | `201` with `Asset`. The server checks the MIME type against the allow-list using magic bytes, enforces the size limits, computes the sha256 and extracts width and height (images) or page count (PDFs). |
| `GET /assets/{id}` | — | `200` with `Asset` |
| `GET /assets/{id}/content` | supports `Range` | streams the bytes with `Content-Type`, `Cache-Control: private, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff` and `ETag` |
| `DELETE /assets/{id}` | — | `204`. The asset is marked `DELETED`. Boards that reference it render a "missing asset" placeholder. |

`POST /assets` returns `415 UNSUPPORTED_MEDIA_TYPE` or `413 PAYLOAD_TOO_LARGE` on failure.

`GET /assets/{id}/content`, details confirmed with A3-T4 (2026-12-06):
- `Content-Disposition: inline; filename*=UTF-8''<sanitised name>` and `Accept-Ranges: bytes`.
- A single byte range returns `206` with `Content-Range`. An unsatisfiable range returns `416` with `Content-Range: bytes */<size>` and **no body** (no problem code). Multi-range requests are answered with the full `200`.
- `If-None-Match` with the current `ETag` returns `304`. `If-Range` is honoured.
- A missing, deleted or foreign asset returns `404 NOT_FOUND`, never `403`, so asset existence is not disclosed.
- Images are limited to **50 megapixels** (width × height, read from the header). Larger images get `413 PAYLOAD_TOO_LARGE`. `contentUrl` is always `/api/v1/assets/{id}/content`, a same-origin URL that sends the session cookie.

## 6. Shared response examples

`GET /boards` returns:

```json
{ "items": [ { "id": "0193…", "title": "Week 3 — Fractions", "createdAt": "2026-11-20T09:00:00Z",
  "updatedAt": "2026-11-21T08:12:44Z", "revision": 37, "thumbnailUrl": null } ],
  "page": 0, "size": 20, "totalItems": 1 }
```

## 7. Curriculum (phase 3; approved draft, confirmed in A3-T5 and A5-T1)

```ts
type Course = { id; title; description; subject: string | null; gradeLevel: string | null; unitCount: number; createdAt; updatedAt };
type Unit = { id; courseId; title; position: number; lessons: LessonSummary[] };
type LessonSummary = { id; title; position: number; boardId: string | null; durationMinutes: number | null };
type Lesson = LessonSummary & { unitId; objectives: string; notes: string; resources: LessonResource[] };
type LessonResource = { id; assetId; label; position; asset: Asset };
```

| Method and path | Purpose |
|---|---|
| `GET /courses?page&size` · `POST /courses` · `GET/PATCH/DELETE /courses/{id}` | Course CRUD |
| `GET /courses/{id}/outline` | Course with its units and lesson summaries, in order |
| `POST /courses/{id}/units` · `PATCH/DELETE /units/{id}` | Unit CRUD |
| `PUT /courses/{id}/units/order` with `{ unitIds: string[] }` | Reorder units. The list must contain exactly the course's units. |
| `POST /units/{id}/lessons` · `GET/PATCH/DELETE /lessons/{id}` | Lesson CRUD |
| `PUT /units/{id}/lessons/order` with `{ lessonIds }` | Reorder lessons |
| `POST /lessons/{id}/board` | Create a board linked to the lesson. Returns `Board`. |
| `PUT /lessons/{id}/board` with `{ boardId \| null }` | Link or unlink an existing board |
| `POST /lessons/{id}/resources` with `{ assetId, label }` · `DELETE /lessons/{id}/resources/{resourceId}` | Lesson resources |

**Confirmed details (A3-T5, Architect, 2026-12-07).** These are compatible with the A5-T1 client:
- The reorder endpoints return `200` with the reordered list (`Unit[]` or `LessonSummary[]`). Clients may ignore the body.
- `POST /lessons/{id}/board` takes no body. It creates a new board titled after the lesson, links it, and replaces any existing link (the old board is not deleted).
- An `assetId` or `boardId` in a request body that the caller does not own returns `404 NOT_FOUND`, the same as a missing one.
- Free-text fields (`description`, `objectives`, `notes`) are capped at 10,000 characters (`400 VALIDATION_FAILED`). Titles are 1–200 characters. `subject` is at most 100 characters and `gradeLevel` at most 50 (CR-A5-12 review).
- In `PATCH`, an explicit `null` clears a nullable field, and an absent field is left unchanged.
- Everything under a soft-deleted course returns `404`. Ownership is checked through the course on every resource. The migration is `V007__curriculum_create_tables`.

### Curriculum search (CR-A5-12, approved 2026-12-07)

`GET /curriculum/search?q&page&size` is owner-only. It searches only the caller's own curriculum: there is no institution content and no external catalogue (MPD §4.5).

- `q` is required: trimmed, 2–200 characters, otherwise `400 VALIDATION_FAILED` (field `q`). Every word must match, case-insensitively.
- `size` is at most 50 (default 20).
- It searches course `title` and `description`, unit `title`, lesson `title`, `objectives` and `notes`, and lesson-resource `label`.
- It covers only rows under non-deleted courses. Resources whose asset is deleted are left out.
- PDF text inside assets is **not** searched in v1.

Response: `200` with `Page<CurriculumSearchHit>`:

```ts
type CurriculumSearchHit = {
  kind: 'course' | 'unit' | 'lesson' | 'resource';
  id: string;
  title: string;
  match: { field: 'title' | 'description' | 'objectives' | 'notes' | 'label'; excerpt: string }; // excerpt: plain text, ≤ 200 chars
  course: { id: string; title: string };
  unit: { id: string; title: string } | null;
  lesson: { id: string; title: string; boardId: string | null } | null;
  assetId: string | null; // resource hits only
};
```

- Ordering: title matches first, then other matches. Within each group the order is the implementer's choice, and it is not part of the contract.
- Clients render `excerpt` as text only.
- Gate: `features.curriculumSearch` (§2) is `true` only when the endpoint is implemented. The Library tab shows "Not available yet" until then.

## 8. AI (phase 4; approved 2026-12-07, AR-T10)

The binding detail is `docs/api-contracts/ai/ai-contract-proposal.md`, **revision 4**, approved by the Lead Architect on 2026-12-07: endpoints, DTOs, the SSE protocol, `CanvasProposal`, context assembly, intents, failure modes, quotas and persistence. Agent 3 implements it in A3-T7 and Agent 6 consumes it in A6-T2 to A6-T4. Amendments to the original constraints, all approved:
- a fifth endpoint, `DELETE /ai/conversations/{id}` (CC-4);
- `DELETE /ai/conversations/{id}` and `GET /ai/conversations` (summaries only) are exempt from the feature gate (CC-4, CR-A6-6);
- `CanvasProposal` gains `boardId`, `pageId` and `baseRevision` (CC-3), and a message carries at most one proposal (R1);
- problem extension members are defined once in §1 (CC-2).

Clarifications from the A3-T7 review (Architect, 2026-12-07; they refine revision 4 and change no endpoint or payload shape):
- **Deleted board.** When a conversation's board has been deleted, `POST /ai/conversations/{id}/messages` returns `409 BOARD_UNAVAILABLE` before the "different board" `400` check. The conversation stays readable and deletable.
- **Malformed JSON.** `415 UNSUPPORTED_MEDIA_TYPE` applies when the `Content-Type` is not `application/json`. A body sent as `application/json` that does not parse returns `400 VALIDATION_FAILED`, as everywhere else in the API.
- **Unknown intent.** An `intent` value outside the enum returns `400 VALIDATION_FAILED` with `errors[]` containing `{ field: "intent" }`, so the client can show a field message.
- **Numbers are strict.** Integer fields such as `questionCount` reject fractions and numbers sent as strings (`400 VALIDATION_FAILED`).
- **Explicit titles are kept.** A title is derived from the first message only when the create request had no `title`.

Clarifications from the #124 review (canvas proposals; Architect, 2026-12-07; they amend revision 4 §7, §9 and §10 and change no payload shape):
- **Table title width.** The title text box spans the table: `width = max(table width, 200)`. This replaces "fixed `width` 520" in §7.3 rule 7; the §9.9 fixture value follows from it.
- **`done.proposalsRejected`** counts every proposal attempt the server discarded (invalid, a second proposal, or a call under an intent that allows none), plus 1 when an intent that requires a proposal produced none. It can be greater than 1. The panel tells the teacher when a board suggestion could not be used.
- **Index keys are advisory.** The client re-keys inserts above the page's top element when the teacher applies a proposal. The server generates keys above the highest *valid* fractional-index key on the page and ignores invalid ones, so one malformed key never makes every proposal on that page fail. The canvas schema is unchanged.
- **Text colour on filled shapes (§7.3 rule 6).** Use whichever of `#FFFFFF` and `#1A1A1A` has the higher WCAG contrast ratio against the fill, instead of a fixed luminance threshold of 0.5.
- **Empty text.** A text element or list item whose text is empty after clean-up makes the proposal invalid (it is discarded and counted, never repaired). Empty table cells stay allowed and have no label.
- **Token limit with no output.** A reply that stops at the token limit having produced no text and no valid proposal ends with the `error` event `AI_OUTPUT_INVALID`, not an empty `done`. A reply with some content that stops at the limit still ends with `done`.

**No provider is chosen.** ADR-009 stays open (CR-AR-4). `capabilities.features.ai` is `false`, and the gated endpoints return `503 FEATURE_DISABLED`, until the product owner chooses a provider and the operator configures it through environment variables. A test-profile stub adapter is allowed in backend tests only.

The original constraints, all satisfied by the approved contract:

- Use the shape `POST /ai/conversations`, `GET /ai/conversations`, `GET /ai/conversations/{id}` and `POST /ai/conversations/{id}/messages`. The last one streams the response as `text/event-stream` with typed events (`delta`, `proposal`, `done` and `error`).
- Requests carry an explicit, user-visible context: board ID, page ID, an optional selection of element IDs and an optional lesson ID. The server fetches the context and never trusts client-sent document content for authorisation.
- Canvas changes come back as a `CanvasProposal { id, summary, operations: ({op:'insert', element} | {op:'update', id, patch} | {op:'delete', id})[] }`. The operations use canvas schema v1 types. The client validates them with Zod and applies them only when the user accepts.
- If AI is disabled or unconfigured, every endpoint returns `503 FEATURE_DISABLED` and `capabilities.features.ai` is `false`.
- Per-user rate limits and daily token quotas apply (`429 RATE_LIMITED`).

## 9. Sharing (v1, approved 2026-11-22)

See [`sharing.md`](./sharing.md): owner-managed, revocable view links for one board and the assets it references, plus the Copy board action (ADR-019). Named viewers and editors are deferred.
