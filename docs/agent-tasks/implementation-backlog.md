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
| AR-T0 | Engineering foundation docs (this initialisation) | Architect | — | M0 | In review |
| **A1-T1** | Frontend workspace scaffold, lint boundaries, test harness | Agent 1 | — | M0 | **Ready** |
| **A3-T1** | Backend scaffold, Modulith, Flyway, docker-compose, capabilities | Agent 3 | — | M0 | **Ready** |
| **A6-T1** | AI contract proposal and provider recommendation (docs) | Agent 6 | — | M4 (started early) | **Ready** |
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

## What can start now, in parallel

1. **Agent 1: A1-T1.** Everything frontend unblocks from here.
2. **Agent 3: A3-T1, then A3-T2.**
3. **Agent 6: A6-T1.** This is documentation only, and gives the AI contract a long lead time.
4. **Agents 2, 4 and 5:** read the contracts and prepare.
   - Agent 2 can draft the spike plan in `docs/modules/canvas-engine/`.
   - Agent 4 can draft the catalogue.
   - Agent 5 can review curriculum contract §7 and raise change requests.
   - All three start coding once A1-T1 merges.

## Open decisions

| Item | Decision needed | Owner | When |
|---|---|---|---|
| ADR-004 | Confirm PixiJS, or switch to Konva | Architect, with the A2-T1 evidence | End of A2-T1 |
| ADR-009 | AI provider and model | Architect, with the A6-T1 recommendation | Before A3-T7 |
| Proposed `customType`s | function-graph, model-3d, math data schemas | Architect, from the A4-T1 catalogue | During A4-T1 |
| Product name | The initial commit says "PrinceBoard"; the docs use "Chalk-and-Talk Canvas" | Product owner | Before A1-T2 (branding) |
