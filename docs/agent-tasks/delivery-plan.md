# V1 delivery plan and coordination protocol

Owner: Lead Architect. Started 2026-12-07 under the product owner's delivery directive.

This document is the source of truth for what each agent does next and how work is reported, verified and merged. It does not change scope: scope is `master-product-definition.md` (MPD), the ADRs in `system-architecture.md`, the contracts and the task files. Where the backlog's status column disagrees with this plan, this plan is current. The backlog is refreshed at handover.

## 1. Baseline (2026-12-07)

**Main:** green except for one test (`auth-flow.test.tsx`, "session expired, then back"). That test races the board-list request added by the board page (#53). The fix is Agent 1's top priority. Until it merges, every PR's frontend CI is red for that reason alone.

**Merged and verified** (CI on main, plus a real-backend E2E where marked):

| Area | Items |
|---|---|
| Foundations | AR-T0, AR-T1 (CI), AR-T2 (canvas contracts), AR-T6–AR-T8, AR-T10 (AI contract revision 4), AR-T12 (board-file format) |
| Shell (Agent 1) | A1-T1, A1-T2, A1-T3 (auth, real-backend E2E), A1-T4 board list and board page (#53, real-backend E2E), A1-T5, A1-T6, A1-T12, A1-T16 |
| Engine (Agent 2) | A2-T2, A2-T4, A2-T3 plugin API, applyOperations, previewOperations, overlays, overlay host and `openEditor` (§12 of plugin-api.md) |
| Backend (Agent 3) | A3-T1, A3-T2, A3-T3 including schema validation, A3-T4 assets, A3-T6 revisions, A3-T9 sharing, hardening (#35) |
| Teaching tools (Agent 4) | A4-T1 and A4-T6 engines, A4-T7 solids, A4-T4 model-3d proposal (#64) |
| Curriculum (Agent 5) | A5-T0, A5-T2 and A5-T3 package parts (#37, #40) |
| AI (Agent 6) | A6-T0, A6-T1 (contract), A6-T2 panel |

**Open PRs:** #39, #50, #52, #60, #63, #69 (Agent 4); #56, #66, #70 (Agent 5); #67 (Agent 6); #62, #65, #68, #71, #78 (Agent 2); #77 (Agent 3); #54, #55, #59, #46, #49 (Agent 1); #73, #75 (Architect).

**Not started or still blocked:** see §4 for each agent's queue.

## 2. Coordination protocol

1. **Work:** each agent works in its own worktree and branches as `agent-N/<backlog-id>-<slug>`, one backlog item per PR, against main. Only files the agent owns (CLAUDE.md §3) are changed. Anything else goes in as a change request in the PR description, naming the owner.
2. **Checks before opening a PR:**
   - Scoped tests while developing.
   - Then, once per PR: `pnpm install --frozen-lockfile`, lint and typecheck, and one full `vitest --maxWorkers=2` plus `pnpm build`.
   - Backend: `./gradlew build`.
   - Heavy runs go through `bash C:/Users/psanj/.cat-tools/heavy.sh <cmd>`, which allows two at a time on the machine. Never run `gradlew --stop`: it kills other agents' runs and the local app.
3. **Report** (every PR, to the Architect) — "implemented" without evidence is not accepted:
   - PR number, branch and head SHA;
   - files and modules changed;
   - each command run, with its actual exit code and test counts;
   - acceptance criteria, each with its evidence: a test name, an E2E spec or a screenshot path;
   - known defects, remaining work, and dependencies or blockers.
4. **Verification and merge (Architect only):**
   - CI must be green on current main (`gh pr update-branch` when the PR is behind).
   - Ownership and scope review.
   - Auth, board, persistence, sharing, asset and API PRs also get a local E2E run against the real backend.
   - Agents never merge to main.
5. **Cycle:** an agent reports when a PR opens, when CI fails on its PR, and when blocked. The Architect answers contract questions and change requests in `change-requests.md`, the same day where possible.
6. **Integration checkpoints:** a feature is done only when its real consumer uses it on main. For example:
   - a teaching tool is done when it is reachable from the shell and inserts editable elements;
   - an import is done when the board page offers it and it works against the real backend.

   Package-only work is "ready for integration", not done.
7. **Honesty rules** (CLAUDE.md §4): no mock data in production paths, no scripted AI, no stubs presented as working. Unfinished features stay behind a flag or say "Not available yet". Hardware results are never claimed without hardware.

## 3. Dependency order

1. **Main CI fix** (Agent 1). Then the green PR queue merges in this order:
   - Agent 4: #39, #50, #52, #60, #63, #69;
   - Agent 5: #56, #66, #70;
   - Agent 6: #67;
   - Agent 2: #62, then #68 and #71, then #65 and #78;
   - Agent 3: #77;
   - Agent 1: conflicts resolved, then #54, #59 and #55.
2. **Backend:** A3-T5 curriculum API, then A3-T8 thumbnails, then A3-T7 AI backend (test-profile stub provider only until ADR-009).
3. **Shell wiring** (Agent 1), each depending on a merged producer:
   - CR-A5-9 and CR-A5-10 (curriculum routes and flags);
   - CR-A5-11 (import);
   - the Agent 4 tools in the dock and toolbox;
   - A1-T7 sharing (A3-T9 is done);
   - A1-T11 Improve visibility (after #65);
   - font resolver (after #68);
   - board-file export and import UI (after #71);
   - A1-T8 Copilot host (CR-A6-9, CR-A6-10).
4. **End-to-end and hardening:**
   - E2E scenarios S1–S7 in CI (AR-T9), each owned as in §4;
   - AR-T3 cross-module lesson flow;
   - AR-T4 performance budgets;
   - AR-T5 security review;
   - the operations documents.

## 4. Assignments

### Agent 1: shell and design system

1. Fix the main CI race (top priority).
2. Resolve the conflicts on #54, #59 and #55. Close #55 if #53 supersedes it.
3. Curriculum wiring:
   - CR-A5-9 and CR-A5-10: routes, flags, nav;
   - CR-A5-11: picture and PDF import on the board page;
   - the right-sidebar **Library** tab host, with content from Agent 5.
4. Tool integration: offer each merged Agent 4 element and widget from the dock and toolbox through the command registry, and insert through the engine's commands, one undo step each. Tools whose catalogue entry is not merged stay hidden or "Not available yet".
5. Sharing:
   - A1-T7 share dialog: real create and revoke against A3-T9;
   - the read-only `/s/{token}` viewer;
   - "Copy board".
6. Engine features in the shell:
   - A1-T11 Improve visibility UI (after #65);
   - font resolver wiring (after #68);
   - board-file export and import UI (after #71, AR-T12 §4 and §6).
7. A1-T8 Copilot host (CR-A6-9, CR-A6-10).
8. Layout and presentation:
   - A1-T14 page management bar and presentation mode;
   - A1-T17 device layouts (ADR-025): laptop, tablet portrait and landscape, IFP 1920×1080 and 3840×2160 in the browser, with touch targets of at least 48 CSS px in IFP mode;
   - A1-T10 external-service launchers (#49, ADR-021 labels).
9. **E2E against the real backend**, under `e2e/specs/shell/`:
   - S3: save, leave, reopen;
   - S4: crash recovery within 5 s, and a 412 conflict in two tabs;
   - S5: view link, foreign asset returns 404, copy, revoke;
   - S7: external services and offline.

### Agent 2: canvas engine

1. Keep #62, #68, #71, #65 and #78 current. Add the SVG italic support to #71.
2. **E2E S1 and S2** against the real backend (`e2e/specs/canvas/`):
   - S1: draw pen and highlighter, text and shapes, then undo and redo restore the exact document;
   - S2: change the background with existing ink. Improve visibility previews; Cancel changes nothing; Apply is one undo step.
3. **Performance harness (input to AR-T4):**
   - A reproducible benchmark in the package, run with a single command, covering: 10,000 elements on a page, a 2,000-stroke handwriting page, pan and zoom frame times, and hit-test and save serialisation times.
   - Record machine, browser, method and results in `docs/modules/canvas-engine/performance.md`, with proposed CI budgets that have headroom.
   - It is not IFP evidence: ADR-004 stays provisional until A2-T1 runs on IFP-class hardware.
4. Engine defects reported by consumers take priority over items 2 and 3.

### Agent 3: backend and infrastructure

1. #77 (CR-A1-9).
2. A3-T5 curriculum API, as confirmed in §7 of the API contract.
3. A3-T8 thumbnails.
4. **A3-T7 AI backend:**
   - the provider-independent `AiProvider` port;
   - SSE;
   - quotas and rate limits;
   - `DELETE /ai/conversations/{id}`;
   - disconnect detection;
   - a test-profile stub provider that only the `test` profile can load.

   No real provider is wired until ADR-009 is decided. `features.ai` stays false in every non-test profile.
5. **Operational readiness**, in `infrastructure/**` and `backend/**`:
   - a production container image for the backend that serves the SPA bundle same-origin (system-architecture §3);
   - a production compose example with placeholder-only env;
   - health and readiness, structured logs and metrics endpoints;
   - rate limiting on auth and upload endpoints;
   - **a backup and restore procedure tested against PostgreSQL and object storage**;
   - Flyway migrate-from-empty and migrate-from-previous checks in CI;
   - `docs/modules/backend/operations.md`: deployment, rollback, backup and restore, monitoring, troubleshooting.
6. Real-backend support for the E2E scenarios: a seeded test profile only. No fixture data in default profiles.

### Agent 4: teaching tools

1. Keep #39, #50, #52, #60, #63 and #69 green, and update the status lines in your proposal docs (#76 approved them).
2. **A4-T2 instruments:** ruler, protractor, set square and compass as engine overlays and tools. Numbers increase left to right (ADR-013).
3. **A4-T4 model-3d implementation:**
   - the overlay host and `openEditor` exist (plugin-api §8 and §12);
   - built-in models only;
   - a lazy-loaded Three.js chunk, with the size budget test;
   - one live view at a time.
4. **A4-T9:** the remaining classroom tools (spotlight and shade), plus screen recording and document camera (local only, ADR-021 category 1).
5. **Number line (CR-004):** implement the plugin. The proposal is approved alongside this plan.
6. Editors for function-graph and math through `openEditor`.
7. E2E specs under `e2e/specs/teaching-tools/`, one per tool family, inserting through the shell once Agent 1 wires it.

### Agent 5: curriculum and Library

1. Keep #56, #66 and #70 green.
2. CR-AR-5 `assetRefs` and `remapRefs` for `curriculum/pdf-page`.
3. Wire A5-T1 to the real A3-T5 API once it merges, and replace any interim client.
4. **Library tab content** for the right sidebar (MPD §2, prototype feature catalogue):
   - the teacher's courses, units and lessons;
   - the PDF reader with page selection, inserting pages through `importFileIntoBoard`;
   - "search notebooks while teaching" over the teacher's own curriculum.

   If search needs a new endpoint, propose it as a change request to the Architect. Until then it shows "Not available yet".

   Content is teacher-uploaded only. There is no external or third-party textbook catalogue (MPD §4.5, CR-A5-1), and no fabricated content.
5. **E2E against the real backend** (`e2e/specs/curriculum/`):
   - pdfImport through the insert menu: this turns the `pdfImport` flag on after it passes;
   - course → unit → lesson → linked board.

### Agent 6: AI teaching assistant

1. Keep #67 green.
2. **A6-T5 provider comparison:**
   - cover every MPD criterion for every candidate, or mark it "not available";
   - cover cost, latency, structured-output reliability, availability and privacy (data retention, training use, region);
   - put it in `docs/api-contracts/ai/` as a proposal.

   The product owner and the Architect decide ADR-009 from it. Agent 6 does not choose.
3. **A6-T4 integration** once A3-T7 merges:
   - the real SSE client;
   - proposal preview, accept and reject, apply as one undo step;
   - the honest disabled state;
   - **E2E S6** against the backend's test-profile stub, so it is clearly labelled as test data and never shipped.
4. Privacy controls in the panel:
   - show exactly what context is sent;
   - delete conversation (`DELETE /ai/conversations/{id}`);
   - nothing is sent before the teacher acts.

   The AI never changes the canvas without the teacher's Accept.

### Architect

- Merging and verification (§2.4).
- Contract approvals and change requests.
- AR-T11 speech privacy assessment: drafted for the product owner. Speech stays flagged off until it is approved.
- AR-T9 and AR-T3 E2E integration in CI.
- AR-T4 budgets, from Agent 2's harness.
- AR-T5 security review, with the authorisation matrix.
- Final handover package.

## 5. Decisions only the product owner can make

| Item | Why it blocks | Until decided |
|---|---|---|
| **IFP hardware (A1-T9, A2-T1, S8)** | MPD §7 gates 1 and 2: the product cannot be called production-ready without physical interactive-flat-panel measurements. | Everything else proceeds. ADR-004 stays provisional, and S8 stays open. The handover will say "not production-ready: hardware validation outstanding" unless hardware is provided or the product owner records an explicit exception. |
| **ADR-009 AI provider and key** | MPD §7 gate 5 | The AI runs against the test stub in tests only, and `features.ai` stays off. A6-T5 supplies the comparison. |
| **ADR-024 speech** (AR-T11) | Privacy | The speech flag stays off. |
| **D1: scope of the 2026-12-06 additions** (A2-T8 ink behaviours, A4-T11 generative tools) | Scope | Not built. |
| **D2: v1 languages** (A1-T15 part 2) | Scope | English only. The framework ships (#59). |
