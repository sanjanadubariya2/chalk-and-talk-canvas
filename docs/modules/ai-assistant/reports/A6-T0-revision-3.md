# A6-T0 Addendum: review decisions, contract revision 3, integration readiness

Agent 6 · Branch `agent-6/ai-copilot` (rebased on `main` `129c4c9`) · 2026-11-22
Supplements `A6-T0.md`; the existing work is preserved and built on, not restarted.

## Done

| Item | Result | Evidence |
|---|---|---|
| Contract revision 3 | R1 to R8, CC-2, CC-4, CC-6 (a)–(f), CR-A3-1, CR-A3-2 and all 14 answers applied. §6.4 context capture across threads (Q2). §15 records every answer. **No new amendment.** | `reviews/contract-revision-3-review.md`: 22 traceability checks and 7 removal checks pass |
| Formal review | Verdict: ready for the Architect's decision. Six findings (F1 to F6) raised for decision, not applied. | same |
| Fix 1: CR-A6-2(b) | Demo client removed from the main entry and moved to `@cat/ai-assistant/demo-fixtures`. The panel enables only when `features.ai` is `true`. | `revision3.test.ts`, `ui.test.tsx` "never enables the panel…" |
| Fix 2: R6 / CR-A3-1 | `CSRF_INVALID` mapped to the session-expired message | `revision3.test.ts` |
| Fix 3: CC-4 | `deleteConversation` in the client (HTTP and demo), the session and the panel (inline confirmation), with the delete-specific `409` message | `revision3.test.ts` (including the new contract fixture), `state.test.ts`, `ui.test.tsx` |
| R1 in code | At most one proposal per message, with or without an intent | `revision3.test.ts` |
| Schema reconciliation | The draft matches the approved canvas v1 text and Agent 2's in-progress engine types. Three AI-side checks were tightened. API §1 codes and problem mapping updated. | `canvas-draft.test.ts` |
| Coordination notes | Agent 1: streaming helper, mounting, context, the demo-flag decision, the skeleton merge plan. Agent 2: preview and apply requirements; no approved API yet. | `coordination/2026-11-22-agent-{1,2}.md` |

Checks (scratchpad harness using Agent 1's unchanged workspace config, see `A6-T0.md`): `tsc` exit 0; `eslint --max-warnings=0` exit 0; Prettier clean; **Vitest 11 files, 139 tests pass**.

## Not done, because the dependencies are not available

| Blocked item | Waiting for | State on 2026-11-22 |
|---|---|---|
| Merge into the workspace and resolve the four skeleton conflicts | A1-T1 on `main` | Uncommitted in Agent 1's worktree. Resolution plan in the Agent 1 note: take Agent 6's versions of the four package files only. |
| Canonical `pnpm typecheck`, `pnpm lint`, `pnpm test` | A1-T1 | Harness results above are the closest available evidence |
| `AiHttpTransport` adapter | A1-T5 streaming helper (CR-A6-1) | Not started by Agent 1 |
| Panel mounted in `board.sidebar.right` | A1-T4 (A1-T5 slots, A2-T4 persistence) | Not started |
| Replace `canvas-draft.ts` with `@cat/contracts` | AR-T2 (CR-A6-4) | `@cat/contracts` is an empty skeleton |
| Panel UI on `@cat/ui` primitives and tokens (design input above) | A1-T2 on `main` | Agent 1 confirmed; the current panel uses unstyled semantic HTML |
| Ghost preview and apply (A6-T3) | Approved A2-T3 plugin API | Requirements only (CR-A6-3) |
| AI E2E spec (`frontend/e2e/specs/ai-assistant/`) | A3-T7 with the test-profile stub (Q14), A1-T1 E2E harness | No AI backend exists |
| Live AI | A3-T7 implemented and tested, `DELETE` implemented, proxy cancellation verified (contract §2.2) | **Off.** Nothing in this branch can turn it on. |

## Integration runbook (run when the dependencies land)

1. **A1-T1 on `main`:** `git rebase main` on `agent-6/ai-copilot`; resolve add/add conflicts in `frontend/packages/ai-assistant/{package.json,tsconfig.json,README.md,src/index.ts}` by taking this branch's versions; confirm with `git diff main -- frontend ':!frontend/packages/ai-assistant'` that **no** file outside the package differs except `pnpm-lock.yaml`. Then from `frontend/`: `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm e2e` (smoke suite).
2. **A1-T2 (`@cat/ui`) on `main`:** rebuild the panel UI from `@cat/ui` primitives only, per the product owner's design input (2026-11-22, relayed by Agent 1):
   - the Copilot is a **tab** in the collapsible right sidebar beside Properties and Tools, and must not dominate the canvas;
   - use only `Panel`, `Button`, `IconButton`, `Field`/`TextArea`, `EmptyState` and `Spinner`, with token colours. Tailwind's default palette is removed, so no `slate-*` or `gray-*`;
   - proposal cards use the `accent` and `accent-subtle` tokens;
   - the not-configured state is `<EmptyState tone="unavailable">`.

   Keep the RTL tests' roles and names so behaviour stays covered. Check styling only after Agent 1's Tailwind `@source` fix is on `main`.
3. **A1-T5:** add `src/client/api-client-transport.ts` adapting the generic helper to `AiHttpTransport`, with tests for the abort, `CSRF_INVALID` retry passthrough and unread body.
4. **AR-T2:** delete `protocol/canvas-draft.ts`; import the element schemas from `@cat/contracts`; stop exporting canvas element types; keep `canvas-draft.test.ts` cases as regression tests against the canonical schemas.
5. **Architect approval of revision 3:** move the shared DTOs into `@cat/contracts` through the `contract-change` PR; remove the "draft" markers.
6. **A2-T3 approved:** A6-T3 implements `ProposalCanvasPort` on the plugin API, with tests for one undo step, re-keying and invariant 2.
7. **A3-T7 with the test stub:** A6-T4 adds `frontend/e2e/specs/ai-assistant/` (stream, stop, error, delete, preview and apply). AI stays disabled in shared environments until the proxy cancellation check is recorded as passed.

## Change requests

None new. F1 (listing conversations while AI is disabled) and F2 (usage rows after delete) in the review are questions for the Architect. Agent 6 will raise a CR only if the Architect asks for one.
