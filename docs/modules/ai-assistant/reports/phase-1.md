# Phase 1 completion report: Agent 6 (AI frontend and AI contracts)

Branch `agent-6/ai-copilot-p1`, rebased onto `origin/main` `073a8a7`. Opened as a PR to `main`. Not merged.
Every result below is **agent-reported**: run by Agent 6 on 2026-12-06 and not yet verified by the Architect.

## Branches

- `agent-6/ai-copilot-p1` (new) holds the rebased work. The old branch `agent-6/ai-copilot` was not force-pushed, because force-pushing it is an open product-owner decision.
- `origin/agent-6/ai-copilot` has 5 older copies of the first 5 commits below, on an older base (`129c4c9`). Their content under the owned paths is identical to the local commit `8a14cd4` (now `6529562`), so nothing exists only there.
- The pre-rebase local tip `23d50a7` is kept as the local branch `backup/agent-6-pre-p1-rebase` (not pushed).

## Commits (`origin/main..agent-6/ai-copilot-p1`)

| Hash | Subject |
|---|---|
| `0a384e1` | docs(ai): A6-T1 AI integration contract proposal and provider recommendation |
| `0077f81` | feat(ai): A6-T0 AI package foundations and contract revision 2 |
| `00656dd` | fix(ai): apply review decisions CR-A6-2(b), CC-4, R1, R6 and reconcile canvas draft |
| `6552778` | docs(ai): A6-T1 contract revision 3 with review, coordination notes and integration plan |
| `6529562` | docs(ai): record product-owner panel design input and @cat/ui migration step |
| `1363695` | docs(ai): A6-T1 contract revision 4 (CR-A6-6, CR-A6-7, CR-AR-4) |
| `f783b3b` | docs(ai): mark provider recommendation section 8 superseded (CR-AR-4) |
| `f97ced7` | chore(ai): point draft protocol references at contract revision 4 |
| `94a7b80` | docs(ai): A6-T5 provider comparison draft (published figures only, no recommendation) |
| `f3df6bd` | build(ai): run @cat/ai-assistant on the canonical workspace toolchain |
| `b996adc` | refactor(ai): validate proposals with the @cat/contracts canvas schemas (CR-A6-4) |
| `b05fb86` | refactor(ai): keep the demo client as a test-only fixture (CR-A6-2(b)) |

The final commit is followed by this report's commit.

## What Phase 1 changed

- **Rebase.** The A1-T1 skeleton files `package.json`, `README.md` and `src/index.ts` in `frontend/packages/ai-assistant/` conflicted with Agent 6's versions. The path is Agent 6's, so Agent 6's versions were kept, and the A1-T1 conventions (name, `type`, `.` export, `typecheck` script) were preserved. In `tsconfig.json`, Agent 6's `types: ["node"]` override was kept in `0077f81` to keep history faithful, then removed in `f3df6bd`.
- **Toolchain (`f3df6bd`).** The package now uses only the workspace pins: pnpm 11.28.10, TypeScript 6.0.3, Vitest 4.1.12, Vite 8.3.5, the shared ESLint flat config and Prettier. It has no lockfile, Vitest config or compiler overrides of its own: `tsconfig.json` is the A1-T1 skeleton. The jest-dom matcher types come from `src/test-matchers.d.ts`, as in `@cat/ui`. Dependencies are exact (`zod` 4.6.7; dev `react` 19.3.1 and `@types/react` 19.3.0). The `react` peer range `^19.0.0` matches `@cat/ui`. `exports` holds only `.`, and the `typecheck` script matches `@cat/canvas-engine`.
- **CR-A6-4 (`b996adc`).** `src/protocol/canvas-draft.ts` and its test are deleted. Proposal insert elements are parsed with `ElementSchema` from `@cat/contracts`, and the page element limit comes from the contracts `LIMITS`. `src/protocol/canvas-view.ts` derives the `update` patch rules from the canonical element schemas. As a result, the AR-T2 optional fields (`measure`, `handwritingStyle`, `cornerRadius`, `sweep`, `innerRatio`) can be removed with `null`, as contract §7.4 says. The package no longer exports `CanvasElement`.
- **CR-A6-2(b) (`b05fb86`).** The scripted demo client and its recordings moved from `src/demo/` to `src/test-support/demo/` and are labelled TEST FIXTURE. The `./demo-fixtures` subpath export is removed, so only the package's own tests can use the client. This supersedes the `@cat/ai-assistant/demo-fixtures` note in `coordination/2026-11-22-agent-1.md` and `reports/A6-T0-revision-3.md`.
- **Reverted:** nothing. The branch diff against `origin/main` touched no Architect-owned files and no other agent's paths. The branch has no copy of `change-requests.md`.

## Checks (agent-reported, run from `frontend/` on the final tree)

```
$ corepack pnpm install --frozen-lockfile
Scope: all 10 workspace projects
Already up to date
Done in 515ms using pnpm v11.28.10
install exit=0

$ corepack pnpm lint
$ eslint . --max-warnings=0 && prettier --check .
Checking formatting...
All matched files use Prettier code style!
lint exit=0

$ corepack pnpm typecheck
packages/api-client typecheck: Done
packages/canvas-engine typecheck: Done
e2e typecheck: Done
packages/curriculum typecheck: Done
packages/contracts typecheck: Done
packages/teaching-tools typecheck: Done
packages/ui typecheck: Done
packages/ai-assistant typecheck: Done
apps/web typecheck: Done
typecheck exit=0

$ corepack pnpm test
 Test Files  17 passed (17)
      Tests  202 passed (202)
test exit=0

$ corepack pnpm exec vitest run packages/ai-assistant
 Test Files  11 passed (11)
      Tests  138 passed (138)

$ corepack pnpm build
dist/index.html                   0.40 kB │ gzip:  0.27 kB
dist/assets/index-CzmLzxUE.css   12.09 kB │ gzip:  3.46 kB
dist/assets/index-D8J315Uh.js   219.92 kB │ gzip: 68.80 kB
✓ built in 400ms
build exit=0
```

The package has no `eslint-disable`, `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck` comments. It contains no provider names, model IDs, keys or credentials. gitleaks is not installed locally, so the secret scan is left to CI. The Playwright E2E smoke test was not run.

## Files outside owned paths

- `frontend/pnpm-lock.yaml`: only the `packages/ai-assistant` importer entry. This follows from the package's own `package.json` (CLAUDE.md §3 rule 2).
- No other files.

## Known gaps

- The AI contract (revision 4) is still a **proposal**. The protocol types in `src/protocol/` are drafts until the Architect approves AR-T10 and the shared parts move to `@cat/contracts` through a `contract-change` PR.
- `AssistantPanel` is exported but not mounted. Mounting it needs the `board.sidebar.right` slot (CR-A6-2(a), A1-T4).
- There is no live client. `AiHttpTransport` with streaming is CR-A6-1 (Agent 1, `@cat/api-client`), and the `/api/v1/ai/**` backend is A3-T7.
- "Place on board" is not available. `ProposalCanvasPort` waits for the engine plugin API (A2-T3, then A6-T3), so the card shows the preview list only.
- The panel uses unstyled semantic HTML until it moves onto `@cat/ui` primitives (A6-T2, after A1-T2).
- A6-T5 (`provider-comparison.md`) contains published figures only. Measured runs need cost approval and operator-held keys, and the document makes no recommendation yet.
