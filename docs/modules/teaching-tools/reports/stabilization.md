# Stabilization report: @cat/teaching-tools engines

Date: 2026-11-22. Branch: `agent-4/teaching-tools` (uncommitted). There was no production UI or canvas work in this pass.

## Changes

| # | Request | Result |
|---|---|---|
| 1 | Radian tan asymptote | **Resolved.** The root cause: `pi/2` evaluates to the double nearest π/2, so `Math.tan` gave ±1.6e16. Arguments within 4 ulps of a multiple of `Math.PI/2` (for \|x\| ≤ 1e6) are now treated as exact. `tan` at odd multiples returns a `domain` error, and `sin`/`cos` return exact 0 or ±1. New tests (`radian-trig.test.ts`, 35 cases) cover: π/2, 3π/2 and other odd multiples; ±1 ulp; δ = 1e-3, 1e-6, 1e-10 either side of π/2 and 3π/2 (±1/δ to 1e-5, correct sign); δ = 1e-14 (finite, not snapped); ordinary arguments unchanged; large-argument cut-off. |
| 2 | Precision documentation | `numerical-precision.md`: assumptions, tested guarantees, every tolerance and why, plus the trig trade-off. Geometry tolerances are now named constants in `src/shared/tolerances.ts`, with the same values (no behaviour change). Documenting found and fixed one weakness: `polygonArea` lost about 1e-4 at 1e6 coordinates and now works relative to the first vertex. Precision-envelope tests were added. |
| 3 | Reconcile `Vec2` | **CR-002** filed with concrete questions and a recommendation. No shared contracts were touched. `vec2.ts` remains a package-local draft. |
| 4 | Ownership decisions | **CR-003** filed, one decision per item: divider, number line, and geometry utilities (split into generic primitives vs teaching constructions, flagging the conflict with CLAUDE.md §3.4). **CR-004** filed for the number-line `customType`. No decision has been made yet. |
| 5 | Accessibility preparation | `accessibility.md` covers keyboard (K1–K5), screen readers (S1–S8), focus (F1–F6), pointer (P1–P3), right-to-left (R1–R5), and 22 React Testing Library and axe test cases with stable IDs. Engine support was added for Arabic and Persian keyboard digits (`normalizeKey`, 4 tests). |
| 6 | Engine-only marking | Unchanged: every tool is still `engine-only` or `planned`. A new guard test (`catalogue.test.ts`) fails if any tool is marked otherwise. The catalogue stays a draft and is not approved. |
| 7 | Workspace readiness | `workspace-integration.md` gives the current-state table, the facts verified for the merge, and nine steps. CR-001 was rewritten as a focused request to Agent 1. The standalone tests are kept. |

## Test results

From `frontend/packages/teaching-tools`:
- `npx vitest run`: **10 files, 403 tests, all passing** (was 7 files, 357 tests).
- `npx tsc --noEmit -p tsconfig.json`: clean.
- Lint: not run, because there is no workspace config until A1-T1.

## Unresolved CRs (all Open)

| CR | Owner | Decision needed |
|---|---|---|
| CR-001 | Agent 1 + Architect | Workspace dependency versions, merging the skeleton, and the Wave 3 test tooling (axe helper) |
| CR-002 | Architect + Agent 2 | Where `Vec2` and the vector helpers live; whether Agent 4 may keep private helpers |
| CR-003 | Architect (+ Agent 2) | Ownership of the divider, number line and geometry utilities; backlog tasks for their UI |
| CR-004 | Architect | Approve the `teaching-tools/number-line` customType (needs CR-003 b first) |

Also open: catalogue approval (A4-T1), the Escape-key panel convention (accessibility F3, with Agent 1), and the number-line direction in RTL locales (product owner, R4).

## Integration dependencies

| Next step | Blocked on |
|---|---|
| Canonical workspace, lint, CI | A1-T1 merged; CR-001 |
| Calculator, timer and stopwatch widgets (Wave 3) | A1-T2 (`@cat/ui`) and the panel conventions |
| Ruler, protractor, compass and divider on the canvas (A4-T2) | An approved A2-T3 plugin API; CR-002; CR-003 a |
| Number-line element | CR-003 b, CR-004, A2-T3 |
| Removing the duplicate geometry | CR-002, CR-003 c |

## Files outside owned paths

`docs/agent-tasks/change-requests.md` only: CR-001 rewritten, CR-002 to CR-004 added. CLAUDE.md §3 rule 1 sanctions this.
