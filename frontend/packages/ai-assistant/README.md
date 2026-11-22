# @cat/ai-assistant

**Owner:** Agent 6 (AI frontend and AI contracts) · **Status:** A6-T0 done, A6-T2 started early (panel not mounted)

> **Draft protocol.** Every type and schema in `src/protocol/` mirrors
> `docs/api-contracts/ai/ai-contract-proposal.md` **revision 2**, which is a proposal awaiting
> Architect approval. After approval, the shared parts move to `@cat/contracts` through a
> `contract-change` PR, and `src/protocol/canvas-draft.ts` is deleted in favour of the canonical
> canvas schemas (AR-T2).

The assistant never talks to an AI provider. It talks only to our backend's `/api/v1/ai/**`
contract. Which provider and model answer is a server setting (ADR-009, `AiProvider` port,
Agent 3). No API keys exist anywhere in the frontend.

## What it contains

| Area             | Files                                                     | Purpose                                                                                                                                                |
| ---------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Protocol (draft) | `src/protocol/schemas.ts`, `canvas-draft.ts`, `errors.ts` | Zod schemas and types for requests (strict), responses, SSE events, `CanvasProposal`, problem details; one error model with fixed user-facing messages |
| Streaming        | `src/sse/sse-parser.ts`, `stream-decoder.ts`              | Incremental WHATWG SSE parser, then AI-level ordering and validation (§5)                                                                              |
| Validation       | `src/validation/`                                         | Pre-send request validation (same rules as the server's `400`); proposal validation in two stages (§7.5)                                               |
| Preview          | `src/proposal/proposal-review.ts`                         | Preview-before-insert: operation descriptions, "board changed" warning, partial accept, re-validated apply plan, `ProposalCanvasPort`                  |
| Client           | `src/client/`                                             | `AiAssistantClient` interface; `createHttpAiClient` over an injected `AiHttpTransport`                                                                 |
| Demo             | `src/demo/`                                               | `createDemoAiClient`: **replays contract fixtures, not AI**. Always `mode: 'demo'`                                                                     |
| State            | `src/state/`                                              | Pure panel reducer (disabled, idle, sending, streaming, done, cancelled, error) and the session controller (flush before send, abort on cancel)        |
| UI               | `src/ui/`                                                 | `AssistantPanel`, `ProposalPreviewCard`, `SafeMarkdown`                                                                                                |

## Use cases (contract intents)

| Quick action                                        | Intent               | Canvas proposal                                                    |
| --------------------------------------------------- | -------------------- | ------------------------------------------------------------------ |
| Explain                                             | `EXPLAIN`            | none                                                               |
| Summarise (selection, pasted text or page)          | `SUMMARIZE`          | none                                                               |
| Lesson notes                                        | `LESSON_NOTES`       | none                                                               |
| Worksheet (1–20 questions, answer key in text only) | `WORKSHEET`          | one, questions only                                                |
| Questions (1–10)                                    | `PRACTICE_QUESTIONS` | one, questions only                                                |
| Worked example                                      | `WORKED_EXAMPLE`     | one                                                                |
| Mind map                                            | `MIND_MAP`           | one (ellipse, labelled rectangles, lines)                          |
| Table                                               | `TABLE`              | one (grid of labelled rectangles) and a Markdown table in the text |
| Free typing                                         | `GENERAL`            | at most one                                                        |

## Safety rules the code enforces

- **AI canvas changes are previewed before insertion.** A proposal is validated when it arrives
  and again when the user presses "Place on board". Only a `ProposalCanvasPort` can apply it, as
  one transaction and one undo step. Without a port (today) the card shows the preview list only
  and says placing is not available yet.
- **AI text is untrusted.** `SafeMarkdown` builds React elements and never uses
  `dangerouslySetInnerHTML`. Raw HTML is shown as text, only absolute `http(s)` links are kept,
  and images never load.
- **Honest states.** With `capabilities.features.ai === false` and a live client, the panel only
  says "AI assistant is not configured on this server." Demo mode shows a permanent banner, labels
  every reply "Demo recording, not AI", and says when it has no recording instead of inventing one.
- **Errors** always show fixed messages from contract §5.6, §10.1 and §10.2. Server detail and
  provider text are never shown.

## Integration points still owned by other agents

| Needed                                                                                                     | Owner                                           | Until then                                   |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------- |
| `AiHttpTransport` implementation with streaming (`/api/v1` prefix, cookie, `X-XSRF-TOKEN`, raw `Response`) | Agent 1, `@cat/api-client` (CR-A6-1)            | Only the demo client can be used             |
| `board.sidebar.right` slot registration and the demo-mode developer flag                                   | Agent 1, shell (CR-A6-2)                        | `AssistantPanel` is exported but not mounted |
| `ProposalCanvasPort` through the engine plugin API (ghost overlay, transaction, index re-keying)           | Agent 2 (A2-T3), then Agent 6 (A6-T3) (CR-A6-3) | Preview list only                            |
| Canonical canvas Zod schemas                                                                               | Architect and Agent 2 (AR-T2)                   | `canvas-draft.ts`                            |
| The `/api/v1/ai/**` backend                                                                                | Agent 3 (A3-T7), after contract approval        | No live AI                                   |
| Conversation list (server data) through TanStack Query hooks                                               | Agent 6, after A1-T3                            | Not shown                                    |

## Commands

The workspace commands come from A1-T1 (`pnpm test`, `pnpm lint`, `pnpm typecheck` at `frontend/`).
To regenerate the demo recordings after changing contract fixtures:

```sh
node scripts/generate-demo-recordings.mjs && pnpm exec prettier --write src/demo/recordings.generated.ts
```

`src/demo/demo.test.ts` fails if the recordings drift from the contract.

Public entry point: `src/index.ts`. Deep imports are forbidden by lint.
