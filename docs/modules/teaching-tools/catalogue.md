# Teaching tools catalogue (draft for Architect review)

Status: **Draft, not approved**. Owner: Agent 4. Part of A4-T1. Every tool is `component`, `engine-only` or `planned` in `src/catalogue.ts`, and a guard test enforces this. `component` (the calculators, timer and stopwatch, A4-T6 and A4-T1) means the widget is built and tested but the shell does not mount it yet; see `widgets.md`. Ownership is decided (**ADR-012**, CR-002/CR-003 approved): Agent 4 owns the divider, the number line and the teaching constructions; generic geometry belongs to Agent 2. Mathematical direction is left to right in every locale (**ADR-013**). Escape closes the panel and never clears (**ADR-014**). The number-line `customType` is still a proposal (**CR-004**). This catalogue still needs the Architect's review and approval before any tool is marked available. The Architect must approve the proposed `customType` entries before they go into `canvas-document-schema.md` §4.7.

Kinds:
- **widget**: a DOM panel in a shell slot. It is not persisted.
- **overlay**: an instrument drawn in world space. It is not persisted. The marks it helps make persist as `stroke` or `line` elements.
- **custom element**: persisted in the document as `type: 'custom'`.

| Tool | Kind | Interaction design | Engine (done) | Plugin API capabilities needed |
|---|---|---|---|---|
| Basic calculator | widget (`board.panel.bottom` or floating) | Button grid plus physical keyboard (`basicKeyToAction`). The result goes in an `aria-live="polite"` region. | `basicReducer` | none (slot only) |
| Scientific calculator | widget | An expression field, function keys, a DEG/RAD toggle, MC/MR/MS/M+/M−, Ans. Enter evaluates. Typed errors are shown inline. | `scientificReducer`, `evaluateExpression` | none (slot only) |
| Stopwatch | widget (`board.toolbar` popover or `board.panel.bottom`) | Start/pause, lap, reset. Space and Enter work on the focused buttons. Elapsed time is announced on pause and lap only, not every tick. | `src/timer` | none |
| Timer (countdown) | widget | Presets (30 s to 15 min), typed duration (`parseDuration`), +1 min, an optional chime that is enabled only after a user gesture. The live region announces "1 minute left" and "Time's up". | `src/timer` | none |
| Ruler and scale | overlay | One finger drags it, the rotate handle or two fingers rotate it (15° snap), and arrows and `[` `]` move or rotate it when focused. Drawing near the edge snaps to a straight line. A scale selector (for example 1:50) shows real lengths. | `ruler.ts`, `instrument-pose.ts` | overlay in world space, pointer capture, a "draw along" tool, `insertElements` (line or stroke), current zoom (for tick density) |
| Protractor 180°/360° | overlay | Drag, rotate, and a pointer arm that reads outer and inner scales live. Two arms measure the angle between them. | `protractor.ts` | overlay, pointer capture, optional `insertElements` for marked rays |
| Compass | overlay | Place the needle, drag to set the radius, then sweep to draw. The arc stays at the locked radius and can go past 180° up to a full circle. | `compass.ts` (`beginArc`, `updateArc`, `arcPoints`) | overlay, a "compass arc" tool, `insertElements` (stroke, at most 5,000 points) |
| Divider | overlay | Set the span from two points, then transfer it or step it off along a direction. | `divider.ts` | overlay, `insertElements` (point marks or short lines) |
| Teaching constructions | library | Used by the instruments and by future "construct" commands (bisectors, perpendiculars, SSS triangle, circumcircle and incircle, regular polygons). Generic primitives they build on come from `@cat/canvas-engine` (ADR-012). | `constructions.ts` | Engine generic-geometry export (A2-T3) |
| Number line | **custom element (proposed)** | A placeable line with a range, a step, fraction or decimal labels, and hop arcs for + and −. | `number-line.ts` | `CustomElementDefinition`, hit-test, an edit overlay |
| Function graph | **custom element (proposed)** `teaching-tools/function-graph` (A4-T3) | One to six curves y = f(x) in their own colours, with the equations written in those colours. Optional grid, numbers on the axes, x and y windows. Expressions use the calculator parser (no `eval`). | `src/function-graph/` (plugin implemented, A4-T3) | `CustomElementDefinition`, `RenderContext.path` and `text`, `describe`; an edit form needs `openEditor` |
| 3D solid drawing and net (**ADR-022 Type 1**) | **custom element (proposed)** `teaching-tools/solid` | A 2D vector drawing of a cube, cuboid, prism, pyramid, cylinder, cone, sphere, hemisphere or octahedron in an oblique, isometric or elevated view, hidden edges dashed or left out. Or its net, with fold lines dashed. Not interactive 3D: rotating needs Type 2. | `src/solids/` (plugin implemented, A4-T7) | `CustomElementDefinition`, `RenderContext.path` with `dash: [on, off]`, `describe`; an edit form needs `openEditor` |
| 3D model (**ADR-022 Type 2**) | custom element (proposed, A4-T4) `teaching-tools/model-3d` | A still picture on the board; opening it gives one live Three.js view to rotate and zoom with pointer or keyboard. Built-in models only in version 1 (solids, molecules, planets, a graticule globe), generated in code. See `proposals/model-3d-custom-element.md`. | — (blocked on the overlay host) | `CustomElementDefinition`, `RenderContext.bitmap`, `zoomDependent`, `invalidate`, overlay host (§8), `openEditor` |
| Maths (LaTeX) | **custom element (proposed)** `teaching-tools/math` (A4-T5) | A typeset formula from a closed TeX subset (fractions, roots, scripts, brackets, Greek letters, common symbols), sized to its formula and fitted on resize. Spoken in words by `describe`. | `src/math/` (plugin implemented, A4-T5) | `CustomElementDefinition`, `RenderContext.text` and `path`, `describe`; italic needs `TextStyle.italic` (CR-A4-6); an edit form needs `openEditor` |

## Proposed new `customType`

`teaching-tools/number-line`, `customVersion: 1`. The full proposal, superseding the earlier sketch, is in `proposals/number-line-custom-element.md` (CR-004). It persists mathematical configuration only, with no generated ticks and no direction field.

`teaching-tools/function-graph`, `customVersion: 1` (A4-T3). The proposal is in `proposals/function-graph-custom-element.md`. The plugin is implemented against the approved plugin API. The §4.7 row still says "Proposed" and needs the Architect's approval.

`teaching-tools/math`, `customVersion: 1` (A4-T5). The proposal is in `proposals/math-custom-element.md`. The plugin is implemented against the approved plugin API. Approved into §4.7 (Architect, 2026-12-07, PR #76).

`teaching-tools/solid`, `customVersion: 1` (A4-T7, ADR-022 Type 1). The proposal is in `proposals/solid-custom-element.md`. The plugin is implemented against the approved plugin API. The `customType` still needs the Architect's approval into schema §4.7.
