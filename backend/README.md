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
| `OBJECT_STORAGE_ROOT_USER` / `OBJECT_STORAGE_ROOT_PASSWORD` | none (required by compose) | Local Silo credentials (compose only until A3-T4) |

The JVM runs in UTC (`ChalkAndTalkApplication.main`). This also avoids PostgreSQL rejecting legacy
host time-zone names such as `Asia/Calcutta`.

## What is implemented

| Area | Endpoints | Notes |
|---|---|---|
| System | `GET /api/v1/system/capabilities` *(public)*, `GET /actuator/health` *(public)*, `GET /actuator/info` *(public)* | All features `false` until implemented |
| Auth (identity) | `GET /auth/csrf`, `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Argon2id hashing (`{argon2}` delegating format), Spring Session JDBC, session-ID and CSRF-token rotation on login, login rate limit |
| Boards | `GET/POST /boards`, `GET/PATCH/DELETE /boards/{id}` | Owner-only (404 otherwise), soft delete, `BoardDeleted` event, `q` search |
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
- `board`: `board`, `board_document`, `BoardDeleted` and `BoardDocumentQuery` (api)
- `system`: capabilities
- `asset`, `curriculum`, `ai`: empty shells for later tasks (A3-T4, A3-T5, A3-T7)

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

## Known gaps (see `docs/agent-tasks/change-requests.md`)

- Canvas documents: `image.assetId` and `custom.data` asset IDs are not checked against the asset
  table (assets arrive in A3-T4). Registered `customType` data schemas are not validated (opaque by
  contract).
- The login rate limit is in memory: it is per instance and resets on restart. Behind a reverse
  proxy, enable `server.forward-headers-strategy` so it sees client IPs.
- A disabled account keeps an existing session until it expires. `GET /auth/me` ends it.
- No "workspace" model exists. It is not in the approved contracts (CR-001).
