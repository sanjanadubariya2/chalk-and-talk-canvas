# Implementation Backlog

Owner: Lead Architect · Status values: `Ready` (dependencies met), `Blocked`, `In progress`, `In review`, `Done`
Task details live in the `agent-N-*.md` files. Every task follows the CLAUDE.md Definition of Done.

## Milestones

| Milestone | Goal | Exit criteria |
|---|---|---|
| **M0: Foundations** | Both apps scaffolded, CI green, contracts machine-readable | A1-T1, A3-T1, AR-T1 and AR-T2 done. `main` builds and starts. |
| **M1: Usable shell** | Real auth, board CRUD, design system | A1-T2, A1-T3, A3-T2 and A3-T3 done. A Playwright flow from register to board list passes. |
| **M2: Canvas** | Draw, edit and save boards reliably | ADR-004 confirmed. A2-T2, A2-T3, A2-T4, A1-T4 and A3-T4 done. Draw → reload → content persists, in E2E. |
| **M3: Teaching and curriculum** | Instruments, timer, curriculum, image and PDF import | A4-T1, A4-T2, A3-T5, A5-T1, A5-T2, A5-T3 and A3-T6 done |
| **M4: AI assistant** | Contextual assistant with accept-to-apply proposals | ADR-009 accepted. A6-T1, A3-T7, A6-T2, A6-T3 and A6-T4 done. |
| **M5: Hardening** | Integration, performance, accessibility and security | AR-T3, AR-T4 and AR-T5 done |

## Backlog (in priority order)

| ID | Title | Owner | Depends on | Milestone | Status |
|---|---|---|---|---|---|
| AR-T0 | Engineering foundation docs (this initialisation) | Architect | — | M0 | Done |
| **A1-T1** | Frontend workspace scaffold, lint boundaries, test harness | Agent 1 | — | M0 | **In progress (Wave 1)** |
| **A3-T1** | Backend scaffold, Modulith, Flyway, docker-compose, security baseline, capabilities | Agent 3 | — | M0 | **In progress (Wave 1)** |
| **A6-T1** | AI contract proposal and provider recommendation (docs) | Agent 6 | — | M4 (started early) | **In progress (Wave 1)** |
| A1-T5 | Routing, providers, responsive app shell, `apiFetch` foundations (no auth) | Agent 1 | A1-T1, A1-T2 (themes) | M1 | Blocked |
| A4-T6 | Calculator and scientific calculator (engine + widgets) | Agent 4 | A1-T1 (A1-T2 for UI) | M3 (started early) | Blocked |
| A5-T0 | Curriculum package: catalogue structures, filtering, PDF reader foundations | Agent 5 | A1-T1 | M3 (started early) | Blocked |
| A6-T0 | AI package: draft request/response types, SSE parser, panel state model | Agent 6 | A1-T1, A6-T1 draft | M4 (started early) | Blocked |
| AR-T1 | CI pipeline: frontend lint, typecheck, test, build; backend test; secret scan; OpenAPI freshness | Architect | A1-T1, A3-T1 | M0 | Blocked |
| AR-T2 | `@cat/contracts` package and `canvas-document.schema.json` (reviews the A2-T2 contracts PR) | Architect + Agent 2 | A1-T1 | M0 | Blocked |
| A2-T1 | Renderer spike: PixiJS vs Konva (gates ADR-004) | Agent 2 | A1-T1 | M2 | Blocked |
| A1-T2 | Design system foundations and themes | Agent 1 | A1-T1 | M1 | Blocked |
| A4-T1 | Tool catalogue, geometry core, timer widget | Agent 4 | A1-T1 (A1-T2 for UI) | M3 | Blocked |
| A3-T2 | Identity and auth (sessions, CSRF, Argon2) | Agent 3 | A3-T1 | M1 | Blocked |
| A1-T3 | API client, shell routing, auth pages, capabilities | Agent 1 | A1-T2, A3-T2 | M1 | Blocked |
| A3-T3 | Boards and canvas document persistence (CAS, validation) | Agent 3 | A3-T2 (AR-T2 for full schema validation) | M1 | Blocked |
| A2-T2 | Engine core: store, commands, undo, viewport, renderer, contracts PR | Agent 2 | A2-T1 | M2 | Blocked |
| A3-T4 | Assets: upload, validation, storage port, streaming | Agent 3 | A3-T2 | M2 | Blocked |
| A2-T3 | Core tools and plugin API (needs API approval) | Agent 2 | A2-T2 | M2 | Blocked |
| A2-T4 | Persistence adapter, autosave, local recovery | Agent 2 | A2-T2, A3-T3 | M2 | Blocked |
| A1-T4 | Board list and board page frame, persistence wiring | Agent 1 | A1-T3, A3-T3, A2-T2 | M2 | Blocked |
| A6-T2 | Assistant panel UI (honest disabled state) | Agent 6 | A6-T1, A1-T3 | M4 | Blocked |
| A3-T5 | Curriculum API | Agent 3 | A3-T3 | M3 | Blocked |
| A5-T1 | Curriculum module UI | Agent 5 | A1-T3, A3-T5 | M3 | Blocked |
| A4-T2 | Ruler, protractor, compass plugins | Agent 4 | A2-T3, A4-T1 | M3 | Blocked |
| A5-T2 | Image import | Agent 5 | A2-T3, A3-T4 | M3 | Blocked |
| A5-T3 | PDF import (`curriculum/pdf-page`) | Agent 5 | A2-T3, A3-T4 | M3 | Blocked |
| A3-T6 | Board revisions and duplicate | Agent 3 | A3-T3 | M3 | Blocked |
| A4-T3 | Function graph custom element | Agent 4 | A2-T3 | M3 | Blocked |
| A4-T4 | 3D model viewer (Three.js, GLB assets) | Agent 4 | A2-T3, A3-T4 | M3 | Blocked |
| A3-T7 | AI backend module (provider port, SSE, quotas) | Agent 3 | A6-T1 approved, ADR-009 | M4 | Blocked |
| A6-T3 | Proposal preview and apply (ghost layer, one undo step) | Agent 6 | A2-T3, A6-T2 | M4 | Blocked |
| A6-T4 | AI end-to-end integration and E2E with a test-profile provider stub | Agent 6 + Agent 3 | A3-T7, A6-T3 | M4 | Blocked |
| A3-T8 | Board thumbnails | Agent 3 | A3-T4 | M5 | Blocked |
| A4-T5 | Math/LaTeX element | Agent 4 | A2-T3 | M5 | Blocked |
| AR-T3 | Cross-module integration E2E suite (full lesson flow) | Architect + all | M3 | M5 | Blocked |
| AR-T4 | Performance budgets in CI (bundle size, canvas benchmark) | Architect + Agents 1 and 2 | A2-T2 | M5 | Blocked |
| AR-T5 | Security review (authz matrix, upload fuzzing, XSS, dependency audit) and accessibility audit | Architect | M4 | M5 | Blocked |

## Delivery waves

A wave starts when its entry condition is on `main`. Within a wave, agents work in parallel in their own worktrees.

| Wave | Entry condition | Tasks |
|---|---|---|
| **Wave 1** (started 2026-11-21) | Architecture approved | A1-T1, A3-T1, A6-T1 |
| **Wave 2**: independent package scaffolding | A1-T1 merged to `main` | A2-T1 (spike), A4-T6 + A4-T1 geometry core and catalogue, A5-T0, A6-T0, A1-T2 |
| **Wave 3** | A1-T2 and A3-T1 merged | A1-T5, A3-T2, A4-T1 timer widget, A4-T6 widgets, A6-T2 (disabled-state panel) |
| Wave 4+ | Per the dependency column above | Remaining backlog in priority order |

## Coordination protocol

1. **Spec first.** An agent starts a task only when it has a task section in its `agent-N-*.md` file with scope and acceptance criteria. If something is ambiguous, the agent asks the Architect rather than guessing.
2. **Own paths only.** Agents work only in their worktree and their owned paths. Shared dependency or root configuration changes go through Agent 1 and the Architect, as a change request.
3. **Tests.** All meaningful functionality has tests. Spike code is the only exception, and it must be reproducible.
4. **Completion report.** Before requesting review, the agent writes a report in its PR description (or in `docs/modules/<area>/reports/<task-id>.md` when there is no PR yet) with:
   - the task ID and a summary of what changed
   - each acceptance criterion with evidence (command and output, or test name)
   - the commands to run, build and test
   - files changed outside owned paths (should be none) and any change requests raised
   - known gaps, stubs and follow-ups, stated plainly
5. **Review and integration.** The Architect reviews independently, runs the checks, and merges to `main` only when they pass and `main` still starts. Agents then rebase.
6. **Contracts.** No contract changes without an approved `contract-change`. Draft types for unapproved contracts stay package-local and are marked as drafts.

## Open decisions

| Item | Decision needed | Owner | When |
|---|---|---|---|
| ADR-004 | Confirm PixiJS, or switch to Konva | Architect, with the A2-T1 evidence | End of A2-T1 |
| ADR-009 | AI provider and model | Architect, with the A6-T1 recommendation | Before A3-T7 |
| Proposed `customType`s | function-graph, model-3d, math data schemas | Architect, from the A4-T1 catalogue | During A4-T1 |
| Product name | The initial commit says "PrinceBoard"; the docs use "Chalk-and-Talk Canvas" | Product owner | Before A1-T2 (branding) |
| Textbook metadata source | Which verified, authorised source supplies textbook catalogue records, under what licence, and whether it needs a backend API contract | Product owner + Architect | Before A5-T0 ships any records (A5-T0 itself ships none) |
