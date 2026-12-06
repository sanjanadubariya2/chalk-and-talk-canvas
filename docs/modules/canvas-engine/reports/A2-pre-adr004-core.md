# Report: Agent 2 renderer-independent core (pre-ADR-004)

Date: 2026-11-22 · Branch: `agent-2/canvas` (based on `9c41339`; not rebased) · Product owner: "accepted in principle" (2026-11-22). The merge exception is requested as **CR-A2-1**.

**Scope boundary.** This covers the renderer-independent core only. ADR-004 stays **Provisional**. There is no renderer, React binding or drawing surface, and no cross-package interface is finalised. No new features are added while the integration gates below are open.

## 1. What the commit contains

The commit contains only `frontend/packages/canvas-engine/**` and `docs/modules/canvas-engine/**`. No Architect-owned or Agent 1 files are touched. The change requests are submitted in `docs/modules/canvas-engine/change-requests.md` for the Architect to copy into the log.

| Path                                                                     | Content                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canvas-engine/src/**`                                                   | Pure-TS core: model (temporary local type copy, validation, serialisation, IDs), geometry and hit-testing, spatial index, fractional order, store and patches, commands, undo/redo and live edits, viewport, input routing, selection, tool state machines, pages. 11 test files. |
| `canvas-engine/spike/**`                                                 | Throwaway A2-T1 benchmark (no `package.json` or lockfile of its own)                                                                                                                                                                                                              |
| `canvas-engine/package.json`, `tsconfig.json`, `README.md`               | Deps `rbush` and `fractional-indexing`; spike devDeps; the tsconfig has no DOM lib                                                                                                                                                                                                |
| `docs/modules/canvas-engine/engine-architecture.md`                      | Architecture and design, plus plugin questions P1–P6 for review                                                                                                                                                                                                                   |
| `docs/modules/canvas-engine/renderer-spike.md`                           | Evaluation, method and measured results (incomplete; gate open)                                                                                                                                                                                                                   |
| `docs/modules/canvas-engine/change-requests.md`                          | CR-A2-1, CR-A2-2, CR-A2-3                                                                                                                                                                                                                                                         |
| `docs/modules/canvas-engine/proposals/cr-a2-2-canonical-canvas-types.md` | Proposed canonical types and the rounding rule                                                                                                                                                                                                                                    |

Toolchain: there is **no package-local lockfile, Vitest config or npm toolchain** in the commit. Dependencies are exact-pinned and resolved by the workspace lockfile after A1-T1.

## 2. Verification

| Check                                                                                                                                | Result                                  | Kind                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit tests (`vitest run src`, Vitest 4.1.12, Node 24.18.1)                                                                           | 11 files, **105 passed**, 0 failed      | **Agent-reported.** Run with a temporary local install that is not committed and was removed afterwards. Vitest defaults were used, and each file declares `@vitest-environment node`. |
| Strict TypeScript (`tsc -p tsconfig.json`, TS 6.0.3; `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, no DOM lib) | exit 0, no diagnostics                  | **Agent-reported**, same temporary install, standalone tsconfig                                                                                                                        |
| Canonical workspace tests (`pnpm test`, jsdom default, workspace setup file)                                                         | **not yet run**                         | Canonical. Needs A1-T1 on `main`.                                                                                                                                                      |
| Canonical typecheck (tsconfig extending `tsconfig.base.json`)                                                                        | **not yet run**                         | Canonical. Needs A1-T1.                                                                                                                                                                |
| Lint and format (`pnpm lint`, including the boundary and deep-import rules)                                                          | **not yet run**                         | Canonical. Needs A1-T1's ESLint and Prettier config.                                                                                                                                   |
| Spike bundle-size script                                                                                                             | runs; Pixi 180.0 kB, Konva 62.2 kB gzip | Agent-reported measurement                                                                                                                                                             |

The tool versions used match A1-T1's pinned root devDependencies (TypeScript 6.0.3, Vitest 4.1.12), but this is still not canonical verification.

## 3. Remaining integration dependencies

| #   | Dependency                                                                                                                                                                                                                     | Owner                          | Blocks                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | -------------------------------------------------------------------- |
| 1   | A1-T1 merged to `main` (pnpm workspace, root tsconfig, ESLint and Prettier, Vitest config, CI)                                                                                                                                 | Agent 1 → Architect            | Canonical tests, typecheck and lint; rebase                          |
| 2   | CR-A2-3 agreed with Agent 1: lint ignore for `packages/*/spike/**`; rebase plan for the overlapping skeleton files (Agent 2 starts from Agent 1's skeleton and adds only its own fields, and never overwrites Agent 1's files) | Agent 1 + Agent 2              | Rebase                                                               |
| 3   | CR-A2-1 exception recorded in the Decision Log (core only, not renderer approval)                                                                                                                                              | Architect                      | Merge of this work                                                   |
| 4   | CR-A2-2: canonical types and Zod in `@cat/contracts` (AR-T2, with CR-A6-4 element schemas); schema §2 rounding amendment                                                                                                       | Architect                      | Deleting the local type copy; rotation full-precision serialisation  |
| 5   | ADR-004 decision, after a complete benchmark (isolated browser session, Pixi render group + equivalent Konva, low-end device D2)                                                                                               | Agent 2 (evidence) → Architect | Renderer, React binding, drawing surface, ≥ 55 fps criterion (A2-T2) |
| 6   | A2-T3 plugin API review: P1–P6 and the CR-A6-3 requirements                                                                                                                                                                    | Architect                      | Plugin API, `RenderContext`, use by Agents 4, 5 and 6                |
| 7   | A3-T3 board persistence API                                                                                                                                                                                                    | Agent 3                        | A2-T4 autosave (not started)                                         |

## 4. Unresolved decisions

ADR-004; CR-A2-1, CR-A2-2 and CR-A2-3; plugin questions P1–P6; the text measurement source (renderer or DOM, in A2-T2); the UI for locked elements.

## 5. Known gaps (nothing is presented as working beyond this)

- There is no rendering, no DOM event binding, no text editor overlay, no clipboard, no persistence and no plugin registry.
- The tools are tested state machines, not a usable whiteboard.
- The serialiser still rounds `rotation` to 2 dp, per the current contract, until CR-A2-2 is approved. `custom.data` is copied verbatim (see the proposal, §4).
- Benchmark: only bundle sizes and one preliminary Pixi run are recorded. Everything else is "not yet measured".
