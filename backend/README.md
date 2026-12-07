# Chalk-and-Talk Canvas — Backend

Spring Boot 4.2 modular monolith (Spring Modulith, ADR-001) on Java 21 and PostgreSQL 17.
Contracts: `docs/api-contracts/initial-api-contracts.md`, `docs/database/database-design.md`,
`docs/architecture/canvas-document-schema.md`.

## Prerequisites

- **JDK 21.** The Gradle wrapper runs its daemon on a JDK 21 toolchain
  (`gradle/gradle-daemon-jvm.properties`), so a different `JAVA_HOME` is fine as long as a JDK 21
  is installed or can be provisioned.
- **Docker** (Docker Desktop on Windows/macOS). It is needed for local PostgreSQL and for the
  integration tests (Testcontainers).

## First-time setup

From the repository root:

```bash
cp infrastructure/.env.example infrastructure/.env
# Edit infrastructure/.env: choose your own POSTGRES_USER/POSTGRES_PASSWORD and
# OBJECT_STORAGE_ROOT_USER/OBJECT_STORAGE_ROOT_PASSWORD (password at least 8 characters).
# Keep SESSION_COOKIE_SECURE=false only for plain-HTTP localhost.
docker compose -f infrastructure/docker-compose.yml up -d
```

This starts PostgreSQL 17 on `127.0.0.1:5432`, and S3-compatible object storage (PGSTY Silo,
ADR-007) on `127.0.0.1:9000`, with its console on `:9001`. The backend does not use object storage
until A3-T4.

`infrastructure/.env` is gitignored. Never commit it, and never put real values in `.env.example`.

## Commands (proposed for CLAUDE.md §7)

Run from `backend/`:

| Command | What it does |
|---|---|
| `./gradlew bootRun` | Starts the API on `http://localhost:8080`. Reads `../infrastructure/.env`. Flyway migrates on startup. |
| `./gradlew test` | Unit and integration tests (Testcontainers PostgreSQL 17) plus `ApplicationModules.verify()`. Needs Docker. |
| `./gradlew build` | Format check (Spotless, google-java-format), compile with `-Werror`, and tests. |
| `./gradlew spotlessApply` | Formats the sources. |
| `./gradlew exportOpenApi` | Regenerates `contracts/openapi/openapi.json` (ADR-003). |
| `./gradlew bootTestRun` | The seeded E2E backend for Playwright: Testcontainers database, stub AI, seed data (`docs/modules/backend/e2e.md`). Needs Docker. |

**OpenAPI `required` (CR-A1-9).** Response DTOs are records written with Jackson's default
inclusion, so every field is always present; a value that can be missing is written as `null` and
declared `@Schema(nullable = true)`. `shared.internal.RequiredResponseFields` (an `OpenApiCustomizer`)
lists every property of each schema reachable from a response as `required`, so generated
TypeScript fields are not optional. Request schemas are untouched. `RequiredResponseFieldsTest`
guards the rule and the null-is-written wire format.

On Windows, use `gradlew.bat` from `cmd`/PowerShell, or `./gradlew` from Git Bash.

Check that the app is up: `curl http://localhost:8080/actuator/health` returns `{"status":"UP"}`.

## Configuration

Every environment-specific value comes from an environment variable. No defaults exist for
credentials, so the app refuses to start without them.

| Variable | Default | Purpose |
|---|---|---|
| `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_DB` | `localhost` / `5432` / `chalkandtalk` | Database location |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` | none (required) | Database credentials |
| `SESSION_COOKIE_SECURE` | `true` | `Secure` flag on the `SESSION` cookie. Use `false` only for plain-HTTP localhost. |
| `SESSION_TIMEOUT` | `12h` | Session idle timeout |
| `SERVER_PORT` | `8080` | HTTP port |
| `APP_PUBLIC_ORIGIN` | `http://localhost:5173` | Web app origin for share-link URLs |
| `BOARD_REVISION_PRUNE_CRON` | `0 23 * * * *` | When old revision snapshots are pruned to the newest 50 (Spring cron; `-` disables) |
| `OBJECT_STORAGE_ROOT_USER` / `OBJECT_STORAGE_ROOT_PASSWORD` | none (required by compose) | Local Silo root credentials (compose) |
| `STORAGE_TYPE` | `filesystem` | Asset storage adapter (ADR-007): `filesystem` or `s3` |
| `STORAGE_FILESYSTEM_ROOT` | `~/.chalkandtalk/assets` | Object directory for `filesystem` |
| `STORAGE_S3_ENDPOINT` | empty (AWS) | S3-compatible endpoint, e.g. `http://localhost:9000` for Silo |
| `STORAGE_S3_REGION` / `STORAGE_S3_BUCKET` | `us-east-1` / none (required for `s3`) | Region and bucket |
| `STORAGE_S3_PATH_STYLE` | `false` | Path-style addressing (`true` for Silo) |
| `STORAGE_S3_ACCESS_KEY_ID` / `STORAGE_S3_SECRET_ACCESS_KEY` | empty | Static keys; empty uses the AWS default credentials chain |
| `STORAGE_S3_CREATE_BUCKET` | `false` | Create the bucket at startup if missing (local Silo convenience) |
| `ASSET_ORPHAN_SWEEP_CRON` | `0 17 3 * * *` | When the orphaned-object sweeper runs (Spring cron; `-` disables) |
| `AI_PROVIDER` / `AI_MODEL` / `AI_API_KEY` | empty | AI provider adapter, model and credential (A3-T7). Empty disables AI. No production adapter exists yet, and `stub` is refused outside the `test` profile. |
| `AI_MAX_OUTPUT_TOKENS` | `4000` | Output tokens per AI reply |
| `AI_RATE_LIMIT_PER_MINUTE` / `AI_MAX_CONCURRENT_STREAMS` | `10` / `2` | AI messages per user per sliding minute; open streams per user |
| `AI_DAILY_TOKEN_QUOTA` / `AI_SERVICE_DAILY_TOKEN_QUOTA` | `300000` / empty (no cap) | Tokens per user, and for all users, per UTC day |
| `AI_CONVERSATIONS_PER_HOUR` | `30` | AI conversations created per user per sliding hour |
| `AI_REQUEST_TIMEOUT_SECONDS` / `AI_PROVIDER_IDLE_TIMEOUT_SECONDS` | `120` / `30` | Total generation time; longest gap in provider output |
| `AI_CONVERSATION_RETENTION_DAYS` | empty (keep) | Purge AI conversations not updated for this many days (daily job) |
| `TRUSTED_PROXIES` | empty | Comma-separated reverse-proxy addresses or CIDR ranges whose `X-Forwarded-For` is honoured for per-IP rate limits. Empty ignores the header. |
| `AUTH_REGISTER_PER_HOUR_PER_IP` | `50` | Registration attempts per client IP per hour; every attempt counts (API §3) |
| `ASSET_UPLOADS_PER_HOUR` / `ASSET_UPLOAD_BYTES_PER_DAY` | `60` / `1GB` (1 GiB) | Per-user upload limits on `POST /assets` (API §5) |
| `SPA_ROOT` | empty (`/app/web` in the image) | Directory of the built web app to serve from this backend; empty: not served |
| `SPA_CONTENT_SECURITY_POLICY` | see `application.yml` | CSP of web-app responses |
| `MANAGEMENT_PORT` | unset | Prometheus metrics on this separate, unpublished port (`health` and `prometheus` only); unset: no metrics endpoint |
| `JAVA_OPTS` | `-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError` | JVM options (image only) |

The JVM runs in UTC (`ChalkAndTalkApplication.main`). This also avoids PostgreSQL rejecting legacy
host time-zone names such as `Asia/Calcutta`.

## What is implemented

| Area | Endpoints | Notes |
|---|---|---|
| System | `GET /api/v1/system/capabilities` *(public)*, `GET /actuator/health` *(public)*, `GET /actuator/info` *(public; not exposed when `MANAGEMENT_PORT` is set)* | A feature is `true` only once implemented (curriculum, revisions, sharing). `ai` is `true` only while a supported AI provider is configured |
| Auth (identity) | `GET /auth/csrf`, `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Argon2id hashing (`{argon2}` delegating format), Spring Session JDBC, session-ID and CSRF-token rotation on login, login rate limit |
| Boards | `GET/POST /boards`, `GET/PATCH/DELETE /boards/{id}`, `PUT/DELETE /boards/{id}/thumbnail` | Owner-only (404 otherwise), soft delete, `BoardDeleted` event, `q` search. See "Board thumbnails" below |
| Revisions and duplicate | `GET /boards/{id}/revisions`, `GET /boards/{id}/revisions/{rev}`, `POST /boards/{id}/revisions/{rev}/restore`, `POST /boards/{id}/duplicate` | Owner-only. See "Revisions and duplicate" below |
| Sharing | `GET/POST/DELETE /boards/{id}/share-links`, `DELETE /boards/{id}/share-links/{linkId}`, `GET /shared/{token}` *(public)*, `GET /shared/{token}/document` *(public)*, `GET /shared/{token}/assets/{assetId}/content` *(public)*, `POST /shared/{token}/copy` | See "Sharing" below |
| Assets | `POST /assets`, `GET /assets/{id}`, `GET /assets/{id}/content`, `DELETE /assets/{id}` | Owner-only (404 otherwise). See "Assets" below |
| Curriculum | `GET/POST /courses`, `GET/PATCH/DELETE /courses/{id}`, `GET /courses/{id}/outline`, `POST /courses/{id}/units`, `PUT /courses/{id}/units/order`, `PATCH/DELETE /units/{id}`, `POST /units/{id}/lessons`, `PUT /units/{id}/lessons/order`, `GET/PATCH/DELETE /lessons/{id}`, `POST/PUT /lessons/{id}/board`, `POST /lessons/{id}/resources`, `DELETE /lessons/{id}/resources/{resourceId}` | Owner-only. See "Curriculum" below |
| AI assistant | `GET/POST /ai/conversations`, `GET/DELETE /ai/conversations/{id}`, `POST /ai/conversations/{id}/messages` (SSE) | Owner-only. Disabled (`503 FEATURE_DISABLED`) until a provider adapter exists. See "AI assistant" below |
| Canvas document | `GET/PUT /boards/{id}/document` | `ETag`/`If-Match`, atomic compare-and-swap (`412` with `currentRevision`), `428`, `413` above 5 MB, `422` for an unsupported `schemaVersion`, full JSON Schema validation plus the invariants (see below) |

All paths are under `/api/v1`. Errors are RFC 9457 `application/problem+json` with `code` and
`requestId`. Every response carries `X-Request-Id`. Logs are JSON (Logstash format).

State-changing requests need the CSRF header: call `GET /api/v1/auth/csrf`, then send the
`XSRF-TOKEN` cookie value back as `X-XSRF-TOKEN`. A missing or wrong token returns `403` with
code `CSRF_INVALID` (type `.../problems/csrf-invalid`): re-prime and retry once.

## Modules

`com.chalkandtalk.<module>.{api,web,internal}`. Other modules may use only `api`. Spring Modulith
verifies this in `ModularityTest`.

- `shared`: error codes, problem-details advice, request IDs, UUID v7 `Ids`, `PageResponse`, clock
- `identity`: `app_user`, sessions, security filter chain, `CurrentUser` (api)
- `board`: `board`, `board_document`, `board_document_revision`, `board_share_link`,
  `BoardDeleted`, `BoardDocumentQuery`, `CanvasDocumentCheck`, `BoardLinking` and
  `BoardResponse` (api)
- `system`: capabilities; features that depend on runtime configuration report through
  `shared.api.FeatureAvailability`
- `asset`: `asset` table, upload validation, the `ObjectStorage` port and its adapters, and
  `AssetCopier` and `AssetContentStreamer` (api) for Duplicate, Copy board and shared viewing,
  and `AssetLookup` and `AssetResponse` (api) for lesson resources
- `curriculum`: `course`, `course_unit`, `lesson`, `lesson_resource` (A3-T5)
- `ai`: `ai_conversation`, `ai_message`, `ai_usage_daily` (A3-T7); uses `BoardDocumentQuery`,
  `BoardLinking` and `curriculum.api.LessonContextQuery`

Pages are not a table. Per ADR-005 they live inside the `jsonb` canvas document, which the
backend validates on save but does not model element by element.

## Canvas document validation (A3-T3b)

Every `PUT /boards/{id}/document` body goes through `CanvasDocumentValidator`:

1. The controller rejects bodies above 5 MiB with `413` before buffering them.
2. Strict parsing: duplicate keys and trailing content are `400`.
3. A whole-number `schemaVersion` other than 1 is `422 VALIDATION_FAILED` with
   `supportedSchemaVersion`. Every other failure is `400 VALIDATION_FAILED`.
4. The canonical JSON Schema, `contracts/canvas/canvas-document.schema.json`, validated with
   [networknt json-schema-validator](https://github.com/networknt/json-schema-validator)
   (Apache-2.0, pinned in `build.gradle.kts`). `processResources` copies the contract file onto the
   classpath at `contracts/canvas/`; it is never forked, and `CanvasSchemaCopyTest` fails if the copy
   differs. Element errors are reported against the branch that matches the element's `type`, not
   all seven `oneOf` branches.
5. The rules the schema cannot express (canvas schema §5): `boardId` equals the board, invariant 1
   (`pageOrder` lists exactly the pages; page keys equal page IDs), invariant 2 (`pageId` exists;
   `groupId` references a `group` on the same page; groups do not nest), invariant 3 (element keys
   equal IDs), invariant 4 (unique `index` per page), at most 10,000 elements per page, stroke
   `[x, y, pressure]` triples with pressure 0..1, line `[x, y]` pairs and the shape-parameter rules
   (`sides` for and only for `polygon`, `sweep` for `sector`, `innerRatio` for `ring`,
   `cornerRadius` for `rounded-rectangle` and `sticky-note`). They run once the structure is valid.

`errors[]` holds at most 20 entries. Each `field` is an RFC 6901 JSON Pointer into the document
(`""` is the whole document), for example `/elements/<id>/fill/color`. `custom.data` is opaque.
Evaluation stops early on hostile input, and the validator's error lists are bounded.

## Revisions and duplicate (A3-T6)

- **Snapshots.** A successful document save copies the new document into `board_document_revision`
  (in SQL, in the same transaction) unless the board has a snapshot newer than 5 minutes. The save's
  row lock on `board_document` serialises this per board. `RevisionRetentionJob` keeps the newest
  50 per board (`BOARD_REVISION_PRUNE_CRON`, hourly by default; `-` disables).
- **Restore** locks the document, snapshots the current revision (regardless of the interval, so
  the restore can be undone), then saves the snapshot as a new revision and returns
  `{ revision }` with the new `ETag`. A snapshot with another `schemaVersion` is `422`.
- **Duplicate** (`{ title? }`, default `"Copy of <title>"` trimmed to 200 characters, as for Copy
  board in sharing section 6) creates a board whose document is a deep copy of the current one:
  `boardId` replaced, page and element IDs kept, revision 1, no revisions copied. Every asset the
  document references in `image.assetId` or in `custom.data.assetId` of `curriculum/pdf-page` and
  `teaching-tools/model-3d`, **and that the board owner owns and has not deleted**, gets a new asset
  row with the same storage key (no byte copy), and the document is rewritten to the new IDs.
  Other references are left as they are. `asset.api.AssetCopier` does this inside the board
  transaction: it share-locks the source rows, then takes the storage-key advisory lock that asset
  delete takes, in that order, so delete and copy cannot deadlock or lose the stored bytes.
- `capabilities.features.revisions` is now `true`.

## Sharing (A3-T9, docs/api-contracts/sharing.md)

- **Tokens:** 32 bytes from `SecureRandom`, base64url (43 characters). Only `SHA-256(token)` is
  stored (`board_share_link.token_hash`, unique). The URL `<APP_PUBLIC_ORIGIN>/s/<token>` is
  returned once by `POST /boards/{id}/share-links` and never again. Lookups are by hash, with a
  final `MessageDigest.isEqual`. Malformed tokens are rejected without a query.
- **Owner endpoints:** owner-only (`404`). At most 20 active links per board (`409`,
  `reason: SHARE_LINK_LIMIT`; the board row is locked while counting). `expiresAt` must be in the
  future and at most 365 days ahead (`400`). Revoking is idempotent. Soft-deleting a board revokes
  its links in the same transaction, and viewer lookups also check `board.deleted_at`.
- **Viewer endpoints** are public GETs (`/api/v1/shared/**` is on the anonymous allow-list) and
  never create a session. Unknown, malformed, revoked and expired tokens and deleted boards all
  get the same `404` body. Asset content is served only if the **current** document references the
  asset (`image.assetId`, or `custom.data.assetId` of `curriculum/pdf-page` and
  `teaching-tools/model-3d`) **and** the board owner owns it, through `asset.api.AssetContentStreamer`
  (the same Range/ETag streaming as `/assets/{id}/content`). `last_accessed_at` is written at most
  once a minute.
- **Copy board** (`POST /shared/{token}/copy`) needs a session and the CSRF header. It reuses
  Duplicate's `copyBoard`: `"Copy of <title>"`, new asset rows for the owner's live referenced
  assets, taken under the asset delete lock. Links are not copied.
- **`SharedResponseFilter`** (ahead of Spring Security, so errors are covered too) adds
  `Cache-Control: private, no-store` (asset content: `private, max-age=300`), `Referrer-Policy:
  no-referrer`, `X-Robots-Tag: noindex, nofollow` and `nosniff` to every `/shared/**` response, and
  enforces 120 requests per minute per client IP. Copies are limited to 10 per hour per user. Both
  return `429 RATE_LIMITED` with `limit`, `retryAfterSeconds`, `resetsAt` and `Retry-After`.
- **Rate limits are per instance and in memory** (`FixedWindowRateLimiter`). Each API instance
  keeps its own counters, which reset on restart, so N instances allow up to N times the
  configured limit. **A distributed limiter (for example backed by PostgreSQL or a shared cache)
  is required before running more than one instance in production.** The client IP is the TCP
  peer unless `TRUSTED_PROXIES` is set (see Client IP below).
- **Redaction:** problem `instance` values and logged paths replace the token segment with
  `redacted` (`RequestPaths`).
- `capabilities.features.sharing` is now `true`.

## Curriculum (A3-T5, API §7)

- **Tables** (`V007__curriculum_create_tables`, database design §3.4): `course` (soft delete),
  `course_unit`, `lesson` (`board_id` FK `ON DELETE SET NULL`) and `lesson_resource` (FK to
  `asset`). Positions are 0-based and dense per parent; `UNIQUE (parent, position) DEFERRABLE
  INITIALLY DEFERRED` lets a reorder or a gap-closing delete rewrite positions in one transaction.
- **Ownership:** every lookup joins up to the course and requires `owner_id` = caller and
  `deleted_at IS NULL`, so anything under another user's or a soft-deleted course is `404`
  (AI contract R4 relies on this for lessons).
- **Ordering:** new units, lessons and resources are appended. The parent row is locked
  (`FOR UPDATE`: course for units, unit for lessons, lesson for resources), so concurrent appends
  get distinct positions. `PUT …/order` must list exactly the current children once each
  (`400`, `errors[0].field` = `unitIds`/`lessonIds`) and returns `200` with the list in its new
  order. Deleting a child closes the gap.
- **Boards:** `POST /lessons/{id}/board` creates a board titled like the lesson through
  `board.api.BoardLinking` (same transaction) and replaces any earlier link; the earlier board is
  kept. `PUT /lessons/{id}/board` takes `{ boardId }` (must be present; `null` unlinks); the board
  must be the caller's live board (`404` otherwise) and is locked `FOR SHARE` until commit. A
  board's soft delete (`BoardDeleted`, handled synchronously in the delete transaction) unlinks its
  lessons; a hard delete is covered by `ON DELETE SET NULL`.
- **Resources:** `assetId` must be the caller's live asset (`404` otherwise), looked up through
  `asset.api.AssetLookup`; `LessonResource.asset` is the same `Asset` JSON as `GET /assets/{id}`.
  A resource whose asset is later deleted is left out of responses (its row stays).
- **Validation:** titles and labels are trimmed, 1–200 characters; `description`, `objectives` and
  `notes` at most 10,000 characters; `subject` ≤ 100, `gradeLevel` ≤ 50 (blank → `null`);
  `durationMinutes` > 0. In a `PATCH`, an absent field is unchanged and an explicit `null` clears a
  nullable field (`subject`, `gradeLevel`, `durationMinutes`).
- `capabilities.features.curriculum` is now `true`.

## Board thumbnails (A3-T8, API §4 "Thumbnails")

- **Columns** (`V008__board_thumbnail`): `board.thumbnail_asset_id` (FK to `asset`, `ON DELETE SET NULL`) and `board.thumbnail_revision`, the board revision the image was rendered from. They are written with plain SQL and are not mapped on the `Board` entity, so a rename or a document save never overwrites them and setting a thumbnail does not change `updatedAt`.
- **`PUT /boards/{id}/thumbnail`** (multipart `file` and `revision`): the board row is locked `FOR UPDATE`, so concurrent uploads are serialised. Then:
  - a revision the board has not reached is `400` (field `revision`; approved, contract PR #91);
  - a revision older than the stored thumbnail's is `409` with `reason: "STALE_THUMBNAIL"`; the same revision replaces it;
  - the file goes through the normal asset pipeline with a restriction (`asset.api.ThumbnailAssets`): PNG or WebP by magic bytes (`415` otherwise), at most 256 KB and 640 px on each side (`413`);
  - it is stored as a `READY` `IMAGE` asset of the board owner, and the previous thumbnail asset is marked `DELETED` in the same transaction (its object is removed after commit when no live row needs it, otherwise by the sweeper). If the transaction rolls back after the object was stored, the object is removed after the rollback.
  - The response is `200` with `Board`.
- **`DELETE /boards/{id}/thumbnail`**: `204`, idempotent; clears both columns and discards the asset.
- **`thumbnailUrl`** is `/api/v1/assets/{thumbnailAssetId}/content` in `Board` and `BoardSummary`, or `null`. If the owner deletes the asset through `DELETE /assets/{id}`, the row is only marked deleted, so the board reads check the IDs through `AssetLookup` (one query per list page) and report `null`. Shared-board responses never include it. Duplicate and Copy board do not copy it.

## AI assistant (A3-T7, `docs/api-contracts/ai`)

- **Tables** (`V009__ai_create_tables`): `ai_conversation` (owner, optional board and lesson,
  title, and `title_is_default`, so the first message replaces only a default title, never one the
  teacher gave), `ai_message` (role, status `STREAMING`/`COMPLETE`/`FAILED`/`CANCELLED`, content blocks as
  `jsonb`, usage, error) and `ai_usage_daily` (tokens per user per UTC day, upserted).
- **Availability.** AI is enabled only when `AI_PROVIDER` names a provider adapter, `AI_MODEL` is
  set and, if the adapter needs one, `AI_API_KEY` is set. There is **no production adapter yet**
  (ADR-009 leaves the provider open), so outside tests AI is always disabled:
  `capabilities.features.ai` is `false` and every AI endpoint except the conversation list and
  delete returns `503 FEATURE_DISABLED`. The only adapter is `StubAiProvider`, a scriptable test
  double in `src/test` with `@Profile("test")`. `AI_PROVIDER=stub` outside the `test` profile stops
  startup.
- **Request checks** (`AiRequestFilter`, after Spring Security): the feature gate, then `415` for a
  non-JSON body and `413` above 64 KiB. Unknown JSON fields, malformed JSON and values of the wrong
  type are `400 VALIDATION_FAILED`; a wrong type (an unknown `intent`, or a `questionCount` that is
  not a JSON integer, such as `2.5` or `"2"`) names the field in `errors[]`. Errors before the stream
  are `application/problem+json` even when the request asks for `text/event-stream`.
- **Async timeout:** with AI enabled, startup fails unless `spring.mvc.async.request-timeout`
  (default `150s`, env `SPRING_MVC_ASYNC_REQUEST_TIMEOUT`) is at least
  `AI_REQUEST_TIMEOUT_SECONDS` + 15 s, so a stream always ends itself with a terminal event.
- **Conversations:** create (`201` with `Location`), list (optionally by `boardId`), get with
  messages, delete. A foreign or unknown conversation, board or lesson is `404`.
- **Messages** (`POST .../messages`) stream `text/event-stream`: `delta` and `proposal` events,
  then one `done` or `error` event, with `: keep-alive` comments after 15 s of silence. The context (board document,
  selection, page, lesson) is assembled on the server from the IDs the client sends; client text is
  never trusted as context. Guards: `409` with `reason` `STREAM_IN_PROGRESS`, `CONVERSATION_FULL`
  (100 messages) or `BOARD_UNAVAILABLE` (board deleted); `429 RATE_LIMITED` with `limit`
  (`REQUESTS_PER_MINUTE`, `CONCURRENT_STREAMS`, `DAILY_TOKENS`, `SERVICE_DAILY_TOKENS`,
  `CONVERSATIONS_PER_HOUR`), `retryAfterSeconds`, `resetsAt` (not for `CONCURRENT_STREAMS`) and
  `Retry-After`. Only accepted messages count towards the per-minute limit: a message refused by
  the `409` re-checks after admission is un-counted.
- **Streaming:** the provider runs on its own virtual thread. The request is cancelled on client
  disconnect (detected on the next write or heartbeat), on the idle timeout and on the total
  timeout, and the reply is stored as `CANCELLED` or `FAILED` with the text received so far. The
  concurrency slot is always released. Log lines on stream threads keep the request ID. Every
  event is flushed to the socket as it is written (`AiConversationController.ResponseFlushingStream`:
  since Spring Framework 7.0.6 a `StreamingResponseBody`'s own `flush()` is a no-op). The stream
  runs on its own thread, which Spring MVC never interrupts, so a disconnected reply is always
  stored. Each `: keep-alive` heartbeat is written in two flushed parts 500 ms apart. A client that
  closed its connection normally is therefore noticed within one heartbeat (15 s + 0.5 s), not two.
  `AiStreamSocketTest` checks all of this on a real port.
- **Housekeeping** (`AiHousekeeping`): a deleted board detaches its conversations (they stay
  readable; new messages are `409 BOARD_UNAVAILABLE`); `STREAMING` rows older than the request
  timeout are marked `FAILED` at startup and every 10 minutes; with
  `AI_CONVERSATION_RETENTION_DAYS` set, old conversations are purged daily (usage rows are kept).
- **Proposals** (AI contract §7): the model never writes canvas JSON. Intents that allow a
  proposal (§9.10) offer the provider one tool, `propose_canvas_content`, whose arguments are a
  small layout description (`LayoutTools`, a JSON Schema per intent): a stack of headings,
  paragraphs, numbered steps or questions and section titles; a mind map (centre, 2 to 8
  branches, up to 4 children each); or a table (header and up to 11 rows, at most 6 columns).
  Practice questions and worksheets get no kind for answers, and the instructions say answers
  never go on the board. `ProposalBuilder` treats the arguments as untrusted input:
  - strict JSON parsing (duplicate keys and trailing content rejected), then the tool's JSON
    Schema (unknown properties rejected);
  - layout by the server (§7.3): new UUID v7 IDs not used in the document, `index` keys after the
    page's highest valid key, ignoring invalid ones (a port of `fractional-indexing`'s `generateNKeysBetween`), the placement, else
    40 units right of the selection, else 40 below the page content, else `(0, 0)`, rounded to
    2 decimals; `text` (sans, 32 or 24, width 520, left), `shape` (rectangle or ellipse) and
    `line` only; plain text runs (Markdown not interpreted, control characters removed, at most
    2,000 characters, counted in code points, per element; text that is empty after clean-up
    invalidates the proposal, while empty table cells just get no label); text and line colours are
    whichever of `#FFFFFF` and `#1A1A1A` has the higher WCAG contrast ratio against the page
    background, and accents and fills come from a fixed palette whose fills take the same text
    colour under that rule;
  - validation: at most one proposal per reply, the intent's operation cap, 256 KiB, the client's
    §7.5 insert rules, and the save validation (JSON Schema, invariants, element limit, 5 MiB) of
    the base document plus the proposal, through `board.api.CanvasDocumentCheck`.

  A failing call is discarded, not repaired, and counted in `done.proposalsRejected`; so is a
  required proposal (`exactly 1` in §9.10) that never came on a normal end. A reply with neither
  text nor a valid proposal ends with `AI_OUTPUT_INVALID`, also when it stopped at the token limit. A valid proposal is the next content
  block and one `proposal` event. Nothing is ever written to the board by the server: the teacher
  applies a proposal on the client. Rate limits and concurrency slots are in memory (per instance).

## Operations (`docs/modules/backend/operations.md`)

- **Image.** The production image is `infrastructure/docker/app.Dockerfile`: one image holding the backend and the built web app, served from one origin, running as non-root.
- **Deployment.** The example is `infrastructure/docker-compose.prod.example.yml` (Caddy TLS, the app, PostgreSQL 17 on an internal network), with settings in `infrastructure/.env.prod.example`.
- **Health and metrics.** `/actuator/health` (includes the database check) is the health check and readiness signal. Logs are one JSON object per line, with `requestId`. Prometheus metrics are served only on `MANAGEMENT_PORT`.
- **Backups.** `infrastructure/backup/backup.sh` and `restore.sh` back up and restore. `BackupRestoreTest` runs the same `pg_dump`/`pg_restore` options.
- **Migrations.** `MigrationFilesTest` keeps Flyway migrations named, gap-free and unchanged once released. A new migration must be added to `src/test/resources/db/migration-checksums.txt`.
- **Rate limits.** Login, registration (per IP), uploads (per user, per hour and per UTC day), sharing and AI; all in memory per instance.

## Seeded E2E backend (`docs/modules/backend/e2e.md`)

`SERVER_PORT=8080 ./gradlew bootTestRun --no-daemon` starts the real API for Playwright. It runs on
a throwaway Testcontainers PostgreSQL and never touches the development database or reads
`infrastructure/.env`. It uses the test-only stub AI provider, which gives deterministic replies
labelled `**[E2E stub reply]**` and valid proposals. It seeds one teacher, board, course, unit and
lesson, and writes them to `build/e2e/seed.json`.

- Message markers such as `[e2e:invalid-proposal]` or `[e2e:hang]` select failure modes.
- `E2E_AI_PROVIDER=` starts it with the assistant disabled.
- All of it is in test sources (`com.chalkandtalk.e2e`, `application-e2e.yml`), so none of it
  ships in the jar.

## Client IP behind a proxy

Per-IP rate limits (login, shared-board viewers) key on `shared.api.ClientAddresses`. By default
`X-Forwarded-For` is ignored and the TCP peer is the client, because any client can send that
header. Set `TRUSTED_PROXIES` (`chalkandtalk.http.trusted-proxies`) to the reverse proxies' addresses
or CIDR ranges, and the header is honoured only on requests whose peer is one of them: it is read
right to left, trusted proxies are skipped, and the first other address is the client. A malformed
entry stops the walk at the last trusted hop. Entries are parsed as IP literals only (no DNS); an
invalid `TRUSTED_PROXIES` entry fails startup. Do not also enable `server.forward-headers-strategy`.

## Assets (A3-T4)

`POST /api/v1/assets` takes `multipart/form-data` with a `file` part. Tomcat spools the part to disk
from the first byte; the service then works from a temporary file and never holds the whole file in
memory:

1. **Type from magic bytes only.** The client `Content-Type` and file extension are ignored. PNG,
   JPEG, GIF, WebP, PDF (`%PDF-`) and GLB (glTF 2.0 header whose length equals the file size, first
   chunk JSON) are accepted; everything else, including SVG and HTML, is `415`.
2. **Per-kind size limit** after sniffing: 20 MiB for images, 50 MiB for PDFs and models (`413`).
   Images are also capped at 50 megapixels (width x height from the header, `413`).
   The servlet caps (`max-file-size: 50MB`) reject anything larger before the controller runs.
3. **Bounded metadata.** Image width and height come from the header only (no pixel decoding; the
   JPEG segment walk is capped). PDF pages are counted with Apache PDFBox 3.0.8 reading from disk,
   with a temp-file stream cache and a 15 s timeout (`chalkandtalk.assets.pdf-parse-timeout`).
   Password-protected, unparseable and zero-page PDFs are `415`.
4. **sha256**, then `ObjectStorage.put("assets/<id>", file)`, then a `READY` row. If the insert
   fails, the object is deleted. `original_filename` is sanitised (last path segment, NFC, control
   and bidi characters removed, `<>:"/\|?*;` replaced, at most 255 characters).

`GET /assets/{id}/content` streams from storage with `Content-Type`, `Content-Length`,
`Cache-Control: private, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`,
`ETag: "<sha256>"`, `Accept-Ranges: bytes` and `Content-Disposition: inline` with the sanitised name.
A single `Range` gives `206` with `Content-Range` (S3 reads use a ranged GET); an unsatisfiable one
gives `416` with `Content-Range: bytes */<size>`; several ranges are ignored (`200`). `If-Range`
and `If-None-Match` (`304`) are honoured.

`DELETE /assets/{id}` marks the row `DELETED` under a row lock and a transaction-scoped advisory
lock on its `storage_key`. The stored object is deleted after commit only if no row with another
status still references the key (keys are deliberately not unique: Copy board, A3-T9, must take
the same lock when it adds a reference). Deleted assets are `404` everywhere.

**Orphan sweeper.** `OrphanObjectSweeper` (daily at 03:17, `ASSET_ORPHAN_SWEEP_CRON`, `-` disables)
pages through the stored `assets/` keys with their last-modified times and removes an object when
either (a) at least one row references it and none is live (a post-commit delete that failed), or
(b) no row references it and it was written more than 24 hours ago (an upload that stored its
object and then crashed before its row committed). Younger unreferenced objects are kept, because
an upload in progress stores its object before inserting its row. Each removal re-checks the
references under the same advisory lock as delete, Duplicate and Copy board. It is idempotent and
safe to run on several instances.

**Storage port (ADR-007).** `ObjectStorage` has two adapters: `FilesystemObjectStorage` (default;
atomic write-then-move, keys cannot escape the root) and `S3ObjectStorage` (AWS SDK v2 2.60.0,
synchronous client, path-style for Silo). The same contract tests run against both, the S3 one
against PGSTY Silo in Testcontainers (`SiloContainer`, image pinned as in compose).

**CSRF.** The token is read from the `X-XSRF-TOKEN` header only. The `_csrf` form parameter is no
longer accepted, so a multipart body is never parsed before the request is authenticated.

## Known gaps (see `docs/agent-tasks/change-requests.md`)

- Canvas documents: `image.assetId` and `custom.data` asset IDs are not checked against the asset
  table. Registered `customType` data schemas are not validated (opaque by
  contract).
- Assets: a PDFBox parse that times out is interrupted but cannot be force-stopped. An object left
  by a crashed upload is kept for 24 hours before the sweeper removes it. `PENDING`
  and `FAILED` are never written: processing is synchronous. `capabilities.features.pdfImport`
  stays `false` until the PDF import feature (A5-T3) ships.
- AI: no production provider adapter exists, so AI is disabled outside tests. The v1 server emits
  only `insert` proposals (AI contract §7.2); text heights for placement are estimates (§15 Q9).
- All rate limits (login, shared-board viewers per IP, Copy board per user, AI requests and
  streams per user) are in memory: per
  instance, reset on restart. A distributed limiter is required before multi-instance production.
- A disabled account keeps an existing session until it expires. `GET /auth/me` ends it.
- No "workspace" model exists. It is not in the approved contracts (CR-001).
