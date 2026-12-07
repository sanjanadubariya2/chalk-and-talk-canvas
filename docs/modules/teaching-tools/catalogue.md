# Teaching tools catalogue (draft for Architect review)

Status: **Draft, not approved**. Owner: Agent 4. Part of A4-T1. Every tool is `component`, `engine-only` or `planned` in `src/catalogue.ts`, and a guard test enforces this. `component` (the calculators, timer and stopwatch, A4-T6 and A4-T1, the pendulum and projectile simulations, A4-T8, and the dice, name picker and team points, A4-T9) means the widget is built and tested but the shell does not mount it yet; see `widgets.md`. Ownership is decided (**ADR-012**, CR-002/CR-003 approved): Agent 4 owns the divider, the number line and the teaching constructions; generic geometry belongs to Agent 2. Mathematical direction is left to right in every locale (**ADR-013**). Escape closes the panel and never clears (**ADR-014**). The number-line `customType` is still a proposal (**CR-004**). This catalogue still needs the Architect's review and approval before any tool is marked available. The Architect must approve the proposed `customType` entries before they go into `canvas-document-schema.md` §4.7.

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
| Function graph | custom element (proposed, A4-T3) | see schema §4.7 | — | `CustomElementDefinition` |
| 3D solid drawing and net (**ADR-022 Type 1**) | **custom element (proposed)** `teaching-tools/solid` | A 2D vector drawing of a cube, cuboid, prism, pyramid, cylinder, cone, sphere, hemisphere or octahedron in an oblique, isometric or elevated view, hidden edges dashed or left out. Or its net, with fold lines dashed. Not interactive 3D: rotating needs Type 2. | `src/solids/` (plugin implemented, A4-T7) | `CustomElementDefinition`, `RenderContext.path` with `dash: [on, off]`, `describe`; an edit form needs `openEditor` |
| Dice, name picker and teams, team points (A4-T9) | widget | Dice (1–4, D4 to D20) and a random whole number in a range, from Web Crypto without modulo bias; names kept only in memory, picked at random or split into balanced teams; a 2–8 team scoreboard with +1 and −1. See `classroom.md`. | `src/classroom/` | none (slot or tool window) |
| Spotlight and screen shade (A4-T9) | board overlay (component) | Darken all but a movable circle; cover the board and reveal it step by step, from the top or the left. See `classroom.md`. | `src/board-overlays/` | the shell's board overlay host (CR-A4-7, module-boundaries §3.2) |
| Pendulum and projectile simulations (**ADR-022 Type 3**, A4-T8) | widget | Release or Launch, Pause, Resume, Step, Reset; labelled number fields and gravity presets; the picture has a text name with the current state; low-power and reduced-motion refresh rates. See `simulations.md`. | `src/simulations/physics.ts` | none (slot or tool window) |
| 3D model (**ADR-022 Type 2**) | custom element (proposed, A4-T4) `teaching-tools/model-3d` | A still picture on the board; opening it gives one live Three.js view to rotate and zoom with pointer or keyboard. Built-in models only in version 1 (solids, molecules, planets, a graticule globe), generated in code. See `proposals/model-3d-custom-element.md`. | — (blocked on the overlay host) | `CustomElementDefinition`, `RenderContext.bitmap`, `zoomDependent`, `invalidate`, overlay host (§8), `openEditor` |
| Maths (LaTeX) | custom element (proposed, A4-T5) | see schema §4.7 | — | `CustomElementDefinition` |

## Proposed new `customType`

`teaching-tools/number-line`, `customVersion: 1`. The full proposal, superseding the earlier sketch, is in `proposals/number-line-custom-element.md` (CR-004). It persists mathematical configuration only, with no generated ticks and no direction field.

`teaching-tools/solid`, `customVersion: 1` (A4-T7, ADR-022 Type 1). The proposal is in `proposals/solid-custom-element.md`. The plugin is implemented against the approved plugin API. The `customType` still needs the Architect's approval into schema §4.7.
