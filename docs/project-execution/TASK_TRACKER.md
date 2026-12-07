# Task tracker

Owner: Lead Architect. Last updated: 2026-12-07. Task definitions and acceptance criteria are in [implementation-backlog.md](../agent-tasks/implementation-backlog.md) and the `agent-N-*.md` task files; this file tracks status and evidence only.

Status values: **Done** (merged to `main`, CI-verified unless noted), **PR** (open; evidence is agent-reported until CI passes), **Active** (being implemented), **Blocked** (named dependency), **Not started**. PR heads are as of 2026-12-07; check `gh pr view N` for the current head.

## Architect

| ID | Item | Status | Evidence / remaining |
|---|---|---|---|
| AR-T0, T6, T7, T8 | Foundations, MPD, sharing contract, CR consolidation | Done | Docs on `main` |
| AR-T1 | CI | Done | #1; pre-pull #86; self-hosted runner and change detection #90 |
| AR-T2 | Canvas schema and `@cat/contracts` | Done | #2 |
| AR-T10 | AI contract revision 4 | Done | #44 |
| AR-T11 | Speech privacy assessment | Done (assessment) | #81. Waiting on product-owner choice A/B/C |
| AR-T12 | Board-file format | Done | #48 |
| AR-T9 | S1–S8 E2E in CI | Not started (S1 spec only; backend E2E profile in #130) | #88: S1 locally verified against the real backend (2 passed, 2 fixme). CI does not run real-backend specs yet |
| AR-T3 | Full lesson-flow E2E | Not started | Needs curriculum, import and AI merged |
| AR-T4 | Performance budgets in CI | Not started | Harness and budgets in #118 (20 budgets OK on D1, agent-reported); CI wiring is Architect work after it merges |
| AR-T5 | Security and accessibility review | Not started | After feature merges |
| — | Contract PRs | PR | #91 thumbnail revision 400; #94 CR-A5-12 search (merged); #98 CR batch 4 (merged); #103 CR-A4-7 board overlays (merged); #116 AI contract clarifications (merged); #121 A3-T7 records (merged); #129 AI contract revision 5 (merged); #134 catalogue gap list (merged); #132 operational-readiness decisions (merged) |

## Agent 1 — shell and design system

| ID | Item | Status | Evidence / remaining |
|---|---|---|---|
| A1-T1, T2, T12, T5, T6, T3, T16 | Scaffold, design system, lint rule, routing, shell, auth, doc fixes | Done | #10, #13, #18, #32, #38, #42 |
| A1-T4 | Board list and page | Done | #53, #55 |
| A1-T18 | Appearance and access settings | Done | #54 |
| A1-T15 | i18n | Part 1 done | #59 framework and English. Languages blocked on D2 |
| A1-T10 | External services, command registry | Done | #49 (77fa28b) |
| A1-T11 | Improve visibility UI | PR | #96 (stacked on #95); agent-reported E2E pass |
| — | Core board tools | PR | #95; agent-reported E2E pass; fixed a tray-over-canvas defect |
| A1-T7 | Share dialog and viewer | PR | #46; agent-reported S5 real-backend E2E 2 passed |
| — | Curriculum wiring (CR-A5-8/9/10) | PR | #89 |
| — | Font resolver | PR (draft) | #102 |
| — | Test time limits (flake fix) | Done | #110 (179bb0d) |
| — | Insert formats window (8 formats, unflagged) | PR | #115 (stacked on #102); agent-reported E2E pass |
| A1-T8 | Copilot tab host and context wiring | PR | #120 (stacked on #115); agent-reported E2E: AI-off state, no AI requests. Client (`CopilotHost.client` over `createApiClientTransport`) is set after #137 merges; #100 merged |
| A1-T14 | Pages bar, present mode, find, print, File menu | PR | #125 pages, #126 Teach, #128 Find (stacked chain; agent-reported E2E pass). #139 replay (display filter only, nothing persisted) and File menu (print/save as PDF, PNG/SVG, board files) from `main`: agent-reported 289 unit tests, 32 real-backend E2E (5 new), initial JS 226.8 kB. Gaps: uses the first page until #125; print is raster |
| A1-T17 | Device layouts (ADR-025) | PR | #123: 8 emulation projects (device spec only, about 1.5 min), @cat/ui 44 px coarse minimum, hover-only check, phone pen/pan/pinch E2E. Emulation only; hardware is A1-T9 |
| A1-T13 | Speech | Blocked | Product-owner choice A/B/C |
| A1-T9 | Real IFP validation | Blocked | **Hardware** |
| — | CR-A5-11 board import and board plugin registry | PR | #133 (stacked on #125); picture import works; pdfImport off |
| Pending CRs | CR-A4-7 overlays, CR-A4-8, CR-A4-9, CR-A4-10, CR-A5-13 | Not started | Queued after the PRs above |

## Agent 2 — canvas engine

| ID | Item | Status | Evidence / remaining |
|---|---|---|---|
| A2-T2 | PixiJS renderer | Done | #3, #4, #12, #20. Fix #114: 10k elements 25.1 → 79.6 fps on D1, 0-pixel fidelity diff. Fix #122: command p95 13.4 → 7.8 ms at 10k (target ≤ 10 ms). Fix #127: 60 Hz frames over 33 ms 10–12 → 0 (agent-reported) |
| A2-T3 | Core tools and plugin API | Done | #25, #26, #29, #51, #61, #62, #78 |
| A2-T4 | Persistence adapter | Done | #14 |
| A2-T5 | Improve visibility command | Done | #65 |
| A2-T6 | Cursive and handwriting text | Done | #68 |
| A2-T7 | PNG/SVG export, board-file import/export | Done | #71 (0732fe4). Display filter CR-A1-10 #136 (c106f04). Export snapshots in harness #118 |
| A2-T1 | Renderer spike | D1 done | D2, memory and real-pen latency need **hardware** |
| A2-T8 | Ink behaviours | Blocked | D1 |
| — | Label text colour on fills (WCAG rule, from #124 review) | PR | #131 (retargeted to `main` after #71); captures committed |

## Agent 3 — backend and database

| ID | Item | Status | Evidence / remaining |
|---|---|---|---|
| A3-T1, T2, T3 (+T3b), T4, T6, T9 | Scaffold, auth, boards, assets, revisions, sharing | Done | #16, #22, #24, #28, #31, #35 |
| — | CR-A1-9 | Done | #77 (c7792fe) |
| A3-T5 | Curriculum API (V007) | PR | #84 on `main`; first CI run failed on a Gradle download timeout (runner network), re-run started |
| A3-T8 | Board thumbnails (V008) | PR | Contract #87 done; implementation #99 (stacked on #84) |
| A3-T7 | AI backend (V009), test stub | PR | #113 (stacked on #99); AI off without a provider. Agent 6 contract review fixed in bafb4e8 (agent-reported: 102 + 349 scoped backend tests pass); decisions #116 (merged), records #121. §7 proposals in #124 (stacked on #113); Agent 6 review fixes in ace2676 (agent-reported). Stream fixes 2026-12-07 on #113 (01024c6): flush the servlet response (Spring 7.0.6+ ignores flush on the body stream), stream on an uninterrupted thread, two-part heartbeat so a normal close is noticed within one heartbeat; real-port tests (agent-reported 56/84/86 tests on #113/#124/#130) |
| — | Operational readiness (#132 decisions) | PR | #140 (stacked on #130): image serving the web app, compose example, rate limits, metrics port, Flyway checks, backup/restore (drill restored in 9 s), CSP 0 violations (agent-reported 500 tests). `/actuator/info` not exposed (decided 2026-12-07). Open: CI image build job (Architect), `pixi.js/unsafe-eval` (Agent 2) |

## Agent 4 — teaching tools

| ID | Item | Status | Evidence / remaining |
|---|---|---|---|
| A4-T1/T6 engines | Catalogue, geometry, calculator engines | Done | #7 |
| A4-T7 | Solid element | Done | #36 |
| A4-T10 | Insert-format builders | Done | #39 |
| A4-T6/T1 widgets | Calculators, timer, stopwatch | Done | #50 (fbd98fd) |
| A4-T2 | Ruler, protractor, set square, compass | PR | #82 |
| A4-T3 | Function graph | Done | #52 (2e84a4c); editor #107 open |
| A4-T5 | Math/LaTeX | Done | #60 (8280b32); editor #109 open |
| A4-T4 | Model-3d | PR | Proposal #64 done; implementation #101 |
| A4-T8 | Simulations | PR | #63 |
| A4-T9 | Recording, document camera, classroom widgets | PR | #69, #74; Capture still (screen-capture, V1) stacked on #74 (86c1829, 856 package tests agent-reported); wiring by Agent 1 |
| A4-T11 | Generative and classroom tools | Partly blocked | Number-line #106 (CR-004 approved); the rest blocked on D1 |
| — | InsertOperation type, spotlight and shade | PR | #105, #111 |

## Agent 5 — curriculum and documents

| ID | Item | Status | Evidence / remaining |
|---|---|---|---|
| A5-T0 | Foundations | Done | #9 |
| A5-T1 | Curriculum UI | Done | #56; API limits #104 (after #84) |
| A5-T2 | Image import | Done | #40 |
| A5-T3 | PDF import | Done | #37, #66, #85 |
| — | Board import wiring (CR-A5-11) | Done | #70 (564913f) |
| — | Library tab | Done | #92 (aac6652); reachable in the app after CR-A5-13 (Agent 1, on #133) |
| — | Import an existing asset | Done | #108 (7fd0522); no UI caller yet |
| — | Course-outline E2E | Ready, not run | Branch `agent-5/e2e-curriculum-outline`; needs #84 deployed and #89 |

## Agent 6 — AI assistant

| ID | Item | Status | Evidence / remaining |
|---|---|---|---|
| A6-T0, T1 | Package, contract | Done | #8, #44 |
| A6-T2 | Copilot panel | Done (package side) | #47; shell host is A1-T8 |
| A6-T3 | Proposal preview and apply | Done | #67 |
| A6-T5 | Provider comparison | Done | #83 (ce7dbaf); eval set #97 (5712e09: 150 synthetic case definitions, nothing run). Product owner asked ADR-009 Q1–Q6 on 2026-12-07 |
| A6-T4 | End-to-end against the test stub | PR | #137 (transport, discarded-suggestion note, S6 spec). S6 passes locally against #130 f7b531c with no fixme (agent-reported; every Stop stored CANCELLED). Privacy controls #93, raw stream helper #100, contract revision 5 #129 merged. Needs #113–#130 merged and Agent 1's client wiring for S6 in the app |
