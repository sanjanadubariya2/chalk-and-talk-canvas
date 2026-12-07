# Implementation Backlog

Owner: Lead Architect · Last updated: 2026-11-22 (prototype decisions integrated; product-owner amendments of 2026-11-22)
Status values: `Ready` (dependencies met), `Blocked`, `In progress`, `In review`, `Done`, `Outstanding` (needs something outside the team, such as hardware)
Product scope: `../architecture/master-product-definition.md`. Task details: the `agent-N-*.md` files. Every task follows the CLAUDE.md Definition of Done.

**Evidence rule.** "Done" means merged to `main` with CI green and the acceptance criteria demonstrated. Results an agent reports from its own worktree or a scratchpad are recorded as *agent-reported*, and they do not count as done. A feature that exists only in the prototype, or only as UI, is not done.

## Milestones

| Milestone | Goal | Exit criteria |
|---|---|---|
| **M0: Foundations** | Both apps scaffolded and merged, CI green, contracts machine-readable | A1-T1, A3-T1, AR-T1, AR-T2 done. `main` builds and starts. |
| **M1: Usable shell** | Real auth and board CRUD in the prototype layout | A1-T2, A1-T5, A1-T6, A1-T3, A3-T2, A3-T3 done. E2E S1 (sign-up to board list) passes. |
| **M2: Core workflow** | Draw, save, leave, return, recover | ADR-004 decided. A2-T2, A2-T4, A1-T4 done. E2E S1, S3, S4 pass. |
| **M3: Teaching, sharing, visibility** | Plugin API, instruments, Type 1 solids, PDF and image import, sharing, Improve visibility | A2-T3, A2-T5, A1-T11, A3-T4, A3-T9, A1-T7, A4-T2, A4-T7, A5-T2, A5-T3 done. E2E S2, S5, S7 pass. |
| **M4: AI Copilot** | Real Copilot in the existing tab | ADR-009 decided after A6-T5. A3-T7, A6-T2, A6-T3, A6-T4 done. E2E S6 passes. |
| **M5: Hardening and readiness** | Type 2 and Type 3 3D, security, accessibility, performance, real-device validation | A4-T4, A4-T8, AR-T3, AR-T4, AR-T5 done. **A1-T9 passed on physical IFP hardware.** E2E S8 passes. |

## Backlog

### Architect

| ID | Title | Depends on | Phase | Status |
|---|---|---|---|---|
| AR-T0 | Engineering foundation docs | — | 0 | Done |
| AR-T6 | Master Product Definition, ADR-015 to ADR-024, prototype decisions | — | 0 | Done (2026-11-22) |
| AR-T7 | Sharing API contract and database design (`sharing.md`, DB §3.2.1) | — | 0 | Done (2026-11-22) |
| AR-T8 | Change-request consolidation | — | 0 | Done (2026-11-22) |
| AR-T1 | CI: frontend install, lint, typecheck, test, build, e2e; backend test; OpenAPI freshness; secret scan | A1-T1, A3-T1 | 1 | **Done** (merged 2026-12-06, `.github/workflows/ci.yml`, PR #1 green) |
| AR-T2 | `@cat/contracts` canvas types and Zod schemas, `canvas-document.schema.json` with `$defs/Element`, plus approved schema changes (CR-A1-4, CR-A1-5, CR-A2-2, CR-A3-5) | A1-T1 | 1 | **Done** (merged 2026-12-06, PR #2 green) |
| AR-T10 | Approve the AI contract (revision 3 plus CR-A6-6 and CR-A6-7) and merge it into API §8; API §1 and DB §3.5 follow-ups | Agent 3 confirmation | 1 | **Done** (PR for AR-T10, 2026-12-07: revision 4 binding; no provider chosen) |
| AR-T11 | Speech audio-processing, retention and privacy assessment, for product-owner approval (ADR-024) | — | 3 | Ready |
| AR-T9 | E2E acceptance suite S1 to S8 in CI | Per scenario | 2 to 5 | Blocked |
| AR-T3 | Cross-module integration E2E (full lesson flow) | M3 | 5 | Blocked |
| AR-T4 | Performance budgets in CI | A2-T2 | 5 | Blocked |
| AR-T5 | Security review (authorisation matrix including sharing, upload fuzzing, XSS, dependency audit) and accessibility audit | M4 | 5 | Blocked |

### Agent 1: shell, design system, API client

| ID | Title | Depends on | Phase | Status |
|---|---|---|---|---|
| A1-T1 | Workspace scaffold, lint boundaries, test harness | — | 1 | **Done** (merged 2026-12-06, `c1ab87f`) |
| A1-T2 | Design system (revised): ADR-015 typography, light/dark/auto, three surfaces, ink palette and visibility mapping data, handwriting font registry | A1-T1 | 1 | **Done** (merged) |
| A1-T12 | Prototype-boundary lint rule (no imports from `prototype/`) and the CR-A2-3 spike ignore | A1-T1 | 1 | **Done** (merged) |
| A1-T5 | Routing, providers, `apiFetch` (CSRF, problem+json with CC-2 members, `CSRF_INVALID` retry), slot and tab registries, `FeaturesProvider` | A1-T1, A1-T2 | 2 | **Done** (PR #18) |
| A1-T6 | Production shell in the prototype layout (dock, trays, command bar, top and bottom bars, sidebar tabs, tool windows, IFP density) | A1-T5 | 2 | **Done** (PR #32) |
| A1-T3 | Auth pages, protected routes, OpenAPI types | A1-T5, A3-T2 | 2 | **Done** (PR #38, verified against the real backend 2026-12-07) |
| A1-T4 | Board list and board page: lazy canvas, HTTP persistence adapter, save-status UI, recovery prompt, conflict dialog, unload warning | A1-T3, A3-T3, A2-T2, A2-T4 | 2 | In progress (agent-1/a1-t4-board-page) |
| A1-T7 | Share dialog and read-only viewer route `/s/{token}` with Copy to my boards | A1-T4, A3-T9 (builds against `sharing.md` before A3-T9 lands) | 3 | Blocked |
| A1-T8 | Copilot tab host and context wiring (flush before send, placement) | A1-T6, A2-T4 | 3 | Blocked |
| A1-T10 | External-service launchers with ADR-021 labels; command registry (no speech) | A1-T6 | 3 | In progress (Agent 1) |
| A1-T11 | Improve visibility UI (prompt, preview, confirm, cancel) | A2-T5, A1-T2 | 3 | Blocked |
| A1-T13 | Speech features (dictation, captions, voice commands) behind the `speech` flag, off by default | A1-T10; enabling needs AR-T11 approved | 4 | Blocked |
| A1-T17 | **Device layout support (ADR-025):** a responsive shell for laptops, tablets (both orientations), panels at 1080p and 4K, and phones (reduced layout); `pointer: coarse` handling; a UI size setting; 44 px touch targets; no hover-only actions; and a Playwright viewport and touch-emulation matrix in CI (1366×768, 1920×1080, 2560×1440, 3840×2160, 1920×1080 at DPR 2, 1024×768 and 768×1024 touch, 390×844 touch). Emulation results are labelled as emulation. | A1-T5, A1-T6 | 3 | Blocked (Phase 2) |
| A1-T9 | **Real interactive flat-panel validation** | A1-T6, A1-T4, A2-T2; **physical IFP hardware** | 3 to 5 | **Outstanding: hardware** |

### Agent 2: canvas engine

| ID | Title | Depends on | Phase | Status |
|---|---|---|---|---|
| A2-T1 | Renderer spike, PixiJS vs Konva, including a low-end or IFP-class device | A1-T1 | 1 | **D1 done** (2026-12-06; PixiJS recommended, see system-architecture §9.4). D2, memory and real-pen latency outstanding: no hardware. |
| A2-core | Merge the renderer-independent core (CR-A2-1) | A1-T1, AR-T2 types | 1 | In review (committed `f99480a`) |
| A2-T2 | Renderer behind the `Renderer` interface, `<CanvasView>`, React binding. Acceptance includes: the ADR-004 conditions (a dedicated live-ink layer, latency ≤ the Konva spike figure; zoom-aware text, crisp at 400 %); **ADR-025 input and resolution** (mouse, touch and pen via Pointer Events, pen pressure, two-finger pan and pinch zoom, palm rejection, `ResizeObserver` resize, DPR changes, a capped backing resolution on 4K); and spike rows re-measured at 1920×1080 and 3840×2160 | A2-core merged; ADR-004 recommendation (§9.4) | 2 | **Done** (PRs #4, #12, #20) |
| A2-T4 | Persistence adapter interface, autosave, save-status model, `412` handling, IndexedDB recovery, migrations on load | A2-core, A3-T3 | 2 | **Done** (PR #14) |
| A2-T3 | Core tools and plugin API: `RenderContext` drawing (dashed lines), world-space DOM/WebGL overlay host, CR-A6-3 requirements. Also: touch-sized selection handles (ADR-025, 44 px hit area), the text-editor overlay, and `group` re-keying members contiguously at the top-most member's position, so no non-member paints between members (CR-A2-5 follow-up) | A2-T2 | 3 | In progress: plugin API merged (#25, #26, #29); applyOperations, previewOperations and overlays next |
| A2-T5 | Background change and Improve visibility command (plan, preview overlay, one transaction) | A2-T2, A1-T2 mapping data | 3 | Blocked |
| A2-T6 | Text rendering for `cursive` and `handwritingStyle`, plus the new core shape kinds | A2-T2, AR-T2 | 3 | Blocked |

### Agent 3: backend

| ID | Title | Depends on | Phase | Status |
|---|---|---|---|---|
| A3-T1 | Backend scaffold, Modulith, Flyway, compose (Silo), security baseline, capabilities | — | 1 | **Done** |
| A3-T2 | Identity and auth | A3-T1 | 1 | **Done** |
| A3-T3 | Boards and document persistence, CAS, validation, `BoardDocumentQuery` | A3-T2 (AR-T2 for full validation) | 1 | **Done** (A3-T3b schema validation: PR #16) |
| A3-T4 | Assets: upload, validation, storage port, streaming; non-unique `storage_key` | A3-T2 | 3 | **Done** (PRs #22, #24) |
| A3-T9 | Sharing backend (`sharing.md`): links, scoped viewer, scoped assets, Copy board | A3-T3, A3-T4 | 3 | **Done** (PR #31) |
| A3-T6 | Revisions and duplicate | A3-T3 | 3 | **Done** (PR #28) |
| A3-T5 | Curriculum API | A3-T3 | 4 | Queued after hardening (#35) and CR-A1-9 |
| A3-T7 | AI backend (provider-independent port, SSE, quotas, DELETE, test stub) | AR-T10; provider choice for production only | 4 | Blocked |
| A3-T8 | Board thumbnails | A3-T4 | 5 | Blocked |

### Agent 4: teaching tools

| ID | Title | Depends on | Phase | Status |
|---|---|---|---|---|
| A4-T1, A4-T6 engines | Catalogue, geometry core, calculator engines | A1-T1 | 1 | **Done** (merged) |
| A4-T6 widgets, A4-T1 timer | Calculator, scientific calculator, timer and stopwatch widgets | A1-T2, A1-T6 | 3 | Blocked |
| A4-T2 | Ruler, protractor, set square, compass (overlays and tools) | A2-T3 | 3 | Blocked |
| A4-T7 | **Type 1:** `teaching-tools/solid` element (2D drawings of solids, hidden edges dashed; nets) | A2-T3, AR-T2 | 3 | **Done** (PR #36) |
| A4-T10 | Insert-format builders (table, mind map, tree, timeline, templates) as ordinary elements | A2-T3 | 3 | In review (PR #39) |
| A4-T4 | **Type 2:** `teaching-tools/model-3d` interactive objects (solids explorer, molecules, planets, globe) | A2-T3 overlay host, A3-T4 for uploads | 5 | Blocked |
| A4-T8 | **Type 3:** simulations (pendulum, projectile) | A1-T6 tool windows | 4 | Blocked |
| A4-T9 | Screen recording, document camera, classroom widgets | A1-T6 | 4 | Blocked |
| A4-T3 | Function graph element | A2-T3 | 4 | Blocked |
| A4-T5 | Math/LaTeX element | A2-T3 | 5 | Blocked |

### Agent 5: curriculum and documents

| ID | Title | Depends on | Phase | Status |
|---|---|---|---|---|
| A5-T0 | Curriculum foundations (logic only; no records) | A1-T1 | 1 | **Done** (merged) |
| A5-T3 | PDF import (`curriculum/pdf-page`) | A2-T3, A3-T4 | 3 | In review (PR #37) |
| A5-T2 | Image import | A2-T3, A3-T4 | 3 | In review (PR #40) |
| A5-T1 | Curriculum module UI | A1-T3, A3-T5 | 4 | Blocked |

### Agent 6: AI Copilot

| ID | Title | Depends on | Phase | Status |
|---|---|---|---|---|
| A6-T1 | AI contract (revision 3) | — | 0 | In review (AR-T10) |
| A6-T0 | AI package foundations | A1-T1 | 1 | **Done** (merged) |
| A6-T5 | **Provider comparison** (cost, latency, structured-output reliability, availability, privacy); no recommendation before it | — | 2 | In progress (Agent 6) |
| A6-T2 | Panel in the prototype's Copilot tab, built on `@cat/ui`, with the honest unavailable state | A1-T2, A1-T8 | 3 | Blocked |
| A6-T3 | Proposal preview and apply through the plugin API (one undo step) | A2-T3, A6-T2 | 4 | Blocked |
| A6-T4 | End-to-end integration and E2E against the test-profile stub | A3-T7, A6-T3 | 4 | Blocked |

## Tasks added 2026-12-06 (Prototype (4) audit and A1-T6 catalogue)

These rows come from the Prototype (4) reconciliation (§3) and from assigning the 51 catalogue entries A1-T6 left as `unassigned`. Tasks marked **D1** are inside the open product decision on the 2026-12-06 additions: they stay "Not available yet" in the catalogue until the product owner decides their v1 scope. Entries marked (d) stay **Deferred** (not in v1).

| ID | Task | Depends on | Phase | Status |
|---|---|---|---|---|
| AR-T12 | **Board-file format contract:** `.board.json` = `{ format: "cat-board", formatVersion: 1, document: CanvasDocument v1, assets?: manifest }`. Import validates, assigns new board, page and element IDs and enforces limits. | AR-T2 | 3 | **Done** (2026-12-07: `board-file-format.md`, `BoardFileSchema` and `parseBoardFile` in `@cat/contracts`) |
| A2-T7 | Engine export and import: PNG and SVG rendering export; board-file serialise and validate | A2-T3, AR-T12 | 3 | Ready after A2-T3 (contract AR-T12 approved; CR-AR-5) |
| A1-T14 | Page management bar, teach/presentation mode (present, replay), find on board, split view, print or save as PDF, File menu (open/save board file, export image) | A1-T6, A2-T7 | 3 | Blocked |
| A1-T18 | Appearance and access settings: ink-aware palette, low-power mode, easy-read, high contrast, reduced motion (ADR-025, WCAG 2.2 AA) | A1-T6, A1-T2 | 3 | Blocked |
| A2-T8 | Ink behaviours (**D1**): marker, fading ink (never persisted), two-colour pen, palm eraser, snap to grid | A2-T3 | 4 | Blocked: D1 |
| A4-T11 | Generative and classroom teaching tools (**D1** for the 2026-12-06 additions): number line, solver, fractions, units, statistics, hundred square, clock, practice generator, prime factors, sequences, probability tree, written methods, triangle, mensuration, coordinates, periodic table, solar system, molar mass, lab equipment, equation balancer, atoms and electrons, world map, world clock | A2-T3; D1 for the additions | 4 | Blocked |
| A1-T15 | Internationalisation framework and the approved v1 languages, with native-speaker review | D2 | 5 | Blocked: D2 |
| A1-T16 | Correct the stale statements S1–S8 in Agent 1's design docs and prototype notes (documentation only, no prototype redesign) | — | 3 | In review (PR #42) |

### Catalogue ownership (the 51 entries A1-T6 left `unassigned`)

| Catalogue entries | Owner task |
|---|---|
| Draw: `find`; Live lesson: `present`, `replay`; Pages: `split`; Share: `export-pdf` | A1-T14 |
| Share: `export-image`, `board-file` | A2-T7 (engine) + A1-T14 (menu) + AR-T12 (format) |
| Text: `note` (sticky note) | A2-T6 |
| Pages: `snap` | A2-T8 (D1) |
| Draw: `smart-shapes` (d), `handwriting-recognition` (d), `partial-erase` (d); Shapes: `custom-shapes` (d), `hand-drawn` (d) | Deferred (owner when un-deferred: Agent 2) |
| Insert: `media-file`; Live lesson: `screen-capture` | A4-T9 |
| Maths, Geometry, Science (except `simulations`) and Geography entries listed in A4-T11 | A4-T11 |
| Science: `simulations` (d) | A4-T8 (Deferred in the catalogue until A4-T8) |
| Appearance and access: `ink-aware`, `low-power`, `easy-read`, `high-contrast`, `reduce-motion` | A1-T18 |
| Insert: `office-files` (d); Media: `web-page` (d); Classroom: `attendance` (d), `student-devices` (d); Live lesson: `remote` (d); Pages: `custom-surface` (d) | Deferred, not in v1 |

## Implementation sequence

**Authorisation (product owner, 2026-12-06): Phases 2 to 5 are approved** ("finish all the phases"). Each phase still starts only when its entry condition is on `main`, and every merge still needs CI and Architect verification. Open decisions stay open and gate only the tasks that depend on them: ADR-009 provider selection and credentials (A3-T7, A6-T3, A6-T4), D1 scope of the 2026-12-06 additions, D2 interface languages and reviewers (A1-T15), AR-T11 speech privacy assessment (A1-T13 stays flag-off), and physical IFP hardware (A1-T9).

Phases start when their entry condition is on `main`. Inside a phase, tasks without mutual dependencies run in parallel.

| Phase | Entry condition | Work (parallel groups separated by ·) |
|---|---|---|
| **0. Decisions and contracts** | Plan approved (2026-11-22) | AR-T6, AR-T7, AR-T8 (done) · AR-T10 · A6-T5 · AR-T11 |
| **1. Foundations merged** | Phase 0 docs on `main` | A3-T1 → A3-T2 → A3-T3 (in order) · A1-T1 → AR-T1, AR-T2, A1-T12 · then A2-core, A6-T0, A5-T0, A4 engines (each rebased and aligned) · A1-T2 · A2-T1 measurements |
| **2. Core workflow** | M0 done, ADR-004 decided for A2-T2 | A1-T5 → A1-T6 → A1-T3 · A2-T2 → A2-T4 → A1-T4 |
| **3. Teaching, sharing, visibility** | M2 done | A2-T3 (gates A4-T2, A4-T7, A4-T10, A5-T2, A5-T3) · A3-T4 → A3-T9 with A1-T7 · A2-T5 → A1-T11 · A2-T6 · A1-T8 → A6-T2 · A1-T10 · first A1-T9 round if hardware is available |
| **4. AI and science tools** | M3 done; AR-T10 approved | A3-T7 → A6-T3 → A6-T4 · A4-T8 · A4-T9 · A4-T3 · A1-T13 (flag off) · A3-T5 → A5-T1 |
| **5. Hardening and readiness** | M4 done | A4-T4 · A4-T5 · AR-T3, AR-T4, AR-T5 · **A1-T9 final round on hardware** |

Contracts come before parallel work: AR-T7 (done) lets A3-T9 and A1-T7 run in parallel; AR-T2 gates every schema-dependent task; A2-T3's plugin API must be approved before Agents 4, 5 and 6 build on it.

## End-to-end acceptance scenarios (AR-T9)

| # | Scenario | Pass criteria |
|---|---|---|
| S1 | Sign up, create a board, draw with pen and highlighter, add text and shapes | Everything renders through the real engine; undo and redo restore the exact document |
| S2 | Change the background Paper → Chalkboard with existing ink | Existing colours are unchanged. Improve visibility shows a preview; Cancel changes nothing; Apply recolours only low-contrast content in one undo step; Undo restores the originals. |
| S3 | Draw, leave the app, sign in again later, reopen | The document equals the last saved revision. Save status showed `saving` then `saved`. |
| S4 | Kill the tab mid-edit and reopen; edit the same board in two tabs | Recovery is offered and loses at most 5 s. A `412` shows the conflict dialog; the server copy is never overwritten. |
| S5 | Create a view link, open it signed out, try to reach another board's asset, copy the board as another teacher, revoke the link | Read-only view with the referenced assets; other assets return `404`; the copy is independent; after revoking, the link returns `404` immediately; no owner identity in responses |
| S6 | Copilot in the existing tab: worked example → preview → reject → accept → undo; and with AI disabled | Nothing changes before Accept; Accept is one undo step; disabled shows the honest unavailable state; the tab position matches the prototype |
| S7 | YouTube, search, translate, meeting link, offline | Labels match ADR-021; "opens in a new tab" features open a new tab; offline states are honest |
| S8 | IFP at 1920×1080 and 3840×2160, pen and finger | Pen draws while a finger pans; targets ≥ 48 CSS px; sidebar and bottom actions reachable; split screen usable; ≥ 45 fps. **Passes only on physical hardware (A1-T9).** |

## Risk and dependency register

| # | Risk or blocker | Effect | Mitigation | Owner |
|---|---|---|---|---|
| R1 | No low-end or IFP device available | ADR-004 evidence and S8 incomplete; no production-readiness claim | Continue development; keep A1-T9 Outstanding; get hardware before M5 | Product owner |
| R2 | Sharing is the first exception to owner-only authorisation | Data exposure | Scoped viewer endpoints, asset reference check, hashed tokens, AR-T5 sharing matrix | Agent 3, Architect |
| R3 | IFPs often run Android browsers with weak GPUs | Renderer may underperform in classrooms | Make an IFP-class browser the D2 spike device | Agent 2 |
| R4 | Most frontend work is uncommitted | Loss of work; unverifiable claims | Agents 1, 4 and 5 commit to their branches before phase 1 integration | Agents 1, 4, 5 |
| R5 | Package-local toolchains and lockfiles | Results not reproducible in the workspace | Align before merge; canonical CI only | Agents 2, 4, 5, 6 |
| R6 | Agent edits to Architect-owned files; duplicate CR numbering | Merge conflicts and decisions that were never made | CR-AR-1 revert; drop worktree copies of the CR log | Agent 4, Agents 3 to 5 |
| R7 | Speech sends audio to browser vendors | Privacy exposure in schools | `speech` flag off; AR-T11 | Agent 1, Architect |
| R8 | AI provider undecided | Production Copilot can only show "unavailable" | Provider-independent build plus the test stub; A6-T5 comparison | Agent 6, product owner |
| R9 | Prototype stand-ins leaking into production | Fake functionality | Lint rule A1-T12; review checklist | Agent 1, Architect |
| R10 | Silo is AGPL-3.0 | Licence exposure if bundled | Local development only (ADR-007) | Agent 3 |
| R11 | The repository was public with all branches pushed before the decision | Code and author email were exposed for a period | Set to private on 2026-11-22; no forks; secret scan clean; never made public without approval | Product owner, Architect |
| R12 | Copy board shares stored objects between owners | An asset deleted by one owner breaks the other | Non-unique `storage_key`; delete the object only when unreferenced (DB §3.3) | Agent 3 |

## Coordination protocol

1. **Spec first.** An agent starts a task only when its `agent-N-*.md` file has scope and acceptance criteria. If anything is ambiguous, ask the Architect.
2. **Own paths only.** No edits to Architect-owned files. Raise change requests in the PR description or in `docs/modules/<area>/change-requests.md`. No new dependency, package-local toolchain or competing implementation without a recorded decision.
3. **Tests.** All meaningful functionality has tests, run in the canonical workspace. Spike code is the only exception, and it must be reproducible.
4. **Completion report.** Before review, write a report (PR description, or `docs/modules/<area>/reports/<task-id>.md`) with: the task ID and summary; each acceptance criterion with evidence; commands; files outside owned paths (should be none); CRs raised; known gaps and stubs. Label every result as agent-reported.
5. **Review and integration.** The Architect reviews independently, runs the checks, and merges to `main` only when they pass and `main` still starts. Agents then rebase. **The repository is private (CR-AR-6). Pushes and PRs go only to the private repository. It is never made public without the product owner's explicit approval.**
6. **Contracts.** No contract changes without an approved `contract-change`. Draft types for unapproved contracts stay package-local and are marked as drafts.
7. **Prototype boundary.** The prototype is reference only (module-boundaries §1.2).

## Open decisions

| Item | Decision needed | Owner |
|---|---|---|
| ADR-004 | PixiJS or Konva, with low-end or IFP evidence | Architect, from A2-T1 |
| ADR-009 | Provider and model, after A6-T5 | Product owner and Architect |
| ADR-024 | Approve the speech assessment (AR-T11) | Product owner |
