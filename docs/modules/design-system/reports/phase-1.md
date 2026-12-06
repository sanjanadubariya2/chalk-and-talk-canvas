# Agent 1: Phase 1 completion report

Date: 2026-12-06. Scope: `phase-1-assignments.md`, Agent 1. A1-T1 was already on `main` (`c1ab87f`); this report covers A1-T12, the A1-T2 revision and the prototype docs.

## Branches and pull requests

All three branches start from `origin/main` at `073a8a7`, each with its own PR. None is merged.

| Branch | PR | Backlog |
| --- | --- | --- |
| `agent-1/a1-t12-prototype-boundary` | #10 | A1-T12, CR-A2-3 (a) |
| `agent-1/a1-t2-design-system` | this PR | A1-T2 revision, CR-A4-1 |
| `agent-1/prototype-docs` | #11 | Prototype and design docs (docs only) |

A local trial merge of all three combined cleanly. On it, `pnpm lint` and `pnpm typecheck` exited 0 and `pnpm test` passed 241 tests. That run is *agent-reported*, and the trial branch was deleted.

## Commits

**A1-T12** (`agent-1/a1-t12-prototype-boundary`)
- `de5ac74` chore(frontend): ignore packages/*/spike/** in ESLint (CR-A2-3)
- `2b9e8ed` feat(frontend): A1-T12 lint rule forbidding imports of the design prototype

**A1-T2 revision** (`agent-1/a1-t2-design-system`)
- `7298db5` feat(ui): A1-T2 accessible primitives on Radix and the lucide icon set
- `b275b90` feat(ui): A1-T2 Light, Dark and Auto appearance with persisted preference
- `ef68cfe` feat(ui): A1-T2 self-hosted Atkinson Hyperlegible Next and Bricolage Grotesque (ADR-015)
- `c953adf` feat(ui): A1-T2 canvas surfaces Paper, Graphite and Chalkboard as CANVAS_SURFACES
- `f680e13` feat(ui): A1-T2 ink palette and visibility mapping data with contrast tests
- `a5b722d` feat(ui): A1-T2 handwriting font registry with locale and institution defaults (ADR-016)
- `caf2c2e` test(ui): one axe accessibility helper for the workspace (CR-A4-1)
- `d04201b` fix(ui): DropdownMenu is non-modal by default
- `cbe0275` feat(web): A1-T2 dev-only /dev/ui gallery, app providers and Playwright checks
- `70988a8` docs(ui): A1-T2 README with every component, its props and the data APIs
- `c5d3657` fix(ui): correct Playpen Sans script coverage in the handwriting registry
- This report (docs only).

**Prototype docs** (`agent-1/prototype-docs`)
- `7e08a67` docs(design-system): add the approved UI prototype as a reference only
- `9098d6d` docs(design-system): design decisions, feature inventory, prototype report and reference screenshots

## Checks (*agent-reported*)

Environment: Windows 11, Node 24.18.1, pnpm 11.28.10 through corepack, with Playwright Chromium. Every command ran from `frontend/`. Each branch ran `pnpm install --frozen-lockfile`, `lint`, `typecheck`, `test`, `build` and `e2e` in that order, and each line below quotes that branch's real output.

### A1-T2 at `c5d3657` (this report commit changes no frontend file)
```
install exit=0   Done in 781ms using pnpm v11.28.10
lint exit=0      $ eslint . --max-warnings=0 && prettier --check .
                 All matched files use Prettier code style!
typecheck exit=0 packages/contracts typecheck: Done / packages/ui typecheck: Done / apps/web typecheck: Done
test exit=0      Test Files  18 passed (18)
                      Tests  224 passed (224)
build exit=0     dist/assets/index-CZJgAXAo.css   39.32 kB │ gzip:  8.12 kB
                 dist/assets/index-ds8CWUEl.js   273.43 kB │ gzip: 86.22 kB
                 ✓ built in 1.10s
e2e exit=0       Running 20 tests using 8 workers
                   20 passed (13.3s)
```
The 20 Playwright tests:
- `fonts.spec.ts` (1);
- `gallery-a11y.spec.ts` (10): Foundations and Components in Light and Dark at compact and touch density, plus Auto, plus open tabs, an open menu and the dialog;
- `touch.spec.ts` (8);
- `smoke/app-loads.spec.ts` (1).

### A1-T12 at `2b9e8ed`
```
install exit=0, lint exit=0, typecheck exit=0, build exit=0
test exit=0      Test Files  6 passed (6)
                      Tests  82 passed (82)
e2e exit=0         1 passed (3.6s)
```

Two demonstrations, both run with a fixture file on disk that was then deleted:
- **Mutation check:** with the rule set to `off`, the new boundary tests fail.
- **On-disk fixture:** linting a real fixture import shows the rule firing:
```
1:1  error  Import '../../../../docs/modules/design-system/prototype/src/modules/shell/AppShell' points at the design prototype or the docs tree. ...  cat-boundaries/no-prototype
✖ 2 problems (2 errors, 0 warnings)
```

### Prototype docs at `9098d6d` (frontend unchanged from `main`)
```
install exit=0, lint exit=0, typecheck exit=0, build exit=0
test exit=0      Test Files  6 passed (6)
                      Tests  64 passed (64)
e2e exit=0         1 passed (5.2s)
```

### Other evidence
- **Production build (A1-T2):** assets hold only `atkinson-hyperlegible-next-*` and `bricolage-grotesque-*` font files. The bundle has no gallery chunk and no handwriting font files.
  - With `VITE_UI_GALLERY=true`, the build emits a separate `UiGallery-*.js` chunk.
- **Mutation checks:**
  - The non-modal `DropdownMenu` test fails against the previous modal behaviour.
  - The A1-T12 tests fail with the rule off.
- **Secret scan:** gitleaks could not be installed locally. A pattern scan of the prototype docs found no keys, tokens or private keys. The CI gitleaks job is the authoritative scan.

## Files outside owned paths

None. `docs/agent-tasks/change-requests.md` was modified in the old worktree. That change was not carried over; its text went to the Architect in the hand-off. `pnpm-workspace.yaml` is unchanged; see the 5.3.0 font pins below.

## Commands for CLAUDE.md §7

There are no new commands. The A1-T1 commands are already in CLAUDE.md §7 (`7ee77b1`). There is one new optional environment variable, `VITE_UI_GALLERY`, documented in `frontend/.env.example`.

## Known gaps

1. **CR-A2-4 is not implemented.** It asks for a no-React/PixiJS lint block for `canvas-engine/src` outside `view/`. It is still Open on Agent 2's branch, with no Architect approval. It is separate from the CR-A2-3 spike ignore.
2. **Bricolage Grotesque optical size.** ADR-015 allows only the defined weights, so static weight files 500, 600 and 700 are bundled. These use the font's default optical size. The prototype used the variable font with optical sizes 12 to 96, so large headings may differ slightly from the reference screenshots. Moving to the variable file needs an Architect decision.
3. **Monospace text** uses the system monospace stack. The prototype used Atkinson Hyperlegible Mono, which ADR-015 does not list.
4. **Handwriting choice per locale or institution** exists as an API (`createHandwritingRegistry`). Nothing feeds it configuration yet: there is no settings UI and no server value. Only Playpen Sans and Playwrite GB J are bundled. Playpen Sans covers Latin, Cyrillic and Greek; Playwrite GB J covers Latin only.
5. **Registry metadata in the main bundle.** The handwriting registry's metadata (a few hundred bytes of names) is in the main bundle, because frozen data in the `@cat/ui` barrel is not tree-shaken. No font files are included.
6. **Font package versions.** The fonts are pinned to `@fontsource/*` 5.3.0. Version 5.3.1 was published on 2026-12-06 and failed pnpm's minimum-release-age policy. pnpm added exclusions to `pnpm-workspace.yaml`; I reverted them rather than weaken the policy.
7. **Gallery workspace preview removed.** The old `/dev/ui` "Workspace preview" (a left tool rail layout) was dropped because the approved prototype supersedes it. The touch spec was rewritten to use the Components view.
   - The previous gallery screenshots (`review/a1-t2-2026-11-22`) were not committed and need re-shooting.
8. **Superseded screenshots not committed.** The earlier `review/prototype-revision-2026-11-22` screenshots were also left out; they stay in the snapshot stash.
9. **Real devices.** E2E ran in desktop Chromium on Windows only. Real interactive flat-panel validation is A1-T9.
10. **Old worktree.** `C:/Desktop/chalk-and-talk-frontend` still holds the uncommitted work, unchanged and also saved as `stash@{0}` "agent-1 wip snapshot 2026-12-06". Cleaning it up is the Architect's call.
