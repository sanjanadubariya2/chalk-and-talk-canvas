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
| Architect docs | `architect/records-round2` (records, `/actuator/info` decision). #112, #129, #134 merged |
| Agent 1 (`apps/web`) | #89 (bundle fix ec57726, CI) → #95 → #96 → #46 → #102 → #115 → #120 → #125 → #126 → #128 and #133 (stacked on #125) → #123; #139 (A1-T14, from `main`). #110 merged |
| Agent 2 (`canvas-engine`) | #114 (CI) → #127 → #138 (stacked on #127) → #131 (CI) → #118 (stacked on #114). #71, #122, #136 merged |
| Agent 3 (`backend`) | #84 (CI re-run) → #99 → #113 → #124 → #130 → #140 (ops readiness, stacked on #130). #77 merged. **After #84: redeploy the 8081 backend and tell Agent 5** |
| Agent 4 (`teaching-tools`) | #63 (2d5fa4b, CI) → #69 → #74 → #82 → #101 → #105 → #106 → #107 → #109 → #111; #135 (on #74). #52, #60 merged |
| Agent 5 (`curriculum`) | #104 after #84. #92, #108 merged |
| Agent 6 (`ai-assistant`) | #137 (CI). #93, #97, #100, #129 merged |

Round 1 (started 2026-12-07 after #90): #91, #77, #70, #49, #71, #50, #83.

## Agents

Agent IDs are for the current Claude session only. A new session cannot message them; it starts fresh agents with a brief that points at this file and the agent's task file.

| Agent | Current assignment | Open PRs | Next |
|---|---|---|---|
| 1 — shell | Idle after #139. Waits: CR-A5-13 on #133 once #133 is on `main` (Library tab needs a lazy wrapper with `CurriculumApiContext`); Copilot client on #120 after #137 | #46, #89, #95, #96, #102, #115, #120, #123, #125, #126, #128, #133, #139 | CR-A4-8/9/10, CR-A5-11 shell side, screen-capture wiring |
| 2 — canvas | Idle | #114, #118, #127, #131, #138 | Follow-ups: queue invalidate texture uploads; `pixi.js/unsafe-eval` (CR from #140); shape labels ignore opacity |
| 3 — backend | Idle after #140 | #84, #99, #113, #124, #130, #140 | CR-A5-12 `GET /curriculum/search`; `curriculumSearch` capability; known gaps listed in #140 |
| 4 — tools | Merges `main` into the next queued PR when asked | #63, #69, #74, #82, #101, #105, #106, #107, #109, #111, #135 | Fix CI failures as rounds reach its PRs |
| 5 — curriculum | Idle | #104 | Course-outline E2E after #84 deployed and #89 merged; pdfImport E2E after CR-A5-11; add `"sideEffects": false` to `@cat/curriculum` |
| 6 — AI | Idle | #137 | S6 in CI once #113–#130 merge and Agent 1 wires the client |

Agent IDs this session (Claude session `f9fec014`, not valid in a new session): 1 `a269fc9b4e1e5e77b`, 2 `adbcab2496724be36`, 3 `ae56a3f602166f132`, 4 `afb6da2d3fc8eb553`, 5 `a44388097d3ebd195`, 6 `adc770db43dc8c97f`.

Do not message the peer session named `chalk-and-talk-frontend-98`.

## Shared local services (Architect)

- Backend jar on port 8081, built from `main` `67ab85f` (no curriculum API yet), in the session scratchpad `run-main/backend`, started with `java -Xmx512m -jar` and the env from `infrastructure/.env`.
- Frontend dev server on 5173 with `API_PROXY_TARGET=http://localhost:8081`.
- These are session processes. A new session must check `curl -s localhost:8081/actuator/health` and restart them if needed.
