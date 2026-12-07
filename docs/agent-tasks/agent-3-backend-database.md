# Agent 3: Backend and Database

Branch: `agent-3/backend` · Worktree: `C:/Desktop/chalk-and-talk-backend`
Read first: `CLAUDE.md`, `system-architecture.md` §5–6, `module-boundaries.md` §4, `docs/database/database-design.md`, `docs/api-contracts/initial-api-contracts.md`

**Files owned:**
- `backend/**`
- `infrastructure/**`
- `contracts/openapi/openapi.json` (generated output only)
- `docs/modules/backend/**`

You implement **all** Java and database code, including the `ai` module, against contracts the Architect approves.

---

## A3-T1: Backend scaffold (start immediately)

**Objective:** a runnable Spring Boot modular monolith with database, CI-ready tests and no secrets.

**Scope:**
- A Gradle (Kotlin DSL) project with the wrapper, Java 21 toolchain and the latest stable Spring Boot release. Pin exact versions.
- Spring Modulith with packages `shared`, `identity`, `board`, `asset`, `curriculum`, `ai` and `system`, using the `api/`, `web/` and `internal/` sub-package layout.
- Flyway, Spring Data JPA and the PostgreSQL driver.
- `infrastructure/docker-compose.yml` with `postgres:17` and MinIO, `.env.example` with placeholder values, and `.env` gitignored.
- RFC 9457 problem-details handling with the stable `code` field.
- A request ID filter and JSON logging.
- Actuator health and info.
- springdoc, plus a Gradle task that exports `contracts/openapi/openapi.json`.
- `GET /api/v1/system/capabilities`, with every feature `false` until implemented.
- **Security baseline, following ADR-006 and architecture §6:** a Spring Security filter chain with `CookieCsrfTokenRepository` (`XSRF-TOKEN` cookie, `X-XSRF-TOKEN` header), a JSON problem+json 401 entry point, and a public allow-list of only `/actuator/health` and `/api/v1/system/capabilities` (`/actuator/info` removed 2026-12-07; see architecture §Observability). Everything else requires authentication. No login endpoints or users yet; those are A3-T2. Do not add JWTs, CORS or an in-memory default user.

**Dependencies:** none.

**Acceptance criteria:**
- `docker compose -f infrastructure/docker-compose.yml up -d` followed by `./gradlew bootRun` starts the app, and `/actuator/health` reports `UP`.
- `./gradlew test` passes, including `ApplicationModules.verify()`.
- No credentials appear in tracked files. A secret scan (gitleaks or similar) is clean.
- The PR lists the commands for `CLAUDE.md` §7.

**Tests required:**
- The Modulith verification test.
- A context-load test with Testcontainers PostgreSQL.
- A problem-details controller advice test.
- A capabilities endpoint test.
- Security baseline tests: public paths are reachable anonymously, any other path returns a problem+json 401, and a state-changing request without a CSRF token is rejected.

**Definition of done:** CLAUDE.md DoD.

---

## A3-T2: Identity and authentication

**Objective:** secure registration, login and sessions, as specified in API §3.

**Scope:**
- The `app_user` and Spring Session JDBC migrations.
- Argon2id through `DelegatingPasswordEncoder`.
- The Spring Security filter chain: session cookie (HttpOnly, Secure configurable for local dev, SameSite=Lax), `CookieCsrfTokenRepository`, session fixation protection and a JSON 401 entry point.
- The endpoints `csrf`, `register`, `login`, `logout` and `me`.
- A login rate limit: 10 attempts per 15 minutes per email and per IP, in memory with a documented limitation.
- A `CurrentUser` accessor in `identity.api`.

**Dependencies:** A3-T1.

**Acceptance criteria:**
- Every contract case in API §3 is covered, including duplicate email, a wrong password with a generic message, CSRF rejection without the header, and session rotation on login.

**Tests required:**
- MockMvc or WebTestClient tests per endpoint and error case.
- Password encoder tests.
- Testcontainers repository tests.

**Definition of done:** CLAUDE.md DoD, plus the OpenAPI export is updated.

---

## A3-T3: Boards and canvas document persistence

**Objective:** board CRUD and safe document saves, as specified in API §4 and database §3.2.

**Scope:**
- The `board` and `board_document` migrations.
- The board CRUD endpoints, with owner-only access returning 404 otherwise.
- Creating a board creates the initial document.
- `GET` and `PUT` for the document, using `ETag`/`If-Match` and an atomic compare-and-swap.
- Validation against `contracts/canvas/canvas-document.schema.json` (with networknt json-schema-validator or equivalent) and invariants 1–3, plus a size limit.
- A `BoardDeleted` event.

**Dependencies:** A3-T2. Schema validation needs the JSON Schema from A2-T2. Until it lands, validate the envelope only (`schemaVersion`, `boardId`, `pages`, `pageOrder`, `elements` present, size) and note the gap in the PR.

**Acceptance criteria:**
- Concurrent PUTs with the same revision: exactly one succeeds and the other gets `412` with `currentRevision`.
- Another user's board returns 404 for every verb.
- A 5 MB+1 document returns 413.

**Tests required:**
- An integration test per endpoint and error code.
- A concurrency test with parallel saves.
- Schema validation tests with valid and invalid fixtures.

**Definition of done:** CLAUDE.md DoD.

---

## A3-T4: Assets

**Objective:** safe upload and serving of images, PDFs and GLB models (API §5).

**Scope:**
- The `asset` migration.
- A `StoragePort`, with filesystem (dev) and S3-compatible (MinIO) adapters, selected by config.
- Multipart upload with streaming to storage.
- MIME detection from magic bytes (Apache Tika core or equivalent), size limits and sha256.
- Image dimensions and PDF page count, the latter using PDFBox.
- Range-capable content streaming with security headers.

**Dependencies:** A3-T2.

**Acceptance criteria:**
- A renamed `.exe` uploaded as `.png` is rejected with 415.
- Oversized files return 413 without buffering the whole file in memory.
- Another user's asset returns 404.

**Tests required:**
- Integration tests with Testcontainers PostgreSQL and MinIO.
- Unit tests for detection and limits.

**Definition of done:** CLAUDE.md DoD.

---

## Later tasks

These are listed in the backlog and specified when they are scheduled:
- **A3-T5:** Curriculum (API §7)
- **A3-T6:** Board revisions and duplication
- **A3-T7:** AI module, implementing the approved AI contract and the ADR-009 provider
- **A3-T8:** Thumbnails

---

## Plan update, 2026-11-22

- **Merge order:** A3-T1 (committed `0b4808a`) → A3-T2 → A3-T3, as separate commits or PRs.
- **Default first page:** Paper `{ "color": "#FFFFFF", "pattern": "none" }` (CR-A3-5).
- **No "workspace" aggregate** (CR-A3-4, rejected).
- **The repository is private** (CR-AR-6). Push and open PRs only there.

### A3-T4 (scope note)
`asset.storage_key` is **not unique**. Delete a stored object only when no non-deleted row references its key (DB §3.3), for Copy board.

### A3-T9: sharing backend (contract `docs/api-contracts/sharing.md`, ADR-019)
- **Scope:**
  - Migration `board_share_link` (DB §3.2.1).
  - Owner endpoints: create, list and revoke one or all.
  - Viewer endpoints: `/shared/{token}`, `/document`, `/assets/{assetId}/content`, the last only for assets referenced by the current document in the §5 fields.
  - `POST /shared/{token}/copy` (authenticated, CSRF), including asset rows for the copying teacher.
  - Hashed tokens with constant-time lookup; rate limits; headers; tokens redacted from logs.
  - Links revoked on board soft-delete; `features.sharing` in capabilities.
- **Depends on:** A3-T3, A3-T4.
- **Acceptance:**
  - Integration tests for each endpoint and error.
  - Revoked, expired, unknown and deleted-board links return identical `404`s.
  - An unreferenced asset returns `404` through the link.
  - Revocation takes effect on the next request.
  - No owner identity in shared responses.
  - The copy is independent of the source and keeps no share links.
  - Brute-force attempts are rate-limited.
  - No session is created for viewers.

### A3-T7 (scope note)
Provider-independent (ADR-009). The `AiProvider` port plus the test-profile stub are enough for A6-T4. No production adapter is chosen until A6-T5 and the ADR-009 decision. Includes CR-A6-6, CR-A6-7 and CR-A6-8.
