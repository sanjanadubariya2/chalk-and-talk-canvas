# Agent handoff

Owner: Lead Architect. Last updated: 2026-12-07. The coordination protocol is [delivery-plan.md](../agent-tasks/delivery-plan.md) §2; it is not repeated here.

## Rules every agent follows (short form)

- Work only in your own worktree and owned paths (CLAUDE.md §3). Branch from `main`; never force-push; never push to `main`.
- Locally: scoped vitest, `pnpm lint`, `pnpm typecheck`, and real-backend E2E through `heavy.sh`. Do **not** run the full vitest suite, `pnpm build` or `gradlew --stop` locally; CI is the full-run evidence.
- Do not update branches or re-run CI; the Architect sequences merges. Pull before pushing when the Architect has run `gh pr update-branch` on your PR.
- Reports: PR numbers, head SHAs, commands with exit codes and counts, defects, blockers, next step. No narration.

## Merge sequencing (Architect)

One PR per package per round. After a merge, run `gh pr update-branch` on the next PR for that package, wait for green CI **on its current head SHA**, then merge with `gh pr merge N --merge`. Retarget stacked PRs to `main` after their parent merges.

| Package | Queue in order |
|---|---|
| Architect docs | #112 → #129 (Agent 6, rev 5) → #134 (Agent 1 gap list) (#117, #91, #94, #98, #103, #116, #121, #132 merged; each may conflict in `change-requests.md`; keep both sides) |
| Agent 1 (`apps/web`) | #110 → #89 → #95 → #96 → #46 → #102 → #115 → #120 → #125 → #126 → #128 and #133 (stacked on #125) → #123 (#49 merged) |
| Agent 2 (`canvas-engine`) | #71 → #114 (batchMode) → #122 (command cost; merge main after #71) → #127 (text re-rasterisation) → #131 (label contrast, stacked on #71) → #118 (harness) |
| Agent 3 (`backend`) | #77 → #84 → #99 → #113 → #124 → #130 (E2E profile). **After #84: redeploy the 8081 backend and tell Agent 5** |
| Agent 4 (`teaching-tools`) | (#50 merged) #52 (main merged in, 2e84a4c)  → #60 → #63 → #69 → #74 → #82 → #101 → #105 → #106 → #107 → #109 → #111 |
| Agent 5 (`curriculum`) | #92 (Agent 5 re-merging `main`, conflicts) → #108; #104 after #84 (#70 merged) |
| Agent 6 (`ai-assistant`) | #93 (CI running) → #97 → #100 (#83 merged) |

Round 1 (started 2026-12-07 after #90): #91, #77, #70, #49, #71, #50, #83.

## Agents

Agent IDs are for the current Claude session only. A new session cannot message them; it starts fresh agents with a brief that points at this file and the agent's task file.

| Agent | Current assignment | Open PRs | Next |
|---|---|---|---|
| 1 — shell | Catalogue gap list (docs PR) for the traceability matrix; CR-A5-13 on #133 after #92. Replay waits for CR-A1-10; print/PDF and File menu wait for #71 | #46, #89, #95, #96, #102, #110, #115, #120, #123, #125, #126, #128, #133 | CR-A4-8, CR-A4-9, CR-A5-11 shell side, CR-A5-13; A1-T8; A1-T14 after #71 |
| 2 — canvas | CR-A1-10 display filter, then PDF zoomDependent re-renders through the raster queue (proposal first if it needs a plugin-API change); was: text re-rasterisation (no frame > 33 ms on D1); export snapshots after #71 | #71, #114, #118, #122, #127, #131 | Performance harness for AR-T4; S2 E2E |
| 3 — backend | Operational readiness (decisions in #132), then CR-A5-12 `GET /curriculum/search` (contract merged in #94) | #77, #84, #99, #113, #124, #130 | Eval runner (CR batch 4, #98) |
| 4 — tools | Merging main into #52 (conflict after #50). Otherwise idle: queue done. Model-3d measured at 171 fps on the largest model (integrated GPU); IFP figure needs hardware. E2E specs wait on Agent 1 wiring CR-A4-5/7/8/9/10 | #50, #52, #60, #63, #69, #74, #82, #101, #105, #106, #107, #109, #111 | Fix CI failures as rounds reach its PRs |
| 5 — curriculum | Idle, waiting on merges | #70, #92, #104, #108 | Re-merge `main` into #92 after #70; run course-outline E2E (`agent-5/e2e-curriculum-outline`) after #84 is deployed and #89 merged; pdfImport E2E after CR-A5-11 |
| 6 — AI | A6-T4 locally against #130 (bootTestRun profile); revision 5 contract PR #129 | #93, #97, #100, #129 | #83, #93, #97, #100 | A6-T4 end-to-end against the test stub after A3-T7 merges |

Do not message the peer session named `chalk-and-talk-frontend-98`.

## Shared local services (Architect)

- Backend jar on port 8081, built from `main` `67ab85f` (no curriculum API yet), in the session scratchpad `run-main/backend`, started with `java -Xmx512m -jar` and the env from `infrastructure/.env`.
- Frontend dev server on 5173 with `API_PROXY_TARGET=http://localhost:8081`.
- These are session processes. A new session must check `curl -s localhost:8081/actuator/health` and restart them if needed.
