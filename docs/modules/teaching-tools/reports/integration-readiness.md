# Integration-readiness report: @cat/teaching-tools

Date: 2026-11-22. Branch: `agent-4/teaching-tools` (uncommitted). It follows `stabilization.md` and the Lead Architect's decisions of 2026-11-22.

## 1. Decisions recorded

| Decision | Recorded in |
|---|---|
| Geometry ownership split; vector maths in `@cat/canvas-engine`, not `@cat/contracts` | **ADR-012** (system-architecture §8); module-boundaries **§1.1**; an A2-T3 scope line in `agent-2-canvas-engine.md`; CR-002 and CR-003 marked Approved |
| Mathematical direction is left to right in every locale | **ADR-013**; module-boundaries §1.1; accessibility R4 |
| Escape closes the panel and never clears; clearing only through AC/C; Backspace removes the previous input | **ADR-014**; accessibility K-table and F3; new cases A11Y-CALC-07 and A11Y-CALC-08 |
| Number-line format: configuration only, plugin mechanism, no new top-level element | CR-004 decision notes; `proposals/number-line-custom-element.md` |
| Catalogue needs Architect approval; tools stay engine-only | catalogue.md status (still **Draft, not approved**); `catalogue.test.ts` guard |

The architecture-doc edits were made by Agent 4 **on the Lead Architect's explicit instruction**, and each entry is marked that way. They should be reviewed in the PR as Architect-owned changes.

## 2. Implementation reconciled

| Change | Detail |
|---|---|
| Generic geometry moved out of the public API | Vector helpers and generic primitives (line and segment intersection, projections, distances, polygon area and perimeter, angle normalisers and converters) moved to package-private `src/transitional/`. Only the `Vec2` and `Line` *types* remain exported. `public-api.test.ts` asserts that 30 engine-owned names are absent and 27 teaching-owned functions are present. The hand-off spec for Agent 2 is `geometry-handoff.md`. |
| Teaching constructions kept | Bisectors, perpendiculars, circle intersections, SSS triangle, circumcircle, incircle, regular polygons, triangle angles, and all instruments. |
| ADR-014 keyboard | Escape is unmapped in both calculators and `Delete` → CE was removed. `isPanelDismissKey()` was added for the panel. Tests show Escape cannot alter a calculation. |
| ADR-013 | Tests show number-line offsets, ticks and jumps increase left to right. The data format has no direction field and rejects one. |
| CR-004 draft | `src/number-line/element-data.draft.ts` (validator, default, config derivation) with 27 tests. It is not exported. |

## 3. Verification

From `frontend/packages/teaching-tools`:
- `npx vitest run`: **13 files, 490 tests, all passing**.
- `npx tsc --noEmit -p tsconfig.json --noUnusedLocals`: clean.
- **Not yet verified:** the canonical workspace build, lint and boundary rules, and tests under jsdom. Those need A1-T1 (see the checklist in `workspace-integration.md`).

## 4. Readiness by integration step

| Step | Ready? | Waiting on |
|---|---|---|
| Move into the canonical workspace | **Ready.** The checklist is written; there are no cross-package imports. | A1-T1 merged; CR-001 confirmed by Agent 1 |
| Calculator, timer and stopwatch widgets (Wave 3) | Engine ready; accessibility spec and test IDs ready | A1-T2 (`@cat/ui`, including an Escape-aware panel primitive, CR-001 (5)); Architect approval of the catalogue |
| Adopt the engine's generic geometry | Hand-off spec ready; adoption is five mechanical steps | A2-T3 export approved |
| Ruler, protractor, compass and divider on the canvas (A4-T2) | Engine and gesture logic ready | Approved A2-T3 plugin API; a backlog task for the divider (CR-003 d) |
| Number-line element | Proposal and draft validator ready | CR-004 approval and schema §4.7 `contract-change`; backlog task (CR-003 d); A2-T3 |

Every tool remains `engine-only` or `planned`.

## 5. Open items

- **CR-001** (Agent 1): versions, skeleton merge, axe helper, Escape-aware panel primitive.
- **CR-003 (d)** (Architect): backlog tasks for the divider UI and the number-line element.
- **CR-004** (Architect): review the number-line proposal.
- **Catalogue approval** (Architect).
- **For confirmation:** `Delete` → CE was removed under "clearing uses explicit AC/C controls". If Delete counts as an explicit control, it is a one-line restore.

## 6. Files outside owned paths

All of these were edited on the Architect's instruction:
- `docs/architecture/system-architecture.md` (ADR-012 to ADR-014)
- `docs/architecture/module-boundaries.md` (§1.1)
- `docs/agent-tasks/agent-2-canvas-engine.md` (one A2-T3 scope line)
- `docs/agent-tasks/change-requests.md`
