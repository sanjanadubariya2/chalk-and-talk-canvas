# Phase 1 report: Agent 4 (teaching tools)

Date: 2026-12-06 · Branch: `agent-4/teaching-tools` (fast-forward push; `origin/agent-4/teaching-tools` was at `9c41339`, an ancestor of `main`, so no force push was needed) · Base: `origin/main` at `073a8a7`

Scope: A4-T6 calculator engines and the A4-T1 catalogue and geometry core, aligned with the canonical workspace (CR-A4-1). No widgets, no canvas integration, no Phase 2 work.

## Commits (on top of `073a8a7`)

| Hash | Subject |
|---|---|
| `da45a06` | chore(teaching-tools): package scaffold and shared numeric helpers |
| `a34989f` | feat(teaching-tools): calculator engine (tokenizer, parser, evaluator, basic and scientific modes, keymap) |
| `4f8657c` | feat(teaching-tools): geometry engines for ruler, protractor, compass, divider and constructions |
| `9535613` | feat(teaching-tools): tool catalogue, number-line and timer models, public API |
| `9b5a4e7` | docs(teaching-tools): module notes, engine report and number-line proposal |
| `6dd3d06` | docs(teaching-tools): stabilisation and integration-readiness reports |
| `87b2ba8` | chore(teaching-tools): align toolchain with workspace (CR-A4-1) |
| `745c818` | style(teaching-tools): apply workspace Prettier config |
| `5bdb826` | refactor(teaching-tools): satisfy workspace ESLint without suppressions |
| `275b81c` | docs(teaching-tools): workspace commands in README; mark CR-A4-1 integration done |

This report is committed after these as `b93866e docs(teaching-tools): Phase 1 report`, with a follow-up correction to the branch note.

The first six commits were rebased from the pre-workspace branch. The rebase conflicted only on the A1-T1 skeleton files of this package (`package.json`, `tsconfig.json`, `README.md`, `src/index.ts`). They were resolved with the branch version and then aligned to the skeleton in `87b2ba8`.

## Reverts

None were needed. Before the rebase, `git diff origin/main...HEAD --name-only` listed only paths under `frontend/packages/teaching-tools/**` and `docs/modules/teaching-tools/**`. The earlier edits to Architect-owned files (CR-AR-1) were not on this branch.

## Toolchain alignment (CR-A4-1)

- `package.json` matches the skeleton used by `@cat/canvas-engine`: `exports: { ".": "./src/index.ts" }` and `typecheck: tsc -p tsconfig.json`. The package-local devDependencies were removed (TypeScript 7.0.2, Vitest 5.1.1, Vite 7.3.8, `@types/node`), along with the package `test` scripts. The workspace root pins apply: TypeScript 6.0.3, Vitest 4.1.12 and Vite 8.3.5. The package declares no dependencies, so the exact-pin rule is met trivially.
- `tsconfig.json` extends `../../tsconfig.base.json`. It adds only `types: ["node"]`, which the no-`eval` source scan in `evaluator.test.ts` (`node:fs`) needs. `apps/web` uses the same override. None of the base options are duplicated.
- Deleted: `vitest.config.ts` (the workspace config finds `packages/*/src/**/*.test.ts`), the package `.gitignore`, and the local `node_modules`. There was never a committed npm lockfile.
- Lint fixes: 58 `no-non-null-assertion` errors and 1 `array-type` error. They were fixed in code, with no disable comments. In the evaluator, a missing argument now gives a typed `wrong-arity` error instead of an assertion. Tests use optional chaining or the test-only `src/test-support/defined.ts`, which is not exported.
- The `Vec2` helpers stay package-private in `src/transitional/` and are not exported (ADR-012). `public-api.test.ts` asserts this.

## Checks (agent-reported)

Run from `frontend/` on Windows 11 with Node v24.18.1 and `corepack pnpm` 11.28.10, after the last code commit.

| Command | Result |
|---|---|
| `corepack pnpm install --frozen-lockfile` | **pass**: `Already up to date`, `Done in 1.5s using pnpm v11.28.10` |
| `corepack pnpm lint` | **pass**: `eslint . --max-warnings=0 && prettier --check .` → `All matched files use Prettier code style!` (no ESLint output) |
| `corepack pnpm typecheck` | **pass**: all 9 projects, including `packages/teaching-tools typecheck: Done`, then the root `tsc -p tsconfig.json` |
| `corepack pnpm test` | **pass**: `Test Files 19 passed (19)`, `Tests 554 passed (554)`. `@cat/teaching-tools` accounts for 13 files and 490 tests (`vitest run packages/teaching-tools`), the same count as the standalone run in `integration-readiness.md`. They now run under the workspace `jsdom` environment. |
| `corepack pnpm build` | **pass**: `vite v8.3.5`, `✓ 16 modules transformed`, `✓ built in 217ms` |

## Files outside owned paths

None. `git diff origin/main...HEAD --name-only` lists only paths under `frontend/packages/teaching-tools/**` and `docs/modules/teaching-tools/**`. `frontend/pnpm-lock.yaml` is unchanged because the package has no dependencies of its own.

## Known gaps

- **No UI.** There are no calculator, timer or instrument widgets (Wave 3, needs A1-T2), and the A4-T6 and A4-T1 axe and RTL criteria are not met yet. `TOOL_CATALOGUE` marks every tool `engine-only` or `planned`, so the shell must not offer them.
- **No canvas integration.** Instruments, constructions and the number line wait for the A2-T3 plugin API. The `teaching-tools/number-line` `customType` is deferred (CR-A4-4), and `element-data.draft.ts` is still a draft.
- **Transitional geometry.** The `src/transitional/` `Vec2` and the generic primitives are deleted once `@cat/canvas-engine` exports them and `@cat/contracts` has `Vec2` (CR-A4-2).
- **Catalogue approval.** `catalogue.md` is still awaiting Architect review (the A4-T1 acceptance criterion).
- **E2E.** `pnpm e2e` was not run. This package adds no UI or routes.
- **Deep-import lint proof.** Step 8 of `workspace-integration.md` relies on Agent 1's boundary-lint fixture in `tooling/eslint/boundaries.test.ts`. It was not re-checked separately for this package.

## Change requests

No new CRs. Open: CR-A4-2 (adopt the engine `Vec2`, waiting on Agent 2) and CR-A4-4 (number-line `customType`, deferred until A2-T3).
