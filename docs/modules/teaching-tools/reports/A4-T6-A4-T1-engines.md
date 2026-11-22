# Completion report: A4-T6 engine and A4-T1 geometry core (Wave 2 portion)

> Superseded in part by `stabilization.md`: CR-001 was split into CR-001 to CR-004 on 2026-11-22.

Branch: `agent-4/teaching-tools`. There is no PR yet: A1-T1 has not merged, so this package runs standalone for now.

## Summary

- **Calculator engine** (`src/calculator/`): a tokenizer, a recursive-descent parser and an evaluator, plus a scientific session reducer (Ans, memory, DEG/RAD) and the basic calculator state machine. It also has keyboard mappings for both calculators. It uses no `eval` or `Function`.
- **Geometry core** (`src/geometry/`):
  - angles
  - ruler (edge snapping, draw-along constraint, cm/in ticks, drawing scale)
  - protractor (180° and 360° readings, inner and outer scales, ticks)
  - compass (cumulative sweep, arc polyline within a sagitta tolerance)
  - divider
  - constructions (intersections, bisectors, perpendiculars, SSS triangle, circumcircle and incircle, polygons)
- **Number line** (`src/number-line/`): drift-free ticks, fraction labels, snapping and jump arcs.
- **Timer and stopwatch** (`src/timer/`): timestamp-based, with laps, presets, duration parsing and spoken descriptions for live regions.
- **Instrument interaction** (`src/interaction/`): drag, rotate with snapping, a two-finger rigid gesture, and keyboard nudges.
- **Docs:** `catalogue.md` (draft), the package README, and CR-001.

## Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Evaluator matches the reference table to 1e-10 relative error, including precedence and DEG/RAD | Met | `evaluator.test.ts` › "reference table" (87 cases) |
| Malformed input, division by zero and domain errors return typed errors | Met | `evaluator.test.ts` › "typed errors" (37 cases, plus nesting depth) |
| Lint or test check that the source has no `eval` or `new Function` | Met (test) | `evaluator.test.ts` › "safety: no dynamic code execution" |
| Geometry correct to 1e-6 | Met | `geometry.test.ts`, `geometry-edge-cases.test.ts` |
| Timer accurate within 100 ms over 10 minutes | Met (engine) | `geometry.test.ts` › "countdown is exact over 10 minutes" |
| Widgets: keyboard-only, axe, RTL | **Not started** | Blocked on A1-T2 (`@cat/ui`) |
| Catalogue approved | **Pending** | Architect review |

Commands, run from `frontend/packages/teaching-tools`: `npx vitest run` gives 7 files and 357 tests passing; `npx tsc --noEmit -p tsconfig.json` is clean.

## Files outside owned paths

- `docs/agent-tasks/change-requests.md`: CR-001 only. CLAUDE.md §3 rule 1 sanctions this.

## Known gaps

- There are no UI widgets, no canvas integration and no Playwright specs. Every tool is `availability: 'engine-only'` in `TOOL_CATALOGUE`.
- The tooling is package-local and temporary. There is no ESLint run because the lint config is A1-T1's. There is no committed lockfile.
- The local `Vec2` duplicates what the engine or contracts will export (CR-001 b).
- The divider, the number line and the geometry utilities are outside the current task files (CR-001 c).
- Radian-mode `tan(π/2)` returns a very large finite number. Only degree mode can detect the exact asymptote.
