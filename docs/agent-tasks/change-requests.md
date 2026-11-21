# Change Requests

Cross-boundary and contract change requests. Owner: Lead Architect.

Each entry records the requesting agent, the affected contract, the reason, the compatibility impact, the decision (**Approved**, **Approved with amendments**, **Rejected**, **Deferred**, or **Open**) and the owner who implements it.

An approved entry is not in effect until the contract document is updated through a `contract-change` PR. Implementation follows that PR, not this log.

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
| CR-A3-2 | Agent 3 | API §1 problem `type` URIs | Only the `validation` type is defined. | Documents existing practice. | **Approved**: `https://chalkandtalk.app/problems/<kebab-case of code>`, for example `rate-limited` or `not-found` | Architect, Agent 3 |
| CR-A3-3 | Agent 3 | API §1, §4 | `405`, `422` and `428` (missing `If-Match`) have no stable codes. | Additive. | **Open**, to be decided in the A3-T1 review | Architect |
