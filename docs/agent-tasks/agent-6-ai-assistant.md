# Agent 6: AI Frontend and AI Integration Contracts

Branch: `agent-6/ai-copilot` · Worktree: `C:/Desktop/chalk-and-talk-ai`
Read first: `CLAUDE.md`, API contracts §8, `module-boundaries.md` §3.3, `system-architecture.md` §6 and ADR-009

**Files owned:**
- `frontend/packages/ai-assistant/**`
- `frontend/e2e/specs/ai-assistant/**`
- `docs/api-contracts/ai/**`: proposals only. They become binding once the Architect approves them and they are merged into `initial-api-contracts.md` §8.
- `docs/modules/ai-assistant/**`

You do **not** write Java. Agent 3 implements the backend `ai` module from your approved contract.

---

**Wave plan:**
- **Wave 1:** A6-T1 (documents only).
- **Wave 2** (after A1-T1 merges): A6-T0.
- **Wave 3** (after A1-T2 and A1-T5): A6-T2, the panel UI in its honest disabled state.

**Rules:** do not implement backend services. Do not mutate canvas documents directly. Canvas changes are only ever `CanvasProposal`s that the user accepts (A6-T3, through the approved plugin API).

---

## A6-T0: AI package foundations: structured request and response interfaces (Wave 2)

**Objective:** typed, validated client-side interfaces for the AI contract, ready for the panel.

**Scope:**
- Confirm the A1-T1 package skeleton for `@cat/ai-assistant`, and add a module README.
- In `src/protocol/`: TypeScript types and Zod schemas for the request DTOs, response DTOs, SSE events (`delta`, `proposal`, `done`, `error`) and `CanvasProposal`, mirroring the A6-T1 proposal. They are marked **draft** in code and the README until the Architect approves A6-T1. After approval, the shared parts move into `@cat/contracts` through a `contract-change` PR.
- An incremental SSE parser that handles split chunks, multi-line `data:`, comments and unknown event types, and validates each event with Zod. Invalid events become typed errors.
- A framework-free panel state model, a reducer or state machine covering disabled, idle, sending, streaming, cancelled, error and done, driven by parser events and an `AbortController`.
- No UI that pretends to work. No network calls to providers. No canned responses.

**Dependencies:** A1-T1 and a complete A6-T1 draft.

**Acceptance criteria:**
- The parser handles every JSON example from A6-T1 when delivered in arbitrary chunk splits.
- Malformed events and proposals with invalid canvas operations are rejected with typed errors.
- The state model covers every transition, including cancel during streaming.

**Tests required:**
- Unit tests for the parser (including randomised chunk splitting), schemas and state model, using the A6-T1 examples as fixtures.

**Definition of done:** CLAUDE.md DoD.

---

## A6-T1: AI integration contract and provider recommendation (Wave 1)

**Objective:** a complete, approved specification that Agent 3 can implement and you can build against.

**Scope:**
- Write `docs/api-contracts/ai/ai-contract-proposal.md` satisfying every constraint in API §8. It must define:
  - the endpoints, request and response DTOs, and SSE event schemas (`delta`, `proposal`, `done`, `error`)
  - cancellation, meaning the client aborts the request and the server stops generation
  - the `CanvasProposal` shape in canvas v1 types
  - context assembly: which board and lesson data is sent to the model, size caps and how it is summarised
  - the initial assistant use cases: explain a concept, generate a worked example onto the canvas, create practice questions, and summarise a board into lesson notes
  - failure modes and their user-facing messages
- Write `docs/api-contracts/ai/provider-recommendation.md`. It covers:
  - provider and model options, with configuration through env vars only (`AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`), with no defaults committed for secrets
  - a cost and latency model, and rate limits and quotas
  - data handling and privacy: no student personal data in prompts
  - prompt-injection considerations: board content is untrusted
  - an evaluation approach
- Feed this into ADR-009 for the Architect's decision.

**Dependencies:** none.

**Acceptance criteria:**
- The Architect approves both documents.
- Agent 3 confirms the contract is implementable with no open questions.
- The ADR-009 status moves to Accepted.

**Tests required:** none, as this task is documentation. Include JSON examples for every DTO and event, which later become contract test fixtures.

**Definition of done:** the contract is merged into `initial-api-contracts.md` §8 by the Architect.

---

## A6-T2: Assistant panel UI (after A1-T3; honest disabled state)

**Objective:** the assistant UI, which works when the backend is ready and is honestly unavailable when it is not.

**Scope:**
- A `board.sidebar.right` slot contribution with:
  - a conversation list
  - a message thread that renders Markdown safely through a sanitised renderer with no raw HTML
  - a composer with a context chip showing exactly what will be sent (board, page, selection)
  - stop and cancel controls
  - error states
- An SSE client built on `fetch` streaming through `@cat/api-client`, or a request for Agent 1 to add a streaming helper there.
- If `capabilities.features.ai === false`, the panel shows "AI assistant is not configured on this server". It never shows canned responses.

**Dependencies:** A1-T2, A1-T3 and an approved A6-T1. Live streaming needs A3-T7.

**Acceptance criteria:**
- The panel renders all states: disabled, empty, streaming, error, cancelled.
- Cancelling aborts the network request.
- Markdown with `<script>` or `javascript:` links is neutralised.

**Tests required:**
- RTL tests per state.
- SSE parser unit tests using the contract fixtures.
- An XSS sanitisation test.

**Definition of done:** CLAUDE.md DoD.

---

## Later tasks

- **A6-T3:** proposal preview and apply. A ghost overlay through the engine plugin API, with accept, reject and partial accept, applied as one undoable transaction. It depends on A2-T3.
- **A6-T4:** end-to-end integration with A3-T7, plus an AI E2E test against a provider stub that the server enables only in the test profile.

---

## Plan update, 2026-11-22

- **Placement (ADR-023):** the Copilot stays in the prototype's right-sidebar **Copilot tab**. Do not move it or introduce another layout. Your panel fills the tab that Agent 1 provides (A1-T8).
- **Provider independence (ADR-009, CR-AR-4):** no provider names, model ids or provider-specific behaviour in code, contract or defaults. The `provider-recommendation.md` §8 recommendation is **superseded**; it is one input to A6-T5.
- **Prototype:** its scripted Copilot responses never ship. The demo fixtures stay test-only (`@cat/ai-assistant/demo-fixtures`, CR-A6-2b).

### A6-T5: provider comparison
- **Scope:**
  - Compare at least three providers, including at least one that can be self-hosted or run in a specific region, on:
    - **cost** per request and per teacher-month, at the contract's context caps
    - **latency** (time to first token and total time)
    - **structured-output reliability** (valid proposals as a share of attempts on the §7 evaluation set)
    - **availability** (published SLAs, regions, rate limits)
    - **privacy** (training use, retention, DPA, processing regions, suitability for schools)
  - Separate *measured* figures from *published* ones, with sources and dates. Measured runs need explicit cost approval and keys held by the operator; no keys in the repository.
- **Output:** `docs/api-contracts/ai/provider-comparison.md`. It makes no recommendation. It sets out the decision questions and trade-offs, and the product owner and the Architect choose (delivery plan §4, 2026-12-07).
- **Acceptance:** every criterion is covered for every candidate, or marked "not available"; the Architect and the product owner review it before ADR-009 is decided.

### A6-T2 (revised)
Built on `@cat/ui` inside the Copilot tab, matching the prototype's Copilot design: context chip, quick actions, thread, Stop, honest unavailable and error states, proposal preview card. **Acceptance:** E2E S6 (disabled path now; full path in A6-T4).

### Revision 4 (small)
Apply CR-A6-6 (the conversation list is exempt from the feature gate) and CR-A6-7 (usage rows are kept when a conversation is deleted). After that, the Architect approves the contract (AR-T10).
