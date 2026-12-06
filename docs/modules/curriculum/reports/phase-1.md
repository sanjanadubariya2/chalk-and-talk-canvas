# Phase 1 report: A5-T0 on the canonical workspace

| | |
|---|---|
| Task | A5-T0 (curriculum package foundations), Phase 1 alignment per `docs/agent-tasks/phase-1-assignments.md` |
| Owner | Agent 5 (Curriculum and Documents) |
| Branch | `agent-5/curriculum`, rebased onto `origin/main` `073a8a7` |
| Report date | 2026-12-06 |
| Status | Ready for Architect verification. Not merged. No UI, no canvas insertion, no textbook records, no Phase 2 work. |

The earlier `A5-T0.md` report describes the pre-workspace state (package-local `tsconfig`, Vitest 5, `test/` folder, npm). This report supersedes it for the toolchain, paths and commands.

## 1. Commits

On top of `origin/main` `073a8a7`. The first six are the original A5-T0 commits, rebased unchanged. The add/add conflicts with Agent 1's A1-T1 skeleton (`package.json`, `tsconfig.json`, `src/index.ts`, `README.md`, all inside `frontend/packages/curriculum/`) were resolved with the branch version and then aligned in the commits that follow.

| Hash | Subject |
|---|---|
| `23aaab8` | chore(curriculum): scaffold @cat/curriculum package |
| `7042526` | feat(curriculum): catalogue structures, sources, filtering and library navigation |
| `8895620` | feat(curriculum): PDF reader foundations |
| `202064d` | feat(curriculum): session-only highlights, notes and bookmarks |
| `230a490` | feat(curriculum): document import interface |
| `b126f87` | docs(curriculum): package README, A5-T0 report and CR-002 annotations proposal |
| `c07172c` | chore(curriculum): adopt the canonical workspace toolchain |
| `db5a40d` | test(curriculum): move tests under src for the workspace Vitest run |
| `a26f09d` | fix(curriculum): satisfy the workspace ESLint rules |
| `f705225` | style(curriculum): format with the workspace Prettier config |
| `282b2f3` | refactor(curriculum): use Vec2 from @cat/contracts for the layout origin |
| `840b6b4` | docs(curriculum): README for the canonical workspace toolchain |
| (this commit) | docs(curriculum): Phase 1 report |

## 2. What changed for Phase 1

- **Toolchain.** `tsconfig.json` is now `{ "extends": "../../tsconfig.base.json", "include": ["src"] }`, the same as the other packages. The package-local `vitest.config.ts` and the standalone-install `.gitignore` are deleted, and the local `node_modules` was removed. TypeScript 6.0.3 and Vitest 4.1.12 come from the workspace root. `scripts` has only `typecheck: tsc -p tsconfig.json`, and `exports` is `{ ".": "./src/index.ts" }`, matching `canvas-engine`.
- **Exact pins.** `pdfjs-dist` 6.5.438, `zod` 4.6.7 (the same as `@cat/contracts`), `@cat/contracts` `workspace:*`; dev: `@napi-rs/canvas` 1.2.1, `pdf-lib` 1.17.1. `typescript`, `vitest` and `@types/node` are no longer package dependencies.
- **Tests.** Moved from `test/` to `src/__tests__/` because the workspace Vitest config collects `packages/*/src/**/*.test.{ts,tsx}`. Each file starts with `// @vitest-environment node`, which the workspace config documents for Node tests. The fictional fixture moved to `src/__tests__/__fixtures__/` and is not exported.
- **Lint.** 37 errors under the workspace ESLint config, fixed without suppressions: non-null assertions replaced with guards (a `defined()` helper in tests), one dynamic `delete`, one `import()` type, one empty arrow function, one unused rest binding.
- **Contracts reuse.** `LayoutOptions.origin` uses `Vec2` from `@cat/contracts` instead of a local `{ x, y }` type. Annotation anchors stay local because they are normalised page coordinates, not world units.

## 3. Checks (agent-reported)

Run from `frontend/` with Node 24.18.1 and `corepack pnpm` 11.28.10.

**Clean clone of the branch at `840b6b4`** (no untracked files), `corepack pnpm install --frozen-lockfile` then the four checks. All exit 0.

```text
$ eslint . --max-warnings=0 && prettier --check .
Checking formatting...
All matched files use Prettier code style!

$ pnpm -r --if-present typecheck && tsc -p tsconfig.json
Scope: 9 of 10 workspace projects
...
packages/curriculum typecheck$ tsc -p tsconfig.json
packages/curriculum typecheck: Done
apps/web typecheck$ tsc -p tsconfig.json
apps/web typecheck: Done

$ vitest run
 Test Files  20 passed (20)
      Tests  192 passed (192)

$ pnpm --filter @cat/web build
$ vite build
dist/index.html                   0.40 kB │ gzip:  0.27 kB
dist/assets/index-CBLjUBoj.css   13.29 kB │ gzip:  3.65 kB
dist/assets/index-C62jNfd3.js   219.92 kB │ gzip: 68.80 kB
✓ built in 387ms
```

Of the 192 tests, 128 in 14 files are `@cat/curriculum` (`corepack pnpm exec vitest run packages/curriculum`: `Test Files 14 passed (14) · Tests 128 passed (128)`).

**In the worktree** (`C:/Desktop/chalk-and-talk-curriculum`), `install`, `test` (192 passed) and `build` pass. `lint` and `typecheck` fail **only** on the untracked file `frontend/e2e/specs/curriculum/pdf-worker.spec.ts`, which is not part of this branch (see §5):

```text
e2e\specs\curriculum\pdf-worker.spec.ts  14 × @typescript-eslint/no-non-null-assertion
e2e typecheck: specs/curriculum/pdf-worker.spec.ts(16,34): error TS2307: Cannot find module 'pdf-lib' or its corresponding type declarations.
```

## 4. Files outside owned paths

- `frontend/pnpm-lock.yaml`: only the `packages/curriculum` importer and the packages it pulls in, as a result of this package's `package.json` (CLAUDE.md §3 rule 2).
- Nothing else. No Architect-owned file is changed on the branch (`git diff origin/main...HEAD --name-only` lists only `frontend/packages/curriculum/**`, `docs/modules/curriculum/**` and the lockfile). The branch never carried an edit to `docs/agent-tasks/change-requests.md` in a commit, so there was nothing to revert.

## 5. Known gaps

- **Browser Worker path unverified.** `loadBrowserPdfJs` is written; `BROWSER_PDF_WORKER_STATUS` stays `'unverified'`. Only the Node path of pdf.js is tested.
- **Draft Playwright spec not committed.** `frontend/e2e/specs/curriculum/pdf-worker.spec.ts` exists as an untracked local file and is left in place. It is a prepared `test.fixme` suite (load off the main thread, render at scale, navigation, invalid files, a 300-page budget) that needs A1-T5 routing, a dev-only `/dev/curriculum/pdf-harness` route exposing `window.__catPdfHarness`, and `pdf-lib` in `@cat/e2e`. It also needs its non-null assertions removed before it can pass lint. See CR-A5-4 and CR-A5-5.
- **Test timeout.** The package-local config used a 20 s timeout; the workspace default (5 s) now applies. The 128 tests take about 2 s in total locally.
- **Session-only annotations** (CR-A5-2), **empty catalogue and no external source** (CR-A5-1), **no UI and no canvas insertion** (A5-T1 to A5-T3), as before.
- `A5-T0.md` keeps its original pre-workspace paths and commands as a historical record.

## 6. Change requests raised (for the Architect to register)

- **CR-A5-4 (Agent 1, `@cat/e2e`):** when the PDF Worker spec is committed, `@cat/e2e` needs `pdf-lib` 1.17.1 as a dev dependency to generate fixture PDFs, or the spec must use committed generated fixtures instead.
- **CR-A5-5 (Architect, ownership):** `docs/agent-tasks/agent-5-curriculum-documents.md` lists `frontend/e2e/specs/curriculum/**` as Agent 5's, while CLAUDE.md §3 gives `frontend/e2e/**` to Agent 1. Please confirm who commits curriculum Playwright specs.
