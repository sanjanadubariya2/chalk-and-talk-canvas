# Phase 1 assignments: foundations merged

Authorised by the product owner on 2026-11-22. **Phase 1 only.** Phase 2 needs a separate approval.
Source of truth: `implementation-backlog.md` (Phase 1), the `agent-N-*.md` task files (plan update 2026-11-22), `change-requests.md` (consolidated register).

## Rules for every agent

1. **One session per agent.** Only the session the Architect assigns works in your worktree. Any other session in the same worktree stands by and makes no changes.
2. **Preserve, then commit.** Before anything else, inventory your uncommitted work (`git status`). Commit it to *your* branch in small, reviewable Conventional Commits, one concern per commit. Never discard work. Don't commit `.claude/`, `node_modules/`, build output, `.env` or local lockfiles you are about to remove.
3. **Revert unauthorised edits to Architect-owned files** (`CLAUDE.md`, `docs/architecture/**`, `docs/api-contracts/**` except `ai/**` for Agent 6, `docs/database/**`, `docs/agent-tasks/**`, `contracts/**` except the generated `openapi.json`, `frontend/packages/contracts/**`, `.github/**`). Your earlier change requests are already consolidated in `change-requests.md` on `main`. Drop your worktree copy of that file.
4. **Rebase onto `main`** (currently `5dc003a` or later) after reverting, and resolve conflicts in favour of `main` for Architect-owned files.
5. **Canonical toolchain only.** Use the workspace pins from A1-T1: pnpm 11.28.10, TypeScript 6.0.3, Vitest 4.1.12, Vite 8.3.5, the ESLint flat config and Prettier. Delete package-local `tsconfig` overrides that duplicate the base, package-local `vitest.config.ts`, npm lockfiles and `node_modules` installs. Pin every dependency to an exact version.
6. **No Phase 2 work.** Don't start A1-T5, A1-T6, A1-T3, A1-T4, A2-T2, A2-T4, A3-T4, A3-T9 or any feature UI.
7. **No merges to `main`.** The Architect verifies and integrates.
8. **The repository is private.** Push only your own branch, and only to the private `origin`. No public repositories, forks or public PRs. PRs are opened only when the Architect asks.
9. **Completion report** in `docs/modules/<area>/reports/phase-1.md`, covering: commits (hash and subject), checks you ran with their real output (labelled *agent-reported*), files outside your owned paths (should be none), and known gaps.

## Assignments

### Agent 3 (backend): first in the merge order
- `A3-T1` is committed (`0b4808a`). Re-verify it on a clean tree: `./gradlew clean test` and the compose start.
- Commit **A3-T2** (identity and auth: V001, V002, endpoints, tests) and **A3-T3** (boards and documents: board migration numbered by merge order per CR-A3-7, CAS, validation, `BoardDocumentQuery`) as **separate** commits.
- Apply CR-A3-1 (`CSRF_INVALID`), CR-A3-2 (explicit slugs) and CR-A3-5 (default Paper page).
- Regenerate `contracts/openapi/openapi.json`. Run a secret scan.
- Do not start A3-T4 or A3-T9.

### Agent 1 (shell and design system): gates every frontend merge
- Commit **A1-T1** alone: the workspace, boundary lint with its automated proof, the Vitest and Playwright harness, the smoke test, the root scripts.
- Then **A1-T12** (prototype-boundary lint rule plus the CR-A2-3 spike ignore).
- Then the **A1-T2** revision as separate commits: Atkinson Hyperlegible Next and Bricolage Grotesque (remove Inter and Plus Jakarta Sans); Light, Dark and Auto; three surfaces; ink palette and visibility mapping data with contrast tests; the handwriting font registry; one axe helper.
- Commit the prototype and its docs under `docs/modules/design-system/` as a docs-only commit. They are a reference only.
- Write the A1-T1 commands for CLAUDE.md §7 in your report. The Architect adds them.
- Do not start A1-T5 or A1-T6.

### Agent 2 (canvas engine)
- After A1-T1 is on `main`, rebase. Start from Agent 1's skeleton files (CR-A2-3); remove the npm `package-lock.json`; use the canonical toolchain. Re-run the core tests in the workspace.
- **A2-T1:** complete the D1 runs for both renderers (three runs each, in a dedicated browser session). Record D2 as "not yet measured" unless a real low-end or IFP device is available.
- Do not start the renderer, the React binding or `RenderContext` (ADR-004 stays Provisional).

### Agent 4 (teaching tools)
- Commit the engine work (calculator, geometry, catalogue, stabilisation) in small commits.
- **Revert** your edits to `docs/architecture/system-architecture.md`, `docs/architecture/module-boundaries.md`, `docs/agent-tasks/agent-2-canvas-engine.md` and `docs/agent-tasks/change-requests.md` (CR-AR-1). ADR-012 to ADR-014 are Accepted on `main` in the Architect's wording.
- After A1-T1 is on `main`: rebase and align the toolchain (CR-A4-1). The `Vec2` helpers stay package-private and are not exported (ADR-012).
- No widgets and no canvas integration.

### Agent 5 (curriculum)
- Commit A5-T0 in small commits.
- Revert your edit to `docs/agent-tasks/change-requests.md`.
- After A1-T1: rebase; replace the package-local tsconfig, vitest config and npm install with the workspace; pin `zod` and `pdfjs-dist` exactly.
- No UI, no canvas insertion, no textbook records (CR-A5-1).

### Agent 6 (AI)
- **Revision 4** of the contract: CR-A6-6 (the conversation list is exempt from the feature gate) and CR-A6-7 (usage rows are kept when a conversation is deleted).
- **A6-T5** provider comparison document: provider-independent, no recommendation until it is complete, no keys, measured figures only with approval.
- After A1-T1: rebase and run the package in the canonical workspace.
- No new UI work.

## Merge order (Architect)

1. A3-T1 → A3-T2 → A3-T3
2. A1-T1 → AR-T1 CI and AR-T2 contracts → A1-T12
3. In any order, each after independent verification: A2 core, A6-T0, A5-T0, A4 engines, A1-T2

## Exit criteria for Phase 1

- `main` builds, lints, typechecks and tests green, verified by the Architect, and starts locally (compose, backend, `pnpm dev`).
- No uncommitted work remains in any worktree.
- No Architect-owned files are changed on any agent branch.
- All packages use the canonical toolchain.
- A2-T1 has complete D1 results.
