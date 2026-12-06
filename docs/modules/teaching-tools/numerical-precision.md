# Numerical precision and tolerances: @cat/teaching-tools

Status: **Draft for Architect review**. Owner: Agent 4. Every tolerance named below lives in `frontend/packages/teaching-tools/src/shared/tolerances.ts`. Change it there and in this document together.

## 1. Assumptions

| # | Assumption | Consequence if violated |
|---|---|---|
| A1 | All arithmetic is IEEE-754 double precision (`Number.EPSILON` ≈ 2.22e-16). There is no arbitrary-precision library. | — |
| A2 | World coordinates have magnitude ≤ **1e6**. This matches the practical extent of a board; the schema rounds to 2 dp on save. | Above about 1e9 the absolute error of a coordinate (about \|x\|·ε ≥ 2e-7) exceeds the 1e-6 accuracy target. |
| A3 | Lengths and radii being measured are ≥ **1e-3** world units, which is far below a visible pixel. | Relative tolerances (for example the tangent test) stop being meaningful for sub-micro-unit shapes. |
| A4 | Persisted output is rounded to 2 decimal places by the engine (schema §2). | Accuracy beyond 0.005 world units is not observable after a save. The 1e-6 target is for in-memory computation and chaining. |
| A5 | Angles from the canvas are in radians, clockwise on screen. Student-facing readings are in degrees, counter-clockwise on screen. | — |

## 2. Accuracy guarantees (tested)

| Area | Guarantee | Test evidence |
|---|---|---|
| Geometry functions | Correct to **1e-6** absolute for inputs within A2/A3 (A4-T1 criterion) | `geometry.test.ts`, `geometry-edge-cases.test.ts` |
| Coordinates far from the origin | Constructions at an offset of 1e6 match the origin-based results to 1e-6; polygon area to 1e-8 | `geometry-edge-cases.test.ts` › "precision envelope" |
| Compass arcs | Every vertex lies on the circle to 1e-6. The chord sagitta is ≤ `tolerance` (default 0.25 world units) | "compass: arcs" |
| Ruler draw-along | The output segment lies exactly on the edge direction (1e-6 on angle) | "ruler: snaps to the edge…" |
| Scientific evaluator | Matches the reference table to **1e-10 relative** error (A4-T6 criterion) | `evaluator.test.ts` › reference table |
| Display | Results are shown at 12 significant digits, so floating-point noise below 1e-12 relative is never shown | `number-format`, "display rule" tests |
| Timer | Exact to the millisecond for any tick rate, because it is computed from timestamps. The 100 ms per 10 minutes criterion is easily met | "countdown is exact over 10 minutes" |

Design choice: `polygonArea` (used by `incircle` and `triangleAngles`; currently in the package-private `src/transitional/engine-geometry.ts`, moving to Agent 2 under ADR-012) computes relative to the first vertex. Agent 2's replacement must keep this property; the hand-off spec includes the test. A plain shoelace sum over absolute coordinates loses about 1e-4 of area at coordinates of 1e6, from cancellation in cross products of about 1e12.

## 3. Tolerance constants

| Constant | Value | Used in | Meaning and rationale |
|---|---|---|---|
| `TRIG_SNAP_ULPS` | 4 | evaluator (radian trig) | See §4. |
| `TRIG_SNAP_MAX_ARGUMENT` | 1e6 | evaluator | Above this, 4 ulps of \|x\| is about 1e-9 or more and snapping could catch non-special inputs, so raw `Math` results are used. |
| `PARALLEL_SINE_TOLERANCE` | 1e-12 | `intersectLines` | Lines whose directions differ by less than about 1e-12 rad are parallel. At A2 extents such an intersection would be more than 1e12 units away. Tested: 1e-9 rad intersects, 1e-13 rad is parallel. |
| `SEGMENT_PARAMETER_TOLERANCE` | 1e-12 | `intersectSegments` | Makes shared endpoints count as intersecting despite rounding. |
| `CONTACT_TOLERANCE` | 1e-9 world units | circle–circle and line–circle | Circles that just touch are not reported as missing each other because of rounding. |
| `TANGENT_RELATIVE_TOLERANCE` | 1e-9 × max(1, r²) | circle intersections | When h² is below this, the two intersection points merge into one tangent point. |
| `DEGENERATE_AREA` | 1e-12 units² | `incircle`, `triangleAngles` | Collinear points give null rather than NaN or infinite radii. |
| `ZERO_LENGTH` | 1e-12 | `angleBisector` | Detects a straight angle (opposite unit vectors). |
| `ANGLE_TOLERANCE_RAD` | 1e-9 rad | `isFullCircle` | — |
| `ANGLE_TOLERANCE_DEG` | 1e-9° | 180° protractor arc ends | Readings of 180° and 0° (or 360° − ε) count as on-scale. |
| `COUNT_SLACK` | 1e-9 | divider `countSpans`, number-line tick range, rotation-step keys | Stops floor and ceil miscounting exact multiples (0.9 / 0.3 → 3). |

Display and formatting slack (not geometric decisions):
- `rulerTicks` uses (1 + 1e-12) on the tick count.
- `niceStep` uses (1 − 1e-12).
- `decimalsForStep` uses 1e-9.
- `formatClock` and `describeDuration` use 1e-9 ms before floor or ceil.

Each one only stops an exact boundary value from rounding the wrong way.

## 4. Radian-mode trig at multiples of π/2 (resolved)

**Problem.** Typing `pi/2` yields `Math.PI / 2`, the double nearest π/2, which is about 6e-17 below π/2. A plain `Math.tan` therefore returned ±1.6e16 for `tan(pi/2)` (5.4e15 for `3pi/2`) instead of "undefined". It also gave `sin(pi)` = 1.2e-16 and `cos(pi/2)` = 6.1e-17, which display as residue.

**Fix.** Let n = round(x / (π/2)). If |x − n·(π/2)| ≤ `TRIG_SNAP_ULPS` · ε · max(1, |x|) and |x| ≤ `TRIG_SNAP_MAX_ARGUMENT`, then x is treated as exactly n·π/2:

- sin and cos return exact 0 or ±1.
- tan returns 0 at even n, and a `domain` error ("tan is undefined at π/2 + kπ") at odd n.

Measured: `pi/2`, `3pi/2`, `3*pi/2`, `-pi/2`, `5pi/2` and `101pi/2` all land at distance **0** from n·`Math.PI/2`. Four ulps allows for one or two further rounding steps.

**What is not snapped.** Inputs deliberately near the asymptote are computed normally:
- `tan(pi/2 ∓ 1E-3 … 1E-10)` returns ±1/δ to 1e-5 relative, with the correct sign on each side of π/2 and 3π/2.
- `tan(pi/2 ∓ 1E-14)` returns about ±1e14. At that distance x itself is only representable to about 1%, so only sign and magnitude are tested.
- Ordinary arguments return exactly `Math.tan(x)`.

**Trade-off (accepted).** An input within about 4 ulps of an odd multiple of π/2 is reported as undefined even if a user intended it as "very close to". Its true tangent would exceed about 1e15 in magnitude, beyond what the 12-digit display can meaningfully show.

Tests: `src/calculator/radian-trig.test.ts`.

Degree mode was already exact (reduction mod 360, with exact tables at multiples of 30° and 45°).
