# Project status

Owner: Lead Architect. Last updated: 2026-12-07 (session 3). The repository is the source of truth; this file summarises it.

## Evidence levels used in all execution records

| Level | Meaning |
|---|---|
| **Agent-reported** | The owning agent says it passes. Not accepted on its own. |
| **Locally verified** | The Architect re-ran it on this machine (command and result recorded). |
| **CI-verified** | Green CI on the exact head SHA, then merged to `main`. |
| **Hardware-verified** | Tested on the real target device. **Nothing is hardware-verified yet.** |

## Overall

- **Backlog items merged to `main`: 39 of 71 (55 %).** Counted from [TASK_TRACKER.md](TASK_TRACKER.md). This measures merged work, not V1 acceptance. V1 acceptance also needs AR-T3/T4/T5/T9, hardware validation and the product-owner decisions below.
- **Phase:** delivery plan §3, integration rounds. 36 PRs are open; most are agent-reported ready and are waiting for CI on the self-hosted runner.
- **`main`:** `3c084ef` (#90 merged). Its first full CI run on the self-hosted runner is queued. `9424791` and `4725200` were merged while GitHub-hosted CI was blocked by billing, so `main` has not been CI-verified since `4725200`'s parent. **Do not report `main` as green until run on `3c084ef` passes.**

## CI

- Hosted runners are blocked by a GitHub billing error, so CI runs on the self-hosted runner `cat-ci-1` (Docker container `cat-ci-runner` on the product owner's machine; see [ci-runner.md](../agent-tasks/ci-runner.md)).
- It runs one job at a time and needs the machine awake. On 2026-12-07 the product owner approved "never sleep on AC power" (`powercfg` standby and hibernate timeouts on AC set to 0); battery settings are unchanged. On 2026-12-07 the container froze from 10:09 to 11:31 UTC (most likely sleep), so GitHub failed the job. The fix was to re-run the job. The repository must stay private while the runner is registered.
- Change detection skips the frontend or backend suites when a PR does not touch them.
- #117 also limits PR CI to PRs whose base is `main`; stacked PRs get CI when retargeted.
- A second runner, `cat-ci-light-1` (container `cat-ci-light`, 1 GB, no Docker socket), is registered for the change-detection and secret-scan jobs. The workflow change that routes them there is #117.

## In progress

- Round 1 of the merge queue: #91, #77, #70, #49, #71, #50, #83 (CI running). Order and rules: [AGENT_HANDOFF.md](AGENT_HANDOFF.md).
- Agent 3: A3-T7 is in #113; §7.3 layout proposals next, then the seeded E2E test profile.
- Agent 2: #114 batchMode fix open (25.1 → 79.6 fps, agent-reported); harness PR next.
- Agent 1: insert-formats window (stacked on #102).
- Agent 4: number-line, editors, spotlight and shade (PRs open).

## Blocked on the product owner

Scope question pending (from the catalogue gap list, #134): should any of these be V1? The 24 catalogue entries no MPD or backlog line names, `media-file` (needs a new element type), and `versions` (MPD: "Planned later"). Default: not V1.

| Decision | Blocks | Where |
|---|---|---|
| Speech: A (keep off), B (on-device only, recommended) or C (cloud with consent) | A1-T13 enabling | `docs/architecture/speech-privacy-assessment.md` |
| IFP hardware access, or an explicit written exception | A1-T9, A2-T1 D2, ADR-004 final approval | delivery plan §5 |
| ADR-009 AI provider: answer Q1–Q6 (asked 2026-12-07), then approve the measured run (about $13–$115) | Production AI (A3-T7 runs on the test stub until then) | `provider-comparison.md` §5.1 |
| D1 (2026-12-06 tool and ink additions) | A2-T8, A4-T11 except number-line | delivery plan §5 |
| D2 (v1 languages) | A1-T15 part 2 | delivery plan §5 |

## Not started (Architect)

AR-T9 (S1–S8 in CI against the real backend; S1 spec exists, #88), AR-T3 (full lesson-flow E2E), AR-T4 (performance budgets in CI), AR-T5 (security and accessibility review), final 12-item handover package.

## Standing product-owner constraints

- Keep the GitHub repository private; all PR and integration activity stays in it. No public pushes without explicit approval.
- Merge only verified work: green CI on the current head SHA. Never push to `main` or force-push.
- A feature is not complete because its UI exists. No mock data or scripted responses to pass acceptance criteria.
- Report agent-reported and actually-run results separately. Never claim hardware testing that did not happen.
- Preserve existing and uncommitted work (including the uncommitted `README.md` change in the main checkout).
- Do not invent product-owner approval and do not re-ask decided questions. Realtime collaboration and offline-first editing are outside V1; local unsaved-change recovery is required. AI never modifies the canvas without the teacher's action. Privacy-sensitive features stay off until approved.

## Known issues (do not rediscover)

- `gh pr checks --json bucket` is the reliable CI query; `statusCheckRollup.conclusion` can be an empty string.
- Agents must never run `gradlew --stop`: it kills the shared backend on port 8081.
- Testcontainers once failed to start Ryuk (Docker 500) locally; the Docker daemon is shared with `cat-ci-runner`. A rerun passed.
- `git fetch` in worktrees prints "failed to delete .git/worktrees/cat-a1t1, wt-t2: Permission denied". It is harmless (stale worktree metadata).
- Heavy commands go through `bash C:/Users/psanj/.cat-tools/heavy.sh` (two machine-wide slots). The machine has about 15 GB RAM and little headroom.
- A PR that changes `openapi.json` must also commit the regenerated `frontend/packages/api-client/src/generated/openapi.ts` (standing exception, #86).
