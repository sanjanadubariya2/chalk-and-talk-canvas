# @cat/ai-assistant

**Owner:** Agent 6 (AI frontend and AI contracts) · **Status:** A6-T0 done; A6-T2 package side done (Copilot tab built on `@cat/ui`, not mounted until the shell registers it, CR-A6-9); A6-T3 package side done (proposal preview and apply through the engine, one undo step; the shell creates the port where it mounts the tab)

> **Draft protocol.** Every type and schema in `src/protocol/` mirrors
> `docs/api-contracts/ai/ai-contract-proposal.md` **revision 4** (DTOs, events and fixtures unchanged since revision 3), which is a proposal awaiting
> Architect approval. After approval, the shared parts move to `@cat/contracts` through a
> `contract-change` PR. Canvas element schemas and types already come from `@cat/contracts`
> (AR-T2, CR-A6-4); the package keeps no copy of them.

The assistant never talks to an AI provider. It talks only to our backend's `/api/v1/ai/**`
contract. Which provider and model answer is a server setting (ADR-009, `AiProvider` port,
Agent 3). No API keys exist anywhere in the frontend.

## What it contains

| Area                     | Files                                                    | Purpose                                                                                                                                                                                                                               |
| ------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Protocol (draft)         | `src/protocol/schemas.ts`, `canvas-view.ts`, `errors.ts` | Zod schemas and types for requests (strict), responses, SSE events, `CanvasProposal`, problem details; one error model with fixed user-facing messages. `canvas-view.ts` derives patch rules from the `@cat/contracts` canvas schemas |
| Streaming                | `src/sse/sse-parser.ts`, `stream-decoder.ts`             | Incremental WHATWG SSE parser, then AI-level ordering and validation (§5)                                                                                                                                                             |
| Validation               | `src/validation/`                                        | Pre-send request validation (same rules as the server's `400`); proposal validation in two stages (§7.5)                                                                                                                              |
| Preview                  | `src/proposal/proposal-review.ts`                        | Preview-before-insert: operation descriptions, "board changed" warning, partial accept, re-validated apply plan, `ProposalCanvasPort`                                                                                                 |
| Engine port              | `src/proposal/engine-port.ts`                            | `createEngineProposalPort`: ghost preview through `previewOperations`, apply through `applyOperations` (one undo step), engine refusals as `ProposalCanvasError` (plugin-api.md §7)                                                   |
| Client                   | `src/client/`                                            | `AiAssistantClient` interface; `createHttpAiClient` over an injected `AiHttpTransport`                                                                                                                                                |
| Demo (test fixture only) | `src/test-support/demo/`                                 | `createDemoAiClient`: **replays contract fixtures, not AI**. Always `mode: 'demo'`. Used only by tests; not exported from the package (CR-A6-2(b))                                                                                    |
| State                    | `src/state/`                                             | Pure panel reducer (disabled, idle, sending, streaming, done, cancelled, error) and the session controller (flush before send, abort on cancel)                                                                                       |
| UI                       | `src/ui/`                                                | `CopilotTab` (the sidebar tab, every honest state), `AssistantPanel`, `ConversationHistory`, `ProposalPreviewCard`, `SafeMarkdown`                                                                                                    |
| Shell integration        | `src/copilot-contribution.ts`, `src/ui/copilot-host.ts`  | `copilotSidebarContribution` for `board.sidebar.right`, tab `copilot` (ADR-023); `CopilotHost` and `CopilotHostContext`, which the shell provides                                                                                     |
| Server data              | `src/ui/conversation-queries.ts`                         | TanStack Query hooks for past conversations (`aiQueryKeys`, list and delete); never copied into component or Zustand state                                                                                                            |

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
  and again when the user presses "Place on board", and the engine checks it a third time as it
  applies it. Only a `ProposalCanvasPort` can apply it, as one transaction and one undo step
  (`createEngineProposalPort`, A6-T3). "Preview on board" draws a ghost through the engine; the
  ghost follows unticked changes and is removed when the card is placed, dismissed or unmounted.
  If the engine refuses to preview or apply, the card says so and nothing changes. Without a port
  (until the shell mounts the tab with one) the card shows the preview list only and says placing
  is not available yet.
- **AI text is untrusted.** `SafeMarkdown` builds React elements and never uses
  `dangerouslySetInnerHTML`. Raw HTML is shown as text, only absolute `http(s)` links are kept,
  and images never load.
- **Honest states.** With `capabilities.features.ai === false` and a live client, the panel only
  says "AI assistant is not configured on this server." The panel enables **only** when
  `features.ai` is `true`, so a demo client can never turn it on by itself. Where the demo is used
  (tests only), it shows a permanent banner, labels every reply "Demo recording, not AI",
  and says when it has no recording instead of inventing one.
- **Deleting conversations (CC-4, CR-A6-6).** `deleteConversation` is in the client, the session and
  the panel (inline two-step confirmation). Listing and deleting are exempt from the feature gate on
  the server, so the Copilot tab keeps a "Past conversations on this board" list, with the same
  two-step delete, even while `features.ai` is false. Opening a past conversation to continue it is
  not offered yet.
- **Live AI stays off** in shared environments until Agent 3's backend is implemented and tested
  and disconnect/cancellation is verified behind the production proxy (contract §2.2).
- **Errors** always show fixed messages from contract §5.6, §10.1 and §10.2. Server detail and
  provider text are never shown.
- **Context is visible and controllable.** The composer's chips show the board, page, selection
  and lesson that go with the message. The lesson can be left out (`lessonId: null`). The selection
  can be "not singled out" (`selectedElementIds: []`); its items are then still sent as part of the
  page, and the panel says so. Board and page are always sent (contract §8.1).
- **Exactly what is sent.** "What exactly is sent?" lists, for the current quick action and chips,
  every source the server extracts and its cap (contract §8.2–§8.5: message, board and page header,
  selection, rest of page or every page for lesson notes, other page titles, lesson, earlier
  messages) and what is never sent (§8.6). The rules live in `src/ui/sent-context.ts`; a change to
  contract §8 changes that file and its tests.
- **Nothing is sent before the teacher acts.** Choosing a quick action, toggling chips, typing and
  opening the disclosure make no request; only Send (or Enter, or "Try again") does. Tested in
  `ui.test.tsx` ("privacy controls").
- **No HTML sinks.** `src/no-html-sinks.test.ts` fails if any source file uses
  `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML` assignment, `insertAdjacentHTML`,
  `document.write`, `DOMParser`, `eval`, `new Function` or `srcdoc`.
- **Delete is honest about scope.** Deleting removes Chalk-and-Talk's stored copy; the confirmation
  says the AI service may keep its own copy for a limited time under its terms (provider retention
  differs: `docs/api-contracts/ai/provider-comparison.md` §3.6). A deletion is announced.

## Integration points still owned by other agents

| Needed                                                                                                 | Owner                                       | Until then                                |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------- | ----------------------------------------- |
| Pass the live client as `CopilotHost.client` (`createApiClientTransport(apiRequestStream)`, below)     | Agent 1, shell (#120 follow-up, after #100) | `client: null`: the tab says it is off    |
| Register `copilotSidebarContribution` and provide `CopilotHostContext` on the board screen (CR-A6-9)   | Agent 1, shell (A1-T8)                      | The shell's own fallback shows in the tab |
| Create the `ProposalCanvasPort` on the board screen and pass it as `CopilotHost.canvasPort` (CR-A6-10) | Agent 1, shell (A1-T8)                      | Preview list only                         |
| The `/api/v1/ai/**` backend                                                                            | Agent 3 (A3-T7), after contract approval    | No live AI                                |

## Design (product owner, 2026-11-22)

The Copilot is a tab in the collapsible right sidebar, beside Properties and Tools, and must not dominate the canvas. It is built only from `@cat/ui` primitives (`Button`, `Input`, `TextArea`, `EmptyState`, `Spinner`, `Icons`) and token colours. Proposal cards use `accent`/`accent-subtle`. The not-configured state is `<EmptyState tone="unavailable">`. The layout follows the approved prototype's Copilot (thread, quick actions, context chips, Stop), which is a reference only: nothing is imported from it and its scripted replies do not exist here.

## Mounting the Copilot (for the shell)

```tsx
import {
  CopilotHostContext,
  copilotSidebarContribution,
  createApiClientTransport,
  createEngineProposalPort,
  createHttpAiClient,
  type CopilotHost,
} from '@cat/ai-assistant';
import { apiRequestStream } from '@cat/api-client';

registry.registerSlot(copilotSidebarContribution); // board.sidebar.right, tab "copilot"

const host: CopilotHost = {
  capabilities: { status, aiEnabled: flags.ai }, // from the shell's capabilities query
  // A6-T4: the live client over @cat/api-client's raw streaming helper (CR-A6-1). Build it once.
  client: createHttpAiClient({ transport: createApiClientTransport(apiRequestStream) }),
  context, // board, page, selection and lesson; null while no board is open
  // A6-T3: lets the Copilot preview and place suggestions. `controller` comes from
  // <CanvasView onController>, `session` is the board's PersistenceSession.
  canvasPort: createEngineProposalPort({ engine, preview: controller, revision: session }),
};
<CopilotHostContext value={host}>{/* board screen */}</CopilotHostContext>;
```

The tab must sit under the app's `QueryClientProvider` (past conversations are server data).

`createApiClientTransport` (A6-T4) adapts `apiRequestStream` to `AiHttpTransport`. Requests keep
`application/problem+json` in `Accept`; the `ApiError` that the helper throws for an HTTP error is
handed back as a problem response, so the contract's messages (§10.1) apply. Network failures,
aborts and CSRF priming failures are rethrown and reported as an interrupted stream or a stop.
The 401 handlers and the single `CSRF_INVALID` retry are the API client's.

When `done.proposalsRejected` counts suggestions that the server discarded (contract §9.10,
revision 5), the answer carries a note that the board suggestion couldn't be used.

## End-to-end tests (S6)

`frontend/e2e/specs/ai-assistant/s6-copilot.spec.ts` runs against the real backend started with
Agent 3's seeded E2E profile and its test-only stub AI (`docs/modules/backend/e2e.md`). It is
opt-in, because the CI e2e job has no backend:

```sh
cd backend && SERVER_PORT=8080 ./gradlew bootTestRun --no-daemon   # E2E_AI_RATE_LIMIT_PER_MINUTE=3 for the rate-limit spec
CAT_E2E_AI=1 pnpm e2e specs/ai-assistant                           # from frontend/; CAT_E2E_AI_RATE_LIMIT=3 to match
```

With the backend started as `E2E_AI_PROVIDER=`, the same command checks the "off" state instead.
The specs need the shell to pass the live client (see above).

The engine draws the ghost only while the proposal's page is the current page (plugin-api.md §7).
Suggestions target the page that was open when the message was sent; the card does not switch
pages.

## Commands

The package uses the canonical workspace toolchain from A1-T1 (pnpm 11.28.10, TypeScript 6.0.3,
Vitest 4.1.12, the shared ESLint flat config and Prettier). It has no lockfile, Vitest config or
compiler overrides of its own. Run `corepack pnpm lint`, `typecheck` and `test` from `frontend/`.
To regenerate the demo recordings after changing contract fixtures:

```sh
node scripts/generate-demo-recordings.mjs && pnpm exec prettier --write src/test-support/demo/recordings.generated.ts
```

`src/test-support/demo/demo.test.ts` fails if the recordings drift from the contract.

Public entry point: `src/index.ts`. Deep imports are forbidden by lint.
