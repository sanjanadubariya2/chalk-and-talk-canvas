# Next session

Owner: Lead Architect. Last updated: 2026-12-07 (end of session-3 segment).

## Resume in this order

1. Read this file, then [PROJECT_STATUS.md](PROJECT_STATUS.md), [TASK_TRACKER.md](TASK_TRACKER.md) and [AGENT_HANDOFF.md](AGENT_HANDOFF.md).
2. Check the real state; do not trust these files blindly:
   - `git fetch origin && git log --oneline -5 origin/main`
   - `gh pr list --state open --json number,headRefName,baseRefName,headRefOid`
   - `gh run list --branch main --limit 3` (is `main` green on its head?)
   - `gh api repos/sanjanadubariya2/chalk-and-talk-canvas/actions/runners --jq '.runners[]|"\(.name) \(.status) busy=\(.busy)"'`, and `docker ps --filter name=cat-ci-runner`
3. Continue from the first unfinished action below. Do not redo merged work.

## This session's work

- Merged #90 (`3c084ef`): self-hosted runner, change detection. Before that: #39–#88 as listed in TASK_TRACKER.
- Diagnosed #90's backend failure: the runner container froze from 10:09 to 11:31 UTC (machine asleep); not a code fault. Re-run passed.
- Started round 1 CI: #91, #77, #70, #49, #71, #50, #83 (branches updated to `3c084ef`).
- Added `docs/project-execution/` (this PR).

## Next actions, in priority order

0. **CI speed-up in progress (2026-12-07).** #117 adds the light runner jobs, limits PR CI to PRs into `main`, and drops the pnpm actions cache (a 214 s restore per frontend job). All other queued PR runs were cancelled so #117 runs alone. After #117 merges, run `gh pr update-branch` on the queued PRs, one per package (#77, #71, #50, #92, #93, #94, #110, #112, #121, #123), so they re-run on the faster workflow. Runs shown as failed with every job cancelled are those cancellations, not test failures.

1. **Main CI on `3c084ef`.** Confirm it passes. If it fails, fix `main` before merging anything else.
2. **Round 1.** Merge each round-1 PR whose checks are all green on its current head. For a failure, read the job log (`gh api .../actions/jobs/<id>/logs`), send the owning agent the failing test name and error, and move to the next package.
3. **Round 2.** Next PR per package from the queue in AGENT_HANDOFF. After #84 merges: redeploy the 8081 backend from `main` and tell Agent 5.
4. Merge this PR (`architect/project-execution`) and update these files after each round.
5. AR-T9: run the real-backend E2E specs (S1, S5, core-tools, curriculum outline) in CI. This needs a CI job that starts PostgreSQL, object storage and the backend.
6. AR-T4 after Agent 2's harness; AR-T5 security review once features are merged; AR-T3 last.
7. Ask the product owner the ADR-009 Q1–Q6 after #83 merges.
8. Final handover package (12 items from the executive directive).

## Waiting on the product owner

Speech A/B/C; IFP hardware or an explicit exception; ADR-009; D1; D2. Details in PROJECT_STATUS. Do not ask about anything already decided in the docs.

## Continuation instruction for a fresh session

> You are the Lead Architect for Chalk-and-Talk Canvas (repo `C:\Desktop\chalk-and-talk canvas`, architect worktree `C:/Desktop/chalk-and-talk-architect`). Read `docs/project-execution/NEXT_SESSION.md` first and follow its "Resume in this order" section. Verify the git, PR and CI state before acting, then continue from the first unfinished next action. Follow CLAUDE.md and the product owner's standing constraints in PROJECT_STATUS. Keep the repository private.
