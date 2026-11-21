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

## A6-T1: AI integration contract and provider recommendation (start immediately)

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
