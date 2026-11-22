# Phase 1 completion report: Agent 3 (backend)

Branch `agent-3/backend`, rebased onto `main` `c139a48`. Not pushed. Not merged.
Every result below is **agent-reported**: run by Agent 3 on 2026-11-23, not yet verified by the Architect.

## Commits (`main..agent-3/backend`)

| Hash | Subject |
|---|---|
| `6dbf63e` | feat(backend): A3-T1 backend scaffold |
| `6085b66` | feat(backend): A3-T2 identity and session authentication |
| `778106d` | feat(backend): A3-T3 boards and canvas documents |
| `89a1591` | fix(backend): CR-A3-1 CSRF_INVALID code and CR-A3-2 explicit problem slugs |
| `2ec5ab1` | feat(backend): A3-T3 BoardDocumentQuery in board.api |
| `1067223` | chore(backend): drop branch copy of change-requests.md |
| `fef8798` | chore(backend): regenerate openapi.json for A3-T2 and A3-T3 |

The final commit is followed by this report's commit.

## Change requests applied

- **CR-A3-1:** a `CsrfException` returns `403` with `code: CSRF_INVALID` and type `https://chalkandtalk.app/problems/csrf-invalid`. Any other `AccessDeniedException` stays a `403` with no code; none can occur today, because ownership failures return `404`. Tests: `SecurityBaselineTest` (missing token and mismatched token).
- **CR-A3-2:** every `ErrorCode` has an explicit slug. `ErrorCodeTest` pins the full mapping:

  | Code | Slug |
  |---|---|
  | `VALIDATION_FAILED` | `validation` |
  | `UNAUTHENTICATED` | `unauthenticated` |
  | `CSRF_INVALID` | `csrf-invalid` |
  | `NOT_FOUND` | `not-found` |
  | `CONFLICT` | `conflict` |
  | `REVISION_MISMATCH` | `revision-mismatch` |
  | `PAYLOAD_TOO_LARGE` | `payload-too-large` |
  | `UNSUPPORTED_MEDIA_TYPE` | `unsupported-media-type` |
  | `RATE_LIMITED` | `rate-limited` |
  | `FEATURE_DISABLED` | `feature-disabled` |
  | `INTERNAL_ERROR` | `internal` |

  The API §1 slug table is the Architect's to add.
- **CR-A3-5:** a new board's first page is `{"color":"#FFFFFF","pattern":"none"}`. This was already in A3-T3 and is asserted in `BoardControllerTest`.
- **CR-A3-7:** migrations are V001 `app_user`, V002 Spring Session and V003 `board`/`board_document`, numbered in merge order (A3-T3 before A3-T4).
- **AI contract Q3:** `board.api.BoardDocumentQuery.findCurrent(boardId, ownerId)` returns `Optional<CurrentDocument(JsonNode, revision)>` (Jackson 3). An integration test covers the owner, another owner, an unknown board and a deleted board.

## Checks (agent-reported)

All checks ran in a fresh `git clone` of the branch at `1067223`. `fef8798` changes only the generated `openapi.json`. The fresh clone was needed because the IDE's Java language server writes into `backend/build` in the worktree, and that breaks `gradlew clean` there.

Environment: OpenJDK 21.0.12.1, Gradle 9.9.2, Docker 29.6.2.

### `./gradlew clean test`

```
BUILD SUCCESSFUL in 52s
6 actionable tasks: 6 executed
```

JUnit XML totals: **14 suites, 130 tests, 0 failures, 0 errors, 0 skipped**. The suites include `ModularityTest` (Spring Modulith `verify()`), `ErrorCodeTest` and `BoardDocumentQueryTest`.

### `./gradlew spotlessCheck exportOpenApi`

```
BUILD SUCCESSFUL in 29s
```

`contracts/openapi/openapi.json` was regenerated: +518 lines (auth, boards, document). It was committed in `fef8798`.

### Compose plus `bootRun` smoke

`docker compose -f infrastructure/docker-compose.yml up -d`: postgres and object-storage both reported `healthy`.

`./gradlew bootRun` log:

```
Successfully validated 3 migrations
Current version of schema "public": 003
Schema "public" is up to date. No migration necessary.
Started ChalkAndTalkApplication in 10.638 seconds
```

The local database already held V001 to V003 from earlier runs, and the checksums validated.

| Request | Result |
|---|---|
| `GET /actuator/health` | `200 {"status":"UP"}` |
| `GET /api/v1/system/capabilities` | `200 {"canvasSchemaVersion":1,"features":{"ai":false,"curriculum":false,"pdfImport":false,"revisions":false},"limits":{...}}` |
| `GET /api/v1/boards` (anonymous) | `401` |
| `POST /api/v1/auth/login` without CSRF | `403`, `"code":"CSRF_INVALID"` |

### Secret scan

gitleaks and trufflehog are not installed. I ran a pattern scan instead:
- **Scope:** the added lines of `git diff main..HEAD`, and `git grep` at `HEAD` over `backend/`, `infrastructure/` and `contracts/`.
- **Patterns:** AWS keys, PEM private keys, GitHub, Slack, OpenAI, Anthropic and Google keys, and password/secret/token assignments.
- **Result:** 0 real secrets. The only matches were test helpers that generate random passwords and the `.env.example` placeholders `change-me` and `change-me-too`.
- **Tracked env files:** only `infrastructure/.env.example`. No `.env`, `.pem`, `.key`, `.p12` or credentials files are in the branch commits.

## Files outside owned paths

Nothing outside the owned paths changed, apart from this report under `docs/modules/backend/`. `git diff main..HEAD` touches only `backend/**`, `infrastructure/**`, `contracts/openapi/openapi.json` (generated) and this report. `docs/agent-tasks/change-requests.md` was reset to `main`'s version.

## Known gaps and items for the Architect

1. **Capabilities contract mismatch:** API §2 on `main` lists `features.sharing`, but the response has no `sharing` key. `features.sharing` is scoped to A3-T9 (Phase 2), so I did not add it. Decide whether `"sharing": false` should be added now.
2. **Database design §4 table** still lists `V003__asset_create_asset` and `V004__board_create_tables`. Per CR-A3-7, the board tables are V003 and asset becomes V004. The table is Architect-owned, so I did not edit it.
3. **API §1** needs the slug table and `CSRF_INVALID` in the stable code list (CR-A3-1, CR-A3-2). The code already matches.
4. **CR-A3-3** (codes for `405`, `422`, `428`) is still open. Those responses currently carry `VALIDATION_FAILED` or no code, as built in A3-T1.
5. **Full JSON Schema validation** of documents waits on `contracts/canvas/canvas-document.schema.json` (AR-T2). The envelope, the limits and invariants 1 to 3 are enforced today.
6. **Login rate limit** is in memory: it is per instance and resets on restart.
7. **Secret scan** was pattern-based, not gitleaks.
8. **Local housekeeping:** a stale `.git/worktrees/wt-t2` folder in the main checkout came from Agent 3's temporary build-check worktree. Git could not delete it ("Permission denied") and prints that error on every git command. It is harmless; delete it manually.
