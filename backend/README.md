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
| `SERVER_PORT` | `8080` | HTTP port |
| `OBJECT_STORAGE_ROOT_USER` / `OBJECT_STORAGE_ROOT_PASSWORD` | none (required by compose) | Local Silo credentials (compose only until A3-T4) |

The JVM runs in UTC (`ChalkAndTalkApplication.main`). This also avoids PostgreSQL rejecting legacy
host time-zone names such as `Asia/Calcutta`.

## What is implemented

| Area | Endpoints | Notes |
|---|---|---|
| System | `GET /api/v1/system/capabilities` *(public)*, `GET /actuator/health` *(public)*, `GET /actuator/info` *(public)* | All features `false` until implemented |
| Security baseline | everything except the three public paths returns `401` problem+json | CSRF (`XSRF-TOKEN` cookie, `X-XSRF-TOKEN` header) on every state-changing request; no users or login yet (A3-T2) |

All paths are under `/api/v1`. Errors are RFC 9457 `application/problem+json` with `code` and
`requestId`. Every response carries `X-Request-Id`. Logs are JSON (Logstash format).

State-changing requests must send the `XSRF-TOKEN` cookie value back as `X-XSRF-TOKEN`. The
endpoint that primes the cookie (`GET /api/v1/auth/csrf`) arrives with A3-T2.

## Modules

`com.chalkandtalk.<module>.{api,web,internal}`. Other modules may use only `api`. Spring Modulith
verifies this in `ModularityTest`.

- `shared`: error codes, problem-details advice, request IDs
- `identity`: security filter chain (users and sessions arrive with A3-T2)
- `system`: capabilities
- `board`, `asset`, `curriculum`, `ai`: empty shells for later tasks (A3-T3, A3-T4, A3-T5, A3-T7)

## Known gaps (see `docs/agent-tasks/change-requests.md`)

- No database migrations yet. The first ones (identity) arrive with A3-T2.
- No "workspace" model exists. It is not in the approved contracts (CR-001).
