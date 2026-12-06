# Agent 2 Phase 1 completion report: A2-core and A2-T1

Date: 2026-12-06 · Branch: `agent-2/canvas`, rebased on `main` 073a8a7 (A1-T1 and AR-T2 merged) · Session: chalk-and-talk-canvas-78 (assigned Agent 2 session, confirmed by the product owner). **Every result below is agent-reported.** Canonical results come from CI on the PR.

## 1. A2-core: merge the renderer-independent core (CR-A2-1, approved)

| Acceptance criterion                                           | Evidence                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rebased on A1-T1 and started from Agent 1's skeleton (CR-A2-3) | `package.json` keeps the `typecheck` script and `exports`, and adds only the dependencies and `spike:*` scripts, with exact pins. `tsconfig.json` is `extends ../../tsconfig.base.json` plus `lib: ["ES2023"]` (no DOM). The skeleton README and `src/index.ts` (`export {}`) were replaced by the owner, as the skeleton README invites. |
| Canonical toolchain; no package-local lockfile                 | pnpm 11.28.10 (the workspace pin), one workspace `pnpm-lock.yaml`. The lockfile diff is only the canvas-engine importer and its dependencies.                                                                                                                                                                                             |
| Local model types swapped for `@cat/contracts` (AR-T2)         | `src/model/types.ts` is now a re-export of `@cat/contracts`. `Vec2`, `LIMITS`, `DEFAULT_PAGE_BACKGROUND` and `CANVAS_SCHEMA_VERSION` come from contracts. Validation delegates to the contract Zod schemas and `parseCanvasDocument`, so there are no duplicate rules; the engine keeps only the client-side serialised-size guard.       |
| CR-A2-2 implemented                                            | The serialiser keeps `rotation` at full precision, with a new test. `custom.data` is still copied verbatim.                                                                                                                                                                                                                               |
| No renderer, React binding or `RenderContext` in the merge     | `src/` has no React, DOM, PixiJS or Konva import, and the tsconfig has no DOM lib. `spike/` is outside `src/`.                                                                                                                                                                                                                            |
| Canonical `typecheck`, `lint` and `test` pass (CI pending)     | See §3.                                                                                                                                                                                                                                                                                                                                   |

## 2. A2-T1: renderer spike

| Acceptance criterion                                             | Status                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Results table complete for both renderers on at least one device | **Met on D1** for pan/zoom fps (5k, 10k, 20 textures), ink latency (software proxy), text at 25/100/400 % and bundle size. Three runs each, medians reported, in a dedicated tab group with a visible foreground tab. **Memory is not reliably measured** (shared iframe heap; see `renderer-spike.md` §3.6). |
| Recommendation against the ADR-004 rule                          | Written (`renderer-spike.md` §5). Confirm PixiJS v8 with a render group once D2 confirms, on two conditions: live ink on its own layer, and zoom-aware text.                                                                                                                                                  |
| Architect updates ADR-004                                        | **Open.** The scope note keeps ADR-004 Provisional until **D2 (IFP-class)** is measured, and no such device is available to Agent 2.                                                                                                                                                                          |

## 3. Commands and results (agent-reported, from `frontend/`, Node 24.18.1, pnpm 11.28.10 via `npx pnpm@11.28.10` for install)

| Command                                                         | Result                                                                                                                                                                     |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                                                  | Done                                                                                                                                                                       |
| `pnpm lint` (ESLint `--max-warnings=0` plus `prettier --check`) | exit 0. No suppressions were added. 122 non-null assertions were replaced by a checked `must()` helper (it throws if the value is missing); the spike has its own `req()`. |
| `pnpm typecheck`                                                | exit 0, all workspace packages                                                                                                                                             |
| `pnpm test`                                                     | 17 files, **170 passed**, of which canvas-engine is 11 files, **106 passed**                                                                                               |
| `pnpm --filter @cat/canvas-engine spike:build`                  | builds                                                                                                                                                                     |

## 4. Files outside owned paths

`frontend/pnpm-lock.yaml` only. This is the lockfile change that results from adding dependencies to the package's own `package.json`, which CLAUDE.md §3 rule 2 allows. No Architect-owned or Agent 1 files were changed.

## 5. CRs

- CR-A2-1, CR-A2-2 and CR-A2-3 are recorded as **Approved** on `main`.
- **CR-A2-3 (a) is still outstanding with Agent 1:** the lint ignore for `packages/*/spike/**` is not on `main`. It is not blocking: the spike was made lint-clean instead.
- No new CRs.

## 6. Known gaps (nothing is presented as working beyond this)

- **The shape kinds added by CR-A1-5a/5c** (rounded-rectangle, sector, ring, heart, and so on) use the rectangle outline for hit-testing and bounds. This is the schema §4.2 fallback, not their real geometry, which is A2-T3 work.
- **Test fixtures now use canonical UUIDs** through `uid('a')`, because contract validation requires `z.uuid()`.
- **Removed engine check:** the engine's old check rejecting `isComplete: false` in a loaded document was removed, because the contract allows it. The tools only ever commit `isComplete: true`.
- **No renderer, binding or drawing surface.** A2-T2 waits for the ADR-004 decision.
- **Benchmark gaps:** D2 not measured; memory not measured; real-pen latency not measured; the Pixi mitigations (separate ink layer, zoom-aware text) not measured.
