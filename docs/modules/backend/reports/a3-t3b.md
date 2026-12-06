# A3-T3b report: full JSON Schema validation of canvas documents

Branch `agent-3/a3-t3b`, created from `origin/main` `073a8a7` (AR-T2 merged). Pushed. Not merged.
Every result below is **agent-reported**: run by Agent 3 on 2026-12-06 and not yet verified by the Architect.

## Commits (`origin/main..agent-3/a3-t3b`)

| Hash | Subject |
|---|---|
| `939e6a8` | feat(backend): A3-T3b full JSON Schema validation of canvas documents |
| `e09d2b3` | chore(backend): regenerate openapi.json for A3-T3b |

This report's commit follows them.

## What changed

- **Validator:** `com.networknt:json-schema-validator` **3.0.9**, pinned exactly in `backend/build.gradle.kts`. It is licensed Apache-2.0 and actively maintained. The 3.x line is built on Jackson 3 (`tools.jackson`), the same Jackson as Spring Boot 4.2, so no Jackson 2 is added. Its runtime dependencies are `com.ethlo.time:itu` 1.17.0 (Apache-2.0), `jackson-dataformat-yaml` (Jackson 3.2.3 from the Boot BOM) and `snakeyaml-engine` 3.0.1 (Apache-2.0). Dialect: draft 2020-12.
- **Schema on the classpath, not forked:** `processResources` copies `../contracts/canvas/canvas-document.schema.json` to `contracts/canvas/` on the classpath. `CanvasSchemaCopyTest` compares the classpath copy with the contract file byte for byte. I checked that it fails: appending one byte to the build copy and running with `-x processResources` failed the test.
- **Order of checks** (`CanvasDocumentValidator`):
  1. `413 PAYLOAD_TOO_LARGE` above 5 MiB. This is unchanged and runs in the controller before buffering.
  2. Strict parsing: duplicate keys and trailing content return `400`.
  3. A whole-number `schemaVersion` other than 1 returns **`422 VALIDATION_FAILED`** with `supportedSchemaVersion: 1` and `errors: [{field: "/schemaVersion"}]`. A missing, string or fractional `schemaVersion` returns `400`. `1.0` is accepted as 1, as in JavaScript.
  4. The JSON Schema returns **`400 VALIDATION_FAILED`**.
  5. The invariants the schema cannot express, which also return `400`. They run once the structure is valid, as `parseCanvasDocument()` does.
- **Invariants enforced in code:** `boardId` equals the board being saved. Invariant 1: `pageOrder` has no duplicates and lists exactly the keys of `pages`, and each page key equals its `id`. Invariant 2: every element's `pageId` exists, and a `groupId` references a `group` element on the same page; groups do not nest. Invariant 3: every element key equals its `id`. Invariant 4: `index` is unique within a page. Also enforced: at most 10,000 elements per page; stroke `[x, y, pressure]` triples with pressure 0..1; line `[x, y]` pairs; and the shape-parameter rules (a polygon needs `sides`; `sides` applies only to `polygon`, `sweep` only to `sector`, `innerRatio` only to `ring`, and `cornerRadius` only to `rounded-rectangle` and `sticky-note`). The page limit of 100 is in the schema (`maxProperties`/`maxItems`). These rules mirror `canvasInvariantIssues()` and the `.check()` rules in `@cat/contracts`.
- **Error format:** `application/problem+json` with `code`, `type .../problems/validation`, `requestId` and `errors[]`. `errors[]` holds at most **20** entries. Each `field` is an RFC 6901 JSON Pointer such as `/elements/<id>/fill/color`, with `~0`/`~1` escaping; `""` is the whole document. Readable mapping:
  - An element `oneOf` failure is reported against the branch whose `type` constant matches the element, not against all seven branches.
  - An unknown or missing `type` gives `/elements/<id>/type: must be one of: stroke, shape, line, text, image, group, custom`.
  - A nullable `anyOf` gives the non-null branch's errors, or `must be of type object or null`.
  - `required` and `additionalProperties` errors point at the member.
  - UUID and date-time patterns say `must be a UUID` and `must be an RFC 3339 date-time with a time zone`.
  - `1e400` gives `must be a finite number`.
- **Bounded on hostile input:** every nested error list keeps at most 20 errors, and evaluation stops once the root list holds 2,000. This is safe because this schema's `anyOf`/`oneOf` only test whether a branch has any error.
- `412` and `428` behaviour is unchanged, and so is the check order: validation still runs before the compare-and-swap. `BoardDocumentTest` and `BoardDocumentValidationTest.preconditionsAreUnchanged` cover both.
- `custom.data` stays opaque, as the contract requires.

## Tests

- `CanvasDocumentValidatorTest`: 85 unit tests.
  - **Valid documents:** the canonical example from `canvas-document-schema.md` §7, read from the doc at test time; a fixture with every element type and every shape parameter (`src/test/resources/canvas/every-element-type.json`, labelled test data); the backend's initial-document shape; opaque `custom.data`; and `schemaVersion: 1.0`.
  - **Fixture coverage:** a test checks that the fixture covers every element type that the schema's `$defs/Element` lists.
  - **Invalid elements:** 50 parameterised cases across all 7 types and the shared base. They cover stroke, shape (all parameter rules), line (including `measure`), text, image, group and custom.
  - **Invalid envelopes:** 13 cases.
  - **Invariants and limits:** each invariant, the 100-page and 10,000-per-page limits, and the 422 cases.
  - **Reporting:** the 20-error cap, JSON Pointer escaping, and a 4.9 MB hostile document (380,000 invalid keys) rejected in 0.34 s.
- `CanvasSchemaCopyTest`: 1 test.
- `BoardDocumentValidationTest`: 10 Testcontainers (PostgreSQL 17) tests through the real endpoint and security chain.
  - Saves and round-trips the schema-doc example and the every-type fixture.
  - Saves a new board's initial document back unchanged.
  - Schema errors give a `400` problem with JSON Pointer fields and nothing is saved.
  - An unknown element type, invariant errors and the 20-error cap.
  - `422` with `supportedSchemaVersion`, a string `schemaVersion` giving `400`, and unchanged `428`/`412`.
- `BoardDocumentTest`: field expectations updated from the A3-T3 dotted form (`elements.<id>.pageId`) to JSON Pointers.

## Checks (agent-reported)

Environment: Windows 11, OpenJDK 21.0.12.1 (Temurin), Gradle 9.9.2 (wrapper), Docker 29.6.2. All runs used the worktree on the committed tree.

### `./gradlew clean build` (Spotless check, compile with `-Werror`, tests, Modulith `verify()`)

```
> Task :clean
> Task :compileJava FROM-CACHE
> Task :bootBuildInfo
> Task :processResources
> Task :classes
> Task :resolveMainClassName
> Task :bootJar
> Task :jar
> Task :assemble
> Task :spotlessJava FROM-CACHE
> Task :spotlessJavaCheck UP-TO-DATE
> Task :spotlessKotlinGradle FROM-CACHE
> Task :spotlessKotlinGradleCheck UP-TO-DATE
> Task :spotlessCheck UP-TO-DATE
> Task :compileTestJava FROM-CACHE
> Task :processTestResources
> Task :testClasses
> Task :test
> Task :check
> Task :build
BUILD SUCCESSFUL in 45s
14 actionable tasks: 8 executed, 4 from cache, 2 up-to-date
```

`compileJava` came from the local build cache of an earlier `-Werror` compile of the same sources. Before the commit, a non-cached `./gradlew build` of the same sources also passed: `BUILD SUCCESSFUL in 1m 21s`.

JUnit XML totals: **16 suites, 219 tests, 0 failures, 0 errors, 0 skipped.**

| Suite | Tests |
|---|---|
| ApplicationContextTest | 3 |
| ModularityTest (Spring Modulith `verify()`) | 2 |
| CanvasDocumentValidatorTest | 85 |
| CanvasSchemaCopyTest | 1 |
| BoardControllerTest | 16 |
| BoardDocumentQueryTest | 2 |
| BoardDocumentTest | 13 |
| BoardDocumentValidationTest | 10 |
| IfMatchParsingTest | 9 |
| LoginRateLimiterTest | 4 |
| SecurityBaselineTest | 21 |
| AuthControllerTest | 16 |
| ErrorCodeTest | 3 |
| IdsTest | 4 |
| ProblemDetailsAdviceTest | 29 |
| CapabilitiesControllerTest | 1 |

### `./gradlew exportOpenApi`

```
> Task :exportOpenApi

BUILD SUCCESSFUL in 30s
6 actionable tasks: 3 executed, 3 up-to-date
```

The only change to `contracts/openapi/openapi.json` is the `PUT /boards/{id}/document` description, committed in `e09d2b3`. A second export after the commit left `git diff --exit-code -- contracts/openapi/openapi.json` clean (exit 0).

### Performance (agent-reported, same machine, one-off measurements)

- A valid 5.0 MB document (603 strokes with 1,500 numbers each) validates in 250–540 ms with the full schema.
- 10,001 group elements on one page are rejected by the per-page limit in 0.63 s.
- The 380,000-key hostile document is rejected in 0.34 s.

## Known gaps

- `image.assetId` and asset IDs inside `custom.data` are not checked against the asset table, which arrives in A3-T4. Data schemas for registered `customType`s are not validated, because `custom.data` is opaque by contract.
- Messages for structural errors come from networknt's English message bundle; for example, enum values are listed quoted. The message text is not a contract. Clients should rely on `field`.
- `errors[].field` for documents is now a JSON Pointer; A3-T3 used dotted paths. API §1 shows the plain form `"field": "title"`, which is still used for request DTOs. **Requests to the Lead Architect:**
  - Record in API §4 that document errors use JSON Pointers and are capped at 20.
  - Update canvas schema §5 ("the backend enforces … invariants 1–3"): the backend now also enforces invariant 4, the per-page limit, point tuples and shape parameters.
- A save that is both stale and invalid returns `400`, not `412`, because validation runs before the compare-and-swap. This order is unchanged from A3-T3.
- The JSON Schema's `format` keywords are annotations in draft 2020-12. UUIDs and date-times are enforced by the schema's `pattern`s, which the generator emits next to them.
