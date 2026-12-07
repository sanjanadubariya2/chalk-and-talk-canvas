# Change Requests

Cross-boundary and contract change requests. Owner: Lead Architect.

Each entry records the requesting agent, the affected contract, the reason, the compatibility impact, the decision (**Approved**, **Approved with amendments**, **Rejected**, **Deferred**, or **Open**) and the owner who implements it.

An approved entry is not in effect until the contract document is updated through a `contract-change` PR. Implementation follows that PR, not this log.

**Numbering (from 2026-11-22):** `CR-A<agent>-<n>` for agent requests, `CC-<n>` for AI contract changes, and `CR-AR-<n>` for Architect items. Agents had each started their own `CR-001…` sequences in their worktree copies of this file. Those entries are re-numbered below, and **the worktree copies must be dropped on rebase.** Agents add new requests in their PR description or in `docs/modules/<area>/change-requests.md`, and the Architect copies them here.

## Consolidated register (2026-11-22)

Decisions follow the product owner's approval of the consolidated plan on 2026-11-22. "Old ID" is the number used in the agent's worktree.

### Agent 1 (shell and design system)

| ID | Old ID | Subject | Contract or file | Decision | Implementation owner |
|---|---|---|---|---|---|
| CR-A1-1 | A1 CR-001 | Two app themes (light, dark) plus three canvas surfaces, instead of a chalkboard app theme | A1-T2 scope | **Approved**: A1-T2 updated | Agent 1 |
| CR-A1-2 | A1 CR-002 | Product name and Inter / Plus Jakarta Sans | Backlog open decisions | **Closed.** The name "Chalk-and-Talk Canvas" is confirmed. The fonts are **superseded by ADR-015** (Atkinson Hyperlegible Next, Bricolage Grotesque). | Agent 1 (switch fonts in A1-T2) |
| CR-A1-3 | A1 CR-003 | Tailwind `@source` fix | Information | **Closed** (noted: restyle-check packages that were styled before the fix) | — |
| CR-A1-4 | A1 CR-004 | `cursive` value for `TextElement.fontFamily` | Canvas schema §4.4 | **Approved with amendment (ADR-016):** add `'cursive'` and an optional `handwritingStyle?: string` (registry id). Unknown values fall back to `'handwriting'` or the default style. No migration. | Architect (AR-T2), Agent 1 (registry), Agent 2 (rendering, A2-T6) |
| CR-A1-5 | A1 CR-005 | Extra 2D shapes, 3D solids, sticky notes, measured lines | Canvas schema §4.2, §4.3, §4.7 | **Approved, split:** (a) extend the `shape` enum (unknown values render as `rectangle`); (b) 3D solids = `teaching-tools/solid`, Type 1, Agent 4 (ADR-022); (c) sticky notes: **Decided in AR-T2:** labelled shape `shape: 'sticky-note'`; (d) measured line: **Decided in AR-T2:** optional `LineElement.measure: { unit: 'cm' \| 'mm' \| 'in', decimals? }`, label derived from geometry. (a), (c) and (d) are in the contract (canvas schema §4.2, §4.3, §8) | Architect (AR-T2), Agent 2 (rendering of core shapes), Agent 4 (solid element) |
| CR-A1-6 | A1 CR-006 | Media tools ownership | Module boundaries | **Approved:** recording and document camera → Agent 4; link-outs → Agent 1 (module-boundaries §1.1) | Agents 1 and 4 |
| CR-A1-7 | A1 CR-007 | Speech privacy, command registry, Insert builders | ADR, module boundaries | (a) **Flag-gated (ADR-024)** until the AR-T11 assessment is approved; (b) **Approved:** the shell owns the command registry, and Agent 6 only invokes registered intents; (c) **Approved:** Insert-format builders → Agent 4 | Agent 1, Agent 4, Architect (AR-T11) |

### Agent 2 (canvas engine)

| ID | Subject | Decision | Implementation owner |
|---|---|---|---|
| CR-A2-1 | The renderer-independent core may merge before ADR-004 | **Approved** as a scoped exception, recorded in ADR-004. Excludes the renderer, the React binding and the plugin `RenderContext`. | Agent 2 |
| CR-A2-2 | Canonical canvas types in `@cat/contracts`; rotation stored at full precision | **Approved** (a) in AR-T2; (b) rotation is exempt from 2 dp rounding; the schema §2 text is updated in AR-T2 | Architect + Agent 2 |
| CR-A2-3 | Lint ignores `packages/*/spike/**`; skeleton overlap handling; tsconfig `lib` override | **Approved.** Agent 1 applies the lint change; Agent 2 starts from Agent 1's skeleton on rebase. | Agents 1 and 2 |

### Agent 3 (backend)

| ID | Subject | Decision |
|---|---|---|
| CR-A3-1 | `CSRF_INVALID` code | **Approved, implemented, merged** (2026-11-23) |
| CR-A3-2 | Explicit problem `type` slug per code | **Approved** |
| CR-A3-3 | Codes for `405`, `422`, `428` | **Decided (Architect, 2026-11-23):** `405 METHOD_NOT_ALLOWED`, `428 PRECONDITION_REQUIRED`; `422` is used only as already approved in API §4 (unsupported `schemaVersion`, code `VALIDATION_FAILED`). The first wording, "422 not used", contradicted §4 and was corrected after Agent 3 flagged it. Implemented in `2ef774e`, merged 2026-11-23. |
| CR-A3-4 | "Workspace" domain model | **Rejected for v1.** Boards belong to `app_user`. Sharing is per board (ADR-019). |
| CR-A3-5 | Default first page of a new board | **Approved:** Paper, `{ "color": "#FFFFFF", "pattern": "none" }`. Recorded in the canvas schema in AR-T2. |
| CR-A3-6 | Local S3-compatible storage is PGSTY Silo (AGPL-3.0 MinIO fork) | **Approved by the product owner.** Recorded in ADR-007, local development only. |
| CR-A3-7 | Migration numbers follow merge order | **Approved by the product owner.** Recorded in database-design §4. |

### Agent 4 (teaching tools)

| ID | Old ID | Subject | Decision |
|---|---|---|---|
| CR-A4-1 | A4 CR-001 | Package-local toolchain versions (Vitest 5.1.1, Vite 7.3.8, TypeScript 7.0.2) | **Rejected as declared.** Align to the canonical workspace pins (TypeScript 6.0.3, Vitest 4.1.12). Drop the package-local `vitest.config.ts`. Agent 1 chooses one axe helper for the workspace (A1-T2). |
| CR-A4-2 | A4 CR-002 | `Vec2` location | **Approved:** the `Vec2` type goes in `@cat/contracts` (AR-T2); the vector helpers are exported by `@cat/canvas-engine`. Agent 4's private copy stays private and is deleted on adoption. |
| CR-A4-3 | A4 CR-003 | Divider, number line and geometry utilities ownership | **Approved via ADR-012 (product owner, 2026-11-22):** (a) divider → Agent 4; (b) number line → Agent 4; (c) generic primitives → engine (Agent 2), teaching constructions → Agent 4. Backlog tasks for the divider and number-line UI are added in phase 3. |
| CR-A4-4 | A4 CR-004 | `teaching-tools/number-line` customType | **Deferred** until the A2-T3 plugin API exists |
| CR-AR-1 | — | Agent 4 edited Architect-owned files (`system-architecture.md`, `module-boundaries.md`, `agent-2-canvas-engine.md`) | **Revert on the branch.** ADR-012 to ADR-014 are now recorded on `main` as Accepted (product owner, 2026-11-22), in the Architect's wording. |

### Agent 5 (curriculum)

| ID | Old ID | Subject | Decision |
|---|---|---|---|
| CR-A5-1 | A5 CR-001 | Textbook metadata source | **Decided (product owner):** v1 uses teacher-uploaded and institution-provided documents with confirmed rights. No third-party textbooks without licensing approval. No external catalogue in v1. |
| CR-A5-2 | A5 CR-002 | Annotations persistence API | **Deferred** until after phase 2. Annotations stay session-only and labelled as such. The proposal is kept for review. |
| CR-A5-3 | A5 CR-003 | Widened A5-T0 scope and pre-A1-T1 start | **Recorded:** the scope is accepted as logic-only groundwork. The catalogue UI is not exposed in v1. |

### Agent 6 (AI), from the revision 3 self-review

| ID | Finding | Decision |
|---|---|---|
| CR-A6-6 | F1: `GET /ai/conversations` (summaries only) is also exempt from the feature gate, so teachers can find and delete conversations while AI is off | **Approved**: revision 4 text, small |
| CR-A6-7 | F2: deleting a conversation keeps its `ai_usage_daily` rows | **Approved** |
| CR-A6-8 | F6: a backend test asserts `ownerId` and `requestId` on stream-thread logs and persistence | **Approved**, A3-T7 |
| — | F3: API §1 and DB §3.5 follow-up | Architect `contract-change` PR when the AI contract is approved |
| — | F4, F5 | Covered by CR-A3-1 and CR-A3-3 |

### Product-owner amendments of 2026-11-22 (recorded here for traceability)

| ID | Decision | Where recorded |
|---|---|---|
| CR-AR-2 | v1 sharing = Owner + View link; Copy board is an action; named viewers and editors deferred | ADR-019, `sharing.md` |
| CR-AR-3 | Speech features stay behind a flag until the audio, retention and privacy assessment is approved | ADR-024, AR-T11 |
| CR-AR-4 | AI stays provider-independent; provider comparison (A6-T5) before any recommendation. **Supersedes** the provider recommendation in `provider-recommendation.md` §8, which becomes one input to A6-T5. | ADR-009 |
| CR-AR-5 | Development continues without IFP hardware; real IFP validation is outstanding; no production-readiness claim until it passes | master-product-definition §7, A1-T9 |
| CR-AR-6 | Repository visibility: **private during development** (product owner, 2026-11-22). It must not be made public, or pushed to any public repository, without the product owner's explicit approval. The repository was found PUBLIC with all branches pushed at 06:04Z; the Architect set it to private on 2026-11-22. A pattern secret scan of all pushed branches found nothing. | Backlog coordination protocol |
| CR-AR-7 | The prototype is a design reference only; production uses the real engine, APIs, persistence and AI | module-boundaries §1.2, A1-T12 |

---

## 2026-11-22 · AI integration review (A6-T1 revisions 1 and 2, A6-T0)

Source: `docs/api-contracts/ai/ai-contract-proposal.md` revision 2, §14, and `docs/modules/ai-assistant/reports/A6-T0.md`, on branch `agent-6/ai-copilot`.

**Overall status of the AI contract: changes requested.** It is not approved. Approval requires:
1. amendments R1 to R8 below in a revision 3;
2. Agent 3's answers to §15 Q1 to Q14 with no blockers;
3. the ADR-009 provider decision.

A3-T7 (AI backend) must not start until the contract is approved.

### Contract changes proposed by the AI contract (CC-1 to CC-10)

| ID | Requester | Affected contract | Reason | Compatibility impact | Decision | Implementation owner |
|---|---|---|---|---|---|---|
| CC-1 | Agent 6 | API §1 stable `code` list | Provider failures need distinct, actionable codes; otherwise every failure is `INTERNAL_ERROR`. Adds `AI_PROVIDER_UNAVAILABLE`, `AI_TIMEOUT`, `AI_CONTENT_BLOCKED`, `AI_OUTPUT_INVALID`. | Additive. They are used only in SSE `error` events, never as HTTP problem codes, so existing endpoints are unaffected. Clients must already treat unknown codes generically. | **Approved** | Architect (API §1), Agent 3 (emit), Agent 6 (map) |
| CC-2 | Agent 6 | API §1 problem details | The client needs machine-readable rate-limit and conflict details. Adds extension members `limit`, `retryAfterSeconds`, `resetsAt` (on `429`) and `reason` (on `409`), plus a `Retry-After` header on every `429`. | Additive. RFC 9457 permits extension members, and `412 currentRevision` is already a precedent. Applies globally, so the A3-T2 login `429` must also send them. | **Approved with amendments**: define the members once in API §1 for all endpoints, not only AI. `ApiError` in `@cat/api-client` must expose them (A1-T5). | Architect (API §1), Agent 3, Agent 1 |
| CC-3 | Agent 6 | API §8 `CanvasProposal` | `boardId`, `pageId` and `baseRevision` let the client reject a proposal for the wrong board or page and warn when the board has changed. | Compatible. §8 is an unapproved placeholder, so nothing is broken. `baseRevision` is the same integer revision as the API §4 `ETag`. One proposal targets one page. | **Approved** | Architect (§8 and later `@cat/contracts`), Agent 3, Agent 6 |
| CC-4 | Agent 6 | API §8 endpoint set, Database §3.5 | Teachers must be able to remove what they sent to an AI provider. Adds `DELETE /ai/conversations/{id}` → `204` (hard delete), and an optional retention purge (`AI_CONVERSATION_RETENTION_DAYS`). | Adds a fifth endpoint beyond the §8 shape, so the §8 constraint list is amended. It requires CSRF and owner-only `404` like every other endpoint. | **Approved with amendments**: (a) `DELETE` is exempt from the §2.2 feature gate, so data can be deleted while AI is disabled; (b) deleting a conversation that is currently streaming returns `409 reason: STREAM_IN_PROGRESS`; (c) required before `features.ai` is `true` in any shared environment. Retention stays optional, default unset. | Agent 3 (backend), Agent 6 (UI), Architect (docs) |
| CC-5 | Agent 6 | API §2 `capabilities.limits` | Lets the composer validate length and selection before sending. | Additive. | **Deferred**: the values are fixed contract constants in v1, and the client already mirrors them. Revisit if they become configurable. | — |
| CC-6 | Agent 6 | Database §3.5 | Columns needed to persist the DTOs: `intent`, `context`, `error_code`, `finish_reason`, `context_revision`, the `lesson_id` FK and three indexes. | Additive to an unbuilt module (V007, A3-T7). The cross-module FKs to `app_user` and `lesson` are allowed for integrity only (module-boundaries §4). | **Approved with amendments**: (a) the migration stays at the V007 slot, after curriculum (A3-T5), because of the `lesson` FK; (b) courses are soft-deleted, so the `lesson_id ON DELETE SET NULL` FK does not fire for them, and lesson context lookup must treat lessons of a soft-deleted course as not found (contract §12.3); (c) the `intent` CHECK lists the nine revision 2 values. | Architect (DB doc), Agent 3 |
| CC-7 | Agent 6 | Canvas schema §4.6, §4.7 | Define a group's `x`/`y` before AI may emit groups; decide whether `teaching-tools/math` joins the AI allow-list. | None for v1: groups and custom types are excluded from AI output. | **Deferred** to the first intent that needs groups, or to approval of `teaching-tools/math` | Architect, Agent 2, Agent 4 |
| CC-8 | Agent 6 | API §8 endpoint set | Explicit cancel endpoint, only if disconnect detection is unreliable behind the proxy. | Additive. | **Deferred**: decided by Agent 3's answer to Q1 | Agent 3 |
| CC-9 | Agent 6 | API §8 | Record proposal outcomes; model-based summarisation of long history. | Additive. Model summarisation changes cost (a second model call). | **Deferred** to A6-T3 or later | Agent 6, Agent 3 |
| CC-10 | Agent 6 | API §8.6, `asset` module | Summarise imported documents (PDF text). | Changes the §8.6 privacy rule, which today excludes PDF text from prompts. Needs PDF text extraction (after A5-T3). | **Deferred**: needs a privacy review and an amendment to §8.6 and the provider recommendation §5. Until then `SUMMARIZE` covers board text and pasted text only. | Architect, Agent 3, Agent 5, Agent 6 |

### Change requests from the A6-T0 report (CR-A6-1 to CR-A6-5)

| ID | Requester | Affected owner and contract | Reason | Compatibility impact | Decision | Implementation owner |
|---|---|---|---|---|---|---|
| CR-A6-1 | Agent 6 | Agent 1, `@cat/api-client` | The SSE client needs a transport that applies the `/api/v1` prefix, cookie, CSRF and `Accept` headers and `AbortSignal`, and returns the raw `Response` unread so the body can stream. | Additive to `@cat/api-client`. Keeps the rule that only `api-client` calls `fetch` against `/api`. | **Approved with amendments**: implement it as a generic raw or streaming request helper in A1-T5 with no AI concepts. Agent 6 adapts it to `AiHttpTransport` inside its own package. | Agent 1 (A1-T5) |
| CR-A6-2 | Agent 6 | Agent 1, shell slots and feature flags | (a) Mount `AssistantPanel` in `board.sidebar.right` with `capabilities.features.ai`, an `AssistantContext`, `flushPendingSave` and `getPlacement`. (b) A developer-only flag that enables demo mode. | (a) Uses the planned slot API (module-boundaries §3.2). (b) A replayed-fixture mode inside the product. | **(a) Approved**, scheduled for A1-T4 (needs A1-T5 slots and A2-T4 persistence). **(b) Rejected** for application builds: CLAUDE.md §4 allows mock data only in tests and clearly labelled fixtures. The demo client may be used in tests and on a dev-only gallery route that is excluded from production bundles. It must leave the package's main `index.ts`, and it must not enable the panel when `features.ai` is `false`. | Agent 1 (a); Agent 6 (remove the demo from the public entry) |
| CR-A6-3 | Agent 6 | Agent 2, plugin API (A2-T3) | `ProposalCanvasPort` needs a world-space ghost overlay, apply as one transaction with insert indexes re-keyed above the page's top element, and selection of the inserted elements. | Input to an unpublished contract. | **Approved as requirements** for the A2-T3 plugin API specification. This does not approve an API design. The engine transaction must also enforce canvas invariant 2 (`groupId` references and deleting group members). | Agent 2 |
| CR-A6-4 | Agent 6 | Architect, `@cat/contracts` and the JSON Schema (AR-T2) | Export element-level Zod schemas and `$defs/Element`, so `canvas-draft.ts` can be deleted and the backend can validate single elements (Q5). | Additive to AR-T2 outputs. | **Approved**, in AR-T2 scope. When it lands, Agent 6 deletes `protocol/canvas-draft.ts` and stops exporting canvas element types. | Architect + Agent 2 |
| CR-A6-5 | Agent 6 | Architect, AI contract | Review revision 2 (the `SUMMARIZE`, `WORKSHEET`, `MIND_MAP` and `TABLE` intents) together with revision 1. | The new intents use only the existing allow-list (`text`, `shape`, `line`). No canvas schema change, no new endpoints or DTO fields. | **Approved with amendments**: the intents and per-intent caps are accepted, subject to R1 to R8 below | Agent 6 (revision 3), Agent 3 (A3-T7) |

### Required amendments for contract revision 3 (Agent 6)

| ID | Section | Amendment |
|---|---|---|
| R1 | §7.1 | "A message has at most 3 proposal blocks" contradicts §9.10, where every intent allows at most 1. Set it to 1 in v1. |
| R2 | §2.2 | Exempt `DELETE /ai/conversations/{id}` from the feature gate (CC-4). |
| R3 | §11.1 | Quota overshoot is bounded by `AI_MAX_CONCURRENT_STREAMS` replies (default 2), not one, because two concurrent streams can both pass the pre-stream check. Correct the text. |
| R4 | §12.3, §8.2 | Lessons under a soft-deleted course are not found, both for new requests (`404`) and for context assembly. |
| R5 | §9.10 | "Exactly 1 (or 0 with `proposalsRejected: 1`)" must also allow 0 when `finishReason` is `MAX_TOKENS`, or when the reply ends with `error` or is cancelled before the proposal. |
| R6 | §10.1, §15 Q12 | CSRF `403` uses the new stable code `CSRF_INVALID` (CR-A3-1). |
| R7 | §7.5 rule 7 | Name canvas invariant 2 explicitly (no dangling `groupId` after an update or delete), enforced by the engine transaction. |
| R8 | §1, §14 | Add CC-4 to the endpoint list and record these decisions in §14. |

### Related questions from Agent 3's A3-T1 work

| ID | Requester | Affected contract | Reason | Compatibility impact | Decision | Implementation owner |
|---|---|---|---|---|---|---|
| CR-A3-1 | Agent 3 (also AI §15 Q12) | API §1 `code` list | CSRF rejections (`403`) have no stable code. | Additive. No other `403` exists, because owner-only access returns `404`. | **Approved, pending Agent 3's confirmation**: `CSRF_INVALID` | Architect (API §1), Agent 3 (A3-T1 baseline), Agent 1 (`apiFetch` re-primes CSRF and retries once) |
| CR-A3-2 | Agent 3 | API §1 problem `type` URIs | Only the `validation` type is defined. | Documents existing practice. A pure kebab-case rule would break the approved §1 example (`VALIDATION_FAILED` → `/problems/validation`). | **Approved (revised 2026-11-22 after Agent 3's Q12 answer)**: an explicit slug per code, listed in API §1, under `https://chalkandtalk.app/problems/`. For example `validation`, `internal`, `not-found`, `rate-limited`, `csrf-invalid`. | Architect (API §1 table), Agent 3 |
| CR-A3-3 | Agent 3 | API §1, §4 | `405`, `422` and `428` (missing `If-Match`) have no stable codes. | Additive. | **Open**, to be decided in the A3-T1 review | Architect |

### Agent 3's answers to AI contract §15 (received 2026-11-22)

9 confirmed, 5 amended, 0 blockers. They are based on the `agent-3/backend` working tree: Spring Boot 4.2.0, Modulith 2.2.0, Security 7.2, Spring Session JDBC, Jackson 3, Tomcat on virtual threads. The contract-side acceptance criterion "Agent 3 confirms the contract is implementable with no open questions" is **met**, subject to the Q1 proxy check below.

| Q | Answer | Architect decision |
|---|---|---|
| Q1 | Confirm. Uses `SseEmitter` with write errors and `onError`/`onCompletion`; the heartbeat is the detection bound. `spring.mvc.async.request-timeout` must be greater than `AI_REQUEST_TIMEOUT_SECONDS` (about 150 s). No production proxy config exists yet, so behaviour behind the proxy is unverified. | Accepted. **Gate:** verify disconnect detection behind the production proxy before `features.ai` is `true` in any shared environment. CC-8 remains the fallback. |
| Q2 | Amend. Session handling is safe (12 h timeout, no buffering filters). The security context and the MDC `requestId` are thread-local, so they are unavailable on async or provider threads. | Accepted. Revision 3 adds this to §6: the `ai` module captures `ownerId` and `requestId` at request start and passes them explicitly. |
| Q3 | Amend. `board.api` `BoardDocumentQuery.findCurrent(boardId, ownerId)` → `Optional<CurrentDocument(JsonNode, long revision)>` (Jackson 3 types), built in A3-T3. | Accepted |
| Q4 | Confirm, including the soft-deleted-course rule. Built in A3-T5. | Accepted |
| Q5 | Amend. Possible once AR-T2 exposes `$defs/Element`. The networknt validator is Jackson 2 based, so Agent 3 picks a Jackson 3 validator or re-parses for validation only. Invariant 4 is added for "base document plus proposal". | Accepted. The Jackson 3 validator choice is recorded in the A3-T3 PR. |
| Q6 | Confirm. In-memory limiter with the limitation documented; daily usage upserted with `ON CONFLICT`; concurrency slot released in `finally`. | Accepted |
| Q7 | Confirm | Accepted |
| Q8 | Confirm. Depends on the provider until ADR-009 is decided. | Accepted |
| Q9 | Confirm. Bounds come from points for strokes and lines, from width/height otherwise; groups are skipped. | Accepted |
| Q10 | Confirm. Compression is off, `Cache-Control: no-cache` and `X-Accel-Buffering: no` are sent, and proxy config arrives with the production proxy. | Accepted |
| Q11 | Amend. `BoardDeleted` is published synchronously and no event-publication registry exists. Proposes a synchronous `@EventListener` in the same transaction for v1. | Accepted for v1. A durable `@ApplicationModuleListener` (`spring-modulith-starter-jdbc`) is deferred until a second asynchronous consumer exists. |
| Q12 | Amend. `CSRF_INVALID` is straightforward, but kebab-case-of-code does not match `validation` or `internal`. | Accepted. CR-A3-2 is revised to explicit slugs. |
| Q13 | Confirm. Startup runner plus `@Scheduled` every 10 minutes, as an idempotent conditional `UPDATE`. | Accepted |
| Q14 | Confirm. The stub is `@Profile("test")`, and startup fails fast if `stub` is configured outside the test profile. | Accepted |

**Additions to CC-6 from Agent 3's §11 and §12 flags (approved):**
- (d) Enforce one stream per conversation in the database with a partial unique index on `ai_message (conversation_id) WHERE status = 'STREAMING'`. It also serves the §6.1 cleanup query and keeps `CONVERSATION_FULL` race-free.
- (e) Add an index on `ai_usage_daily (usage_date)` for the optional service-wide quota.
- (f) The migration order is curriculum before AI (already in CC-6 (a)).

**Migration numbering:** database design §4 assigns numbers in merge order. Board tables may therefore take V003 if A3-T3 merges before A3-T4, and the §4 table is updated in that PR. This corrects the Architect's earlier note that asked for V004. Agent 3's CR-004, written on its branch, is merged into this log when that branch integrates.

- **CR-A2-5 (Agent 2 → Architect, 2026-12-06): Approved, option (a).** Group opacity applies to members, rendered as one composited layer. Recorded in canvas-document-schema §4.6. Semantics only: no schema or validation change. Agent 2 implements it in A2-T2 (PR #4).
- **CR-A5-5 (Agent 5 → Architect, 2026-12-06): Approved.** Each agent owns its own E2E specs under `frontend/e2e/specs/<own-area>/**`. Agent 1 keeps the harness, config, fixtures and `@cat/e2e` dependencies. Recorded in CLAUDE.md §3.
- **CR-A5-4 (Agent 5 → Agent 1, 2026-12-06): Approved, scheduled.** Add `pdf-lib` (exact pin) as a devDependency of `@cat/e2e` when the curriculum PDF-worker spec is activated. That is after A1-T5 routing, in Phase 2. Until then the draft spec stays uncommitted.
- **CR-A2-6 (Agent 2 → Agent 1, 2026-12-06): Approved.** A workspace ESLint rule (`no-restricted-syntax` / `no-restricted-properties` in `frontend/eslint.config.js`) forbidding HTML sinks in `packages/canvas-engine`, `packages/teaching-tools`, `packages/curriculum` and `packages/ai-assistant`. The forbidden sinks are `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `dangerouslySetInnerHTML`, `srcdoc`, `createContextualFragment` and `DOMParser`. It enforces the untrusted-content rule of the plugin API (module-boundaries §3.1, plugin-api.md §1.6). Tests go in `tooling/eslint/boundaries.test.ts`. Owner: Agent 1, as a small PR alongside A1-T6. Any justified exception needs an Architect-approved inline disable with a reason.
- **`teaching-tools/solid` customType (Agent 4 → Architect, 2026-12-07): Approved.** Added to canvas-document-schema §4.7 as specified in `docs/modules/teaching-tools/proposals/solid-custom-element.md` (`customVersion: 1`, strict Zod schema, no text or URLs in `data`). Implemented in A4-T7 (PR #36). The backend keeps treating `custom.data` as opaque.
- **CR-A1-9 (Agent 1 → Agent 3, 2026-12-07): Approved.** Response schemas in the generated `contracts/openapi/openapi.json` have no `required` lists, so every generated TypeScript field is optional. Agent 3 marks always-present response fields as required (for example `@Schema(requiredMode = REQUIRED)` on response records) and regenerates with `./gradlew exportOpenApi`. The wire format does not change. Until then `@cat/api-client` narrows types with runtime parsing (A1-T3).
- **CR-A4-1 (Agent 4 → Agent 2, 2026-12-07): Approved.** Export the `ElementOperation` type from `@cat/canvas-engine`'s public entry point with the `applyOperations` PR (CR-A6-3). Agent 4's insert-format builders (A4-T10) mirror it as `InsertOperation` until then and switch to the engine type afterwards.
- **CR-A5-7 (Agent 5 → Architect, 2026-12-07): Approved.** `curriculum/pdf-page` data gains `pageSize: { width, height }` in PDF points, so the element keeps its aspect before the page is rasterised. Recorded in canvas-document-schema §4.7. `customVersion` stays 1, because nothing had shipped yet.
- **CR-A5-6 (Agent 5 → Agent 2, 2026-12-07): Approved; same as CR-A4-1.** Curriculum's local `InsertOperation` switches to the exported engine type when `applyOperations` lands.
- **CR-AR-5 (Architect → Agent 2 and Agent 5, 2026-12-07): Approved, from AR-T12.** The board-file format (`docs/architecture/board-file-format.md` §5) adds two optional members to `CustomElementDefinition`: `assetRefs?(data)` and `remapRefs?(data, { assets, elements })`. The change is additive, and existing plugins are unaffected. Agent 2 adds them to `plugin-api.md` §4 and to the engine types, and uses them in A2-T7 export and import. Agent 5 implements both members for `curriculum/pdf-page`.
- **CR-A6-9 (Agent 6 → Agent 1, 2026-12-07): Approved, scheduled in A1-T8.** Register `copilotSidebarContribution` (from `@cat/ai-assistant`) in the shell's contributions, and wrap the board screen in `CopilotHostContext` with:
  - capabilities from `useFeatures()`;
  - `client: null` until CR-A6-1, the raw streaming helper in `@cat/api-client`;
  - the board context.

  Details are in `docs/modules/ai-assistant/reports/A6-T2.md`. The tab shows its honest "not configured" state while `features.ai` is `false`.
- **CR-A5-9 (Agent 5 → Architect, 2026-12-07): Approved.** Add `curriculum` and `pdfImport` to `FEATURE_FLAGS` in `@cat/contracts`. Both mirror existing `capabilities.features` keys (API §2), and `resolveFlags` maps them from server capabilities. Agent 1 makes the contract line and the `resolveFlags` mapping in one PR, as an Architect-approved edit to `frontend/packages/contracts/src/shell/extension-points.ts` and its test, because the change is not type-safe if split.
- **CR-A5-8 (Agent 5 → Agent 1, 2026-12-07): Approved.** `@cat/api-client` exports the generated curriculum types.
- **CR-A5-10 (Agent 5 → Agent 1, 2026-12-07): Approved.** Register `curriculumRoutes` (from `@cat/curriculum`) in the shell, with `requiresAuth: true` and `featureFlag: 'curriculum'`, and add a Courses link to `app.nav`.
- **CR-A6-10 (Agent 6 → Agent 1, 2026-12-07): Approved, scheduled in A1-T8 with CR-A6-9.** On the board screen, set `canvasPort: createEngineProposalPort({ engine, preview: controller, revision: session })` from `@cat/ai-assistant` (A6-T3), with `controller` from `<CanvasView onController>`. Until it is wired, the proposal card shows "Placing suggestions on the board is not available yet."
- **CR-A5-11 (Agent 5 → Agent 1, 2026-12-07): Approved; do it after PR #70 merges.** Wire file import into the board page using `importFileIntoBoard` and `createApiAssetUploader` from `@cat/curriculum` (A5-T2 and A5-T3).
  1. **"Picture from device"** (`insert` → `image`):
     - It opens a file input with `accept={BOARD_IMPORT_ACCEPT.image}` and calls `importFileIntoBoard(file, 'picker', { uploader, limits, target: { doc, pageId, newId }, viewport, accept: ['image'] })`.
     - On `ready`, apply `result.operations` with `engine.applyOperations(pageId, …)` as one undo step. Otherwise show `result.message` as plain text in a toast.
  2. **"PDF document"** (`insert` → `pdf-import`):
     - It is the same call with `accept: ['pdf']` and `pdfLoader: browserPdfLoader`.
     - Offer it only while `capabilities.features.pdfImport` is true. Under the same condition, register `createDocumentsPlugin(createBrowserPdfRasteriser())`.
     - Change the entry text to say that pages become a column of elements on the current board page.
  3. Drop and paste can come later.

  `pdfImport` stays off until Agent 5's real-backend pdfImport E2E passes.
- **`teaching-tools/function-graph`, `teaching-tools/math` and `teaching-tools/model-3d` customTypes (Agent 4 → Architect, 2026-12-07): Approved.** All three are recorded in canvas-document-schema §4.7 as specified in their proposals under `docs/modules/teaching-tools/proposals/`. Function-graph (A4-T3, PR #52) and math (A4-T5, PR #60) may merge. For model-3d (A4-T4, PR #64), the data and security rules are approved: version 1 is built-in models only, with no URLs. Its implementation waits for the engine overlay host. CR-A4-6 (`italic` in `TextStyle`, Agent 2) is approved as a small additive engine change, with no schema impact.
- **CR-004 `teaching-tools/number-line` customType (Agent 4 → Architect, 2026-12-07): Approved.** Recorded in canvas-document-schema §4.7 as specified in `docs/modules/teaching-tools/proposals/number-line-custom-element.md`:
  - it persists the configuration, never the generated ticks;
  - it has no direction field (ADR-013);
  - unknown keys are rejected;
  - the cap is 2,000 ticks.

  Agent 4 builds the plugin on the approved plugin API, including `openEditor` for the edit form.
- **Generated API types travel with the contract (Architect, standing exception to ownership, 2026-12-07).** A PR that changes `contracts/openapi/openapi.json` must also commit the regenerated `frontend/packages/api-client/src/generated/openapi.ts`, produced only by `pnpm gen:api` from `frontend/`. Otherwise `generated.test.ts` fails CI.
  - The PR author may commit this one generated file even though Agent 1 owns the package. No hand edits are allowed.
  - Any consumer code change that the new types require still belongs to its owner.
  - First use: #77 (CR-A1-9) and #84 (A3-T5).
- **CI image pre-pull (Agent 3 → Architect, 2026-12-07): Approved and done.** The backend CI job pre-pulls `postgres:17` and the pinned Silo image with three retries before Gradle runs. This fixes the intermittent Testcontainers `ContainerFetchException`.
  - When either image tag changes, update the job too.
  - Pinning `postgres:17` to a digest in backend and infrastructure is optional; Agent 3 may do it.
- **CR-A4-10 (Agent 4 → Agent 1, 2026-12-07): Approved.** Register `numberLinePlugin` from the `@cat/teaching-tools` index behind the `teachingTools` flag, and add a "Number line" insert entry that calls `createNumberLineElement({ id, pageId, index, centre })`. This completes CR-004 on the shell side; it needs #106 merged first. No contract change.
- **CR-A1-10 (Agent 1 → Agent 2, 2026-12-07): Approved.** Replay (A1-T14) needs the controller to draw a page as it was at step *k*. Engine previews cannot hide elements, so the shell cannot do this honestly. Agent 2 adds a view-only filter to the canvas engine's public API, for example `CanvasController.setDisplayFilter(filter | null)`, where the filter limits the drawn elements on the current page to a given set (Agent 1 passes the first *k* elements in creation order; UUID v7 ids give that order). While a filter is active, the controller accepts no editing input, and nothing is persisted or written to the document. Export and hit-testing are unaffected. Not a canvas schema or plugin-API change. A separate in-memory replay engine was rejected: it duplicates the engine and risks drawing on a copy that is never saved.
- **A1-T14 print and save as PDF (Architect, 2026-12-07).** These wait for A2-T7 (#71), which provides page-to-image rendering. No separate renderer in the shell.
- **Catalogue gap-list decisions (Architect, 2026-12-07; input #134).**
  - `screen-capture` is V1 as an extension of A4-T9: Agent 4's screen-share widget produces a still image, and Agent 1 inserts it through the picture-import path (#133). No contract change.
  - `media-file` (video or audio on a board) needs a new canvas element type and new asset kinds, so it is a contract change and new scope. Not V1 unless the product owner adds it.
  - `versions` (version history UI): the MPD lists it as "Planned later (A3-T6)", so it is not V1 unless the product owner adds it. The backend (A3-T6) is done.
  - `number-line` is V1 under CR-004 (Agent 4, #106); the backlog's D1 mention is superseded for this entry.
  - The 24 catalogue entries that no MPD or backlog line names stay "Not available yet" and are not V1 unless the product owner adds them.
  - Catalogue text that presents unavailable features as working (for example `office-files` on CSV and PDF import) and out-of-date reasons (`stylus-only`, `zoom`, `text-styles`) are fixed by Agent 1 now. Owners of `marker`, `fading`, `two-colour` and `palm-eraser` follow the backlog (A2-T8).
- **CR-A4-7 (Agent 4 → Architect and Agent 1, 2026-12-07): Approved.** A board overlay extension point, recorded in module-boundaries §3.2.
  - Agent 4 builds the spotlight and screen-shade components against it.
  - Agent 1 builds the host, after CR-A4-9.
- **CR-A4-8 (Agent 4 → Agent 1, 2026-12-07): Approved, after the core board tools (#95).** Register `createInstrumentsPlugin()` from `@cat/teaching-tools` (A4-T2) behind the `teachingTools` flag. Add the ruler, protractor, set square and compass tools to the toolbar.
- **CR-A4-9 (Agent 4 → Agent 1, 2026-12-07): Approved, after CR-A4-8.**
  - Register `model3dPlugin` and add an insert picker.
  - Add a web-build check that Three.js is not in the initial chunk.
  - Call `closeLiveView()` when leaving the board.
- **Model-3d WebGL context (Agent 4 proposal question 2, Architect decision, 2026-12-07): Approved, with conditions.**
  - There is at most one Three.js WebGL context per tab, in addition to PixiJS, shared by the stills and the live view where feasible.
  - It is created lazily on first render, and disposed on board unmount or when no model-3d elements remain.
  - `webglcontextlost` falls back to the labelled outline.
  - A test checks the disposal.
- **CR-A6-1 implementation (Architect, ownership exception, 2026-12-07).** Agent 6 implements the raw streaming helper in `frontend/packages/api-client/**`: the helper, its tests and its index export only, built on the existing `apiFetch` plumbing with no second fetch stack. Agent 1 is named reviewer. The reason is that Agent 1's queue is the critical path.
- **AI evaluation runner (Agent 6 → Agent 3, 2026-12-07): Approved, after A3-T7.** A runner in the backend test sources behind the `AiProvider` port that runs the eval set (`docs/modules/ai-assistant/eval/`). It is manual only and never runs in CI, and keys are held by the operator.
- **CR-A5-12 (Agent 5 → Architect, implementer Agent 3, 2026-12-07): Approved.** `GET /curriculum/search` (API §7), gated by `features.curriculumSearch` (§2).
  - Agent 3 implements the endpoint after A3-T7, with `ILIKE` at v1 sizes.
  - Agent 1 adds `curriculumSearch` to `FEATURE_FLAGS`, together with CR-A5-13.
  - The limits are confirmed: `subject` is at most 100 characters and `gradeLevel` at most 50.
- **CR-A5-13 (Agent 5 → Agent 1, 2026-12-07): Approved, after CR-A5-11.** Register `librarySidebarContribution` from `@cat/curriculum`. Provide `LibraryHostContext` with `{ pdfImport, board: { importDeps(), apply } }`, reusing the CR-A5-11 import dependencies; `apply` is `engine.applyOperations`, one undo step.
