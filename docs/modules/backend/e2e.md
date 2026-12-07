# Seeded E2E backend

The real Spring Boot API, started for Playwright with:

- a throwaway PostgreSQL 17 from Testcontainers with random credentials. It never touches the development database and never reads `infrastructure/.env`;
- the **test-only** stub AI provider, which gives deterministic, clearly labelled replies and valid canvas proposals;
- one seeded teacher, board, course, unit and lesson, written to a seed file that the specs read.

Everything lives in the backend's test sources (`backend/src/test/java/com/chalkandtalk/e2e`, `backend/src/test/resources/application-e2e.yml`). None of it is in the production jar. `AiGate` still refuses the stub outside the `test` profile, and `features.ai` stays `false` in every non-test configuration.

## Start it

Requirements: JDK 21 and Docker, the same as `./gradlew test`.

```sh
cd backend
SERVER_PORT=8080 ./gradlew bootTestRun --no-daemon
```

`bootTestRun` is Spring Boot's Gradle task for running the application with the test classpath. Its main class is `com.chalkandtalk.e2e.E2eApplication`, which starts the application with the `test` and `e2e` profiles and `TestcontainersConfiguration`. The API is ready, and the seed file written, when the log shows:

```
E2E seed ready: teacher e2e-seed-…@example.test, board …; details in …/backend/build/e2e/seed.json
```

Point the SPA at it as usual: `pnpm dev` proxies `/api` to `API_PROXY_TARGET`, which defaults to `http://localhost:8080`. Stop the backend with Ctrl+C. Testcontainers removes the database container, and the next start seeds fresh data.

A Playwright `webServer` entry can start it as well, for example with `command: 'cd ../../backend && ./gradlew bootTestRun --no-daemon'`, `url: 'http://localhost:8080/actuator/health'` and `timeout` of about 180 s on a cold Gradle cache. The harness and config belong to Agent 1 (A6-T4 and AR-T9 decide how to wire it). This document only describes the backend side.

## Configuration

All settings are optional. None of them is a credential that belongs in a repository.

| Variable | Default | Purpose |
|---|---|---|
| `SERVER_PORT` | `8080` | HTTP port |
| `E2E_SEED_FILE` | `build/e2e/seed.json` (relative to `backend/`) | Where the seed JSON is written |
| `E2E_SEED_EMAIL` | `e2e-seed-<random>@example.test` | The seeded teacher's email |
| `E2E_SEED_PASSWORD` | random per run (24 characters) | The seeded teacher's password. It is never logged. |
| `E2E_AI_PROVIDER` | `stub` | Set it empty (`E2E_AI_PROVIDER=`) to start with the assistant disabled (`features.ai: false`) for the "AI unavailable" scenario |
| `E2E_AI_RATE_LIMIT_PER_MINUTE` | `120` | Per-user message limit. Lower it to exercise `429 RATE_LIMITED`. |
| `E2E_REGISTER_PER_HOUR_PER_IP` | `1000` | Registrations per client IP per hour (production default 50); every worker registers from `127.0.0.1` |
| `E2E_ASSET_UPLOADS_PER_HOUR` | `600` | Uploads per user per hour (production default 60) |

Other limits are raised so that parallel workers sharing one backend do not trip them: 1000 conversations per hour and 8 concurrent streams. Assets go to `${java.io.tmpdir}/chalkandtalk-e2e-assets` on the filesystem, and the session cookie is not `Secure`, because this runs on plain-HTTP localhost.

## The seed file

```json
{
  "baseUrl": "http://localhost:8080",
  "email": "e2e-seed-1a2b3c4d@example.test",
  "password": "<random>",
  "boardId": "…", "pageId": "…",
  "textElementId": "…", "shapeElementId": "…",
  "courseId": "…", "unitId": "…", "lessonId": "…",
  "aiEnabled": true
}
```

The seeder runs once the server is ready and goes through the public HTTP API, as a browser would (CSRF cookie and header, session cookie). The seed therefore passes the same validation and authorisation as real data. If any step fails, startup fails.

It creates:

- the teacher;
- the board "E2E seeded board", whose first page holds a text element ("3/4 + 1/8 = ?") and a labelled rectangle;
- the course "E2E course: Fractions", its unit "Adding fractions", and the lesson "Common denominators" linked to the board.

Specs that change data should create their own boards, or register their own users with `POST /api/v1/auth/register`, rather than edit the shared seed.

## The stub assistant

Every reply starts with `**[E2E stub reply]**`, so a stub reply can never pass for a real assistant. If the request offers the proposal tool (API AI contract §7.3), the reply also calls it with a valid layout for that intent:

- `WORKED_EXAMPLE`: a heading and three steps, the last one highlighted;
- `PRACTICE_QUESTIONS`: a heading and two questions;
- `WORKSHEET`: sections and questions;
- `MIND_MAP`: a centre and three branches;
- `TABLE`: two columns and two rows.

The server lays each one out and validates it, then sends an `event: proposal`. `GENERAL` proposes only when the message contains `[e2e:proposal]`. `EXPLAIN` and the other text-only intents never propose.

Markers in the message text select failure modes:

| Marker | Effect |
|---|---|
| `[e2e:proposal]` | `GENERAL` also proposes |
| `[e2e:no-proposal]` | Text only. For an intent that needs a proposal, `done.proposalsRejected` is 1. |
| `[e2e:invalid-proposal]` | The tool call is invalid. The server discards it: no `proposal` event, and `done.proposalsRejected: 1`. |
| `[e2e:unavailable]` | `event: error` with `AI_PROVIDER_UNAVAILABLE` (after the server's one retry) |
| `[e2e:blocked]` | `event: error` with `AI_CONTENT_BLOCKED` |
| `[e2e:slow]` | 800 ms before each part, for streaming and loading states |
| `[e2e:hang]` | After the text, the provider waits until the stream is cancelled or times out, for the Stop button and timeout states |

## Tests

`E2eProfileTest` (`./gradlew test --tests 'com.chalkandtalk.e2e.*'`) starts this profile on a random port and checks the following:

- the seed file;
- logging in with the seeded credentials;
- the board, its two elements and the linked lesson;
- `features.ai`;
- labelled replies with a valid proposal for every proposal intent;
- no proposal for `EXPLAIN`;
- the invalid-proposal and unavailable markers.
