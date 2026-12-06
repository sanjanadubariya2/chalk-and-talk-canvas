# Workspace integration checklist: @cat/teaching-tools (after A1-T1 merges)

Owner: Agent 4. Tracks CR-001 (now CR-A4-1).

> **Status (Phase 1): done.** The package is on the canonical workspace: pnpm 11.28.10, TypeScript 6.0.3, Vitest 4.1.12, Vite 8.3.5, the shared ESLint flat config and Prettier. `vitest.config.ts`, the package `.gitignore` and the package-local devDependencies are gone; `tsconfig.json` extends the base and adds only `types: ["node"]`. Evidence: `reports/phase-1.md`. The table and steps below are kept as the record of the plan. Agent 4 does not modify Agent 1's workspace files. Steps marked **(A1)** are requests to Agent 1; everything else is inside `frontend/packages/teaching-tools/**`.

## Current standalone state

| Item | Now (standalone) | After A1-T1 |
|---|---|---|
| Package manager | `npm install --no-package-lock` inside the package | `pnpm install` at `frontend/` |
| Lockfile | none committed (`package-lock.json` is git-ignored) | root `pnpm-lock.yaml` (allowed to change for our deps, CLAUDE.md §3 rule 2) |
| `tsconfig.json` | standalone, strict, `types: ["node"]` | `extends: "../../tsconfig.base.json"`; keep `types: ["node"]` if the base doesn't provide it |
| `vitest.config.ts` | package-local, `environment: 'node'` | delete if the workspace config discovers `packages/*/src/**/*.test.ts`; otherwise keep it as a workspace project |
| Lint | not run (there is no config yet) | `pnpm lint` with the A1-T1 boundary rules |
| Entry point | `exports: { ".": "./src/index.ts" }` | unchanged (matches the A1-T1 skeleton spec) |

## Facts that make the merge mechanical (verified 2026-11-22)

- **No cross-package imports.** All `src` imports are relative or `vitest`/`node:*`, so the boundary lint rules have nothing to flag.
- **Node built-ins are used only in tests.** `node:fs` and `node:path` appear in `evaluator.test.ts` (the no-`eval` source scan), with `import.meta.dirname` (Node ≥ 20.11).
- **Tests do not depend on a DOM.** Engine tests pass under `environment: 'node'`. They should pass under `jsdom` too, but this is untested: jsdom isn't installed standalone. Verify this in the workspace.
- **Runtime code has no dependencies.** The only `dependencies` will be `@cat/ui` (and `react` as a peer) in Wave 3.
- **One ES2020 feature appears in tests.** `BigInt64Array` is used in `radian-trig.test.ts` (`target`/`lib` ES2022 is assumed).

## Steps

1. **(A1)** A1-T1 creates `frontend/packages/teaching-tools/` as a skeleton. When rebasing, keep this branch's `package.json`, `src/**`, `README.md` and `.gitignore`. Merge the skeleton's fields only if they are additions, for example a `lint` script name.
2. Rebase `agent-4/teaching-tools` on `main`. Resolve conflicts in favour of this branch for owned files.
3. Edit `tsconfig.json` to extend the base, and remove options the base already sets. Keep `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` if the base lacks them. The code is written against them, and loosening is fine; tightening is not needed.
4. Align `devDependencies` with the root versions (CR-001), and remove any that are hoisted.
5. Delete `vitest.config.ts` if it is redundant, and delete `.gitignore`'s `package-lock.json` line.
6. Run `pnpm --filter @cat/teaching-tools test`, `typecheck` and `lint`. Expect the same test count as the standalone run (see `reports/stabilization.md`).
7. Remove the "Commands (package-local)" section from the package README and point to CLAUDE.md §7.
8. Confirm the deep-import lint rule flags `@cat/teaching-tools/src/...` from another package (A1-T1 fixture).
9. Open the PR with the backlog IDs (A4-T6, A4-T1), the test evidence, and the CRs still open.

## Out of scope for this step

The following stay where they are until their dependencies are approved:
- UI widgets (Wave 3, needs A1-T2)
- canvas plugins (A4-T2, needs approved A2-T3)
- persistence of `teaching-tools/number-line` (CR-004)
- `Vec2` replacement (CR-002)
