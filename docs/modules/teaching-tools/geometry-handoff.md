# Generic geometry hand-off: Agent 4 → Agent 2 (ADR-012)

Status: **Open**, waiting on A2-T3. Owner of this note: Agent 4. Owner of the code after hand-off: Agent 2.

Under ADR-012, generic geometry belongs to `@cat/canvas-engine`. Agent 4 has working, tested implementations that its instruments depend on. They now live **package-private** in `frontend/packages/teaching-tools/src/transitional/` and are **not exported**; `public-api.test.ts` enforces this. Agent 2 is free to adopt, adapt or replace them. Agent 4 only needs the behaviour below to be available from the engine's public `index.ts`.

## What Agent 4 needs from the engine export

Conventions (schema §2): y-down world space; angles in radians, clockwise on screen.

| Function | Signature | Behaviour Agent 4 relies on |
|---|---|---|
| `Vec2` | `{ readonly x: number; readonly y: number }` | `readonly` is preferred; plain fields are fine |
| `vec`, `add`, `sub`, `scale`, `dot`, `cross`, `length`, `distance`, `lerp`, `perp` | as named | `cross` is the z-component (positive = clockwise on screen); `perp` rotates 90° clockwise on screen |
| `fromAngle(angle, len = 1)`, `angleOf(v)` | | `angleOf` is in (−π, π], via `atan2(y, x)` |
| `normalize(v)` | `Vec2 \| null` | null for the zero vector (no NaN) |
| `rotateAbout(p, pivot, angle)` | | |
| `TAU`, `degToRad`, `radToDeg` | | |
| `normalizeRadians`, `normalizeDegrees` | | [0, 2π) and [0, 360); never returns −0 or 2π |
| `signedAngleDelta(from, to)` | | shortest rotation, in (−π, π] |
| `Line`, `lineThrough(a, b)`, `midpoint(a, b)` | `Line = { point, direction }` | direction need not be unit length |
| `intersectLines(l1, l2)` | `Vec2 \| null` | null when parallel (sine of the angle < 1e-12) |
| `intersectSegments(a1, a2, b1, b2)` | `Vec2 \| null` | endpoints are inclusive (1e-12 parametric slack) |
| `perpendicularFoot(p, a, b)`, `distanceToLine(p, a, b)` | `… \| null` | null when a = b |
| `distanceToSegment(p, a, b)` | `number` | a degenerate segment means distance to a |
| `polygonArea(points)` | `number ≥ 0` | **translation-invariant**: precision must not degrade at coordinates of about 1e6 |
| `polygonPerimeter(points)`, `lineToSegment(line, halfLength)` | | |

Tolerances and their rationale: `numerical-precision.md` §3. Tests that cover this behaviour, which Agent 2 can port: `src/geometry/geometry.test.ts`, `src/geometry/geometry-edge-cases.test.ts` (sections "angles", "constructions: degenerate cases", "precision envelope").

## Adoption steps (Agent 4, after A2-T3 is approved)

1. Add `@cat/canvas-engine` to `@cat/teaching-tools` dependencies.
2. Replace imports of `../transitional/vec2` and `../transitional/engine-geometry` with `@cat/canvas-engine`.
3. Switch the public type exports (`Vec2`, `Line`) to re-export the engine's types.
4. Delete `src/transitional/`. Keep the precision-envelope tests, re-pointed at the engine export, as an integration check.
5. If an engine signature differs, add a thin adapter inside the teaching modules. Don't reintroduce a copy.
