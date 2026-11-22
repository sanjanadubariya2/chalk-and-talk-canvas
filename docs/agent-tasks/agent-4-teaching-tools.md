# Agent 4: Teaching Tools

Branch: `agent-4/teaching-tools` · Worktree: `C:/Desktop/chalk-and-talk-teaching-tools`
Read first: `CLAUDE.md`, `canvas-document-schema.md` §4.7, `module-boundaries.md` §3.1

**Files owned:** `frontend/packages/teaching-tools/**`, `frontend/e2e/specs/teaching-tools/**`, `docs/modules/teaching-tools/**`.

**Rules:**
- Integrate with the canvas only through the plugin API (A2-T3).
- Use only `@cat/ui` for UI primitives.
- Do not re-implement geometry that the engine exports. If you need a helper, request it from Agent 2.

---

**Wave plan:**
- **Wave 2** (after A1-T1 merges): confirm the A1-T1 package skeleton, then A4-T6 calculator engines, and the A4-T1 catalogue and geometry core ("prepare measurement tools").
- **Wave 3** (after A1-T2): calculator widgets and the timer widget.
- **Canvas integration** (A4-T2 onward) waits for the Architect-approved plugin API from A2-T3. Do not integrate with the canvas before then.

---

## A4-T6: Calculator and scientific calculator (Wave 2 engine; Wave 3 widgets)

**Objective:** classroom calculators that teachers can open on a board, with an evaluation core that is correct and safe.

**Scope:**
- A pure TypeScript engine in `src/calculator/`, with no DOM or renderer dependencies:
  - A basic calculator state machine: digits, decimal point, the four operations, percent, sign change, clear and clear entry, and the usual chaining semantics. Document them.
  - A scientific expression evaluator built on a tokenizer and parser: precedence, parentheses, unary minus, powers, roots, `sin`/`cos`/`tan` and their inverses, `ln`/`log`, factorial, `π` and `e`, degree and radian modes, and memory functions.
  - **No `eval`, `Function` or dynamic code execution.** Invalid input returns a typed error result. It never throws to the UI.
  - Floating-point display rules that are documented, for example rounding to 12 significant digits so `0.1 + 0.2` displays `0.3`.
- Widgets (Wave 3, needs A1-T2): basic and scientific calculator panels built only from `@cat/ui`, fully keyboard-operable, with an accessible live region for the result. They are exported as slot contributions behind the `teachingTools` flag. Calculators are not persisted to the document (a *tool or overlay* in catalogue terms).
- Add both calculators to the A4-T1 catalogue.

**Dependencies:** A1-T1 for the engine. A1-T2 for the widgets.

**Acceptance criteria:**
- The evaluator matches a table of reference results to 1e-10 relative error, including precedence and degree/radian cases.
- Malformed expressions, division by zero and domain errors (for example `sqrt(-1)`, `ln(0)`) return clear typed errors.
- A lint or test check confirms the calculator source contains no `eval` or `new Function`.
- The widgets work with keyboard only and pass an axe check.

**Tests required:**
- Exhaustive unit tests for the tokenizer, parser, evaluator and basic calculator state machine.
- RTL tests and an axe check for the widgets (Wave 3).

**Definition of done:** CLAUDE.md DoD.

---

## A4-T1: Tool catalogue, geometry core and timer widget (Wave 2 for catalogue and geometry; Wave 3 for the timer UI; no engine dependency)

**Objective:** deliver the parts of teaching tools that do not depend on the engine, and design the rest.

**Scope:**
- `docs/modules/teaching-tools/catalogue.md`: for each tool (ruler, protractor, set square, compass, timer and stopwatch, function graph, math/LaTeX, 3D model viewer), specify:
  - its interaction design
  - whether it is a *tool or overlay* (not persisted) or a *custom element* (persisted, with a proposed `data` schema)
  - its required plugin API capabilities
- The Architect approves the proposed `customType` entries into the schema doc.
- A pure TypeScript geometry module in `src/geometry/`: snapping a point to a ruler edge, angle measurement, arc generation for the compass, and protractor angle readout. It has no DOM and no renderer dependencies.
- A timer and stopwatch widget (React plus `@cat/ui`): start, pause and reset, presets, an optional audible alert behind a user gesture, and an accessible live region. It is exported as a slot contribution for `board.toolbar` or `board.panel.bottom`.

**Dependencies:** A1-T1. A1-T2 is needed for the widget UI.

**Acceptance criteria:**
- The catalogue is reviewed and approved.
- The geometry functions are correct to 1e-6.
- The timer is accurate to within 100 ms over 10 minutes, because it is computed from timestamps rather than by counting ticks.
- The timer is fully keyboard-operable.

**Tests required:**
- Exhaustive unit tests for the geometry module.
- RTL tests for the timer, using fake timers.
- An axe check.

**Definition of done:** CLAUDE.md DoD. The widget is mounted only behind the `teachingTools` flag until the shell exposes it.

---

## A4-T2: Ruler, protractor and compass on the canvas

**Objective:** instruments that constrain ink to precise lines and arcs.

**Scope:**
- An engine plugin registering:
  - overlays: draggable and rotatable instruments
  - tools: "draw along ruler" and "compass arc"
- The output is normal `stroke` or `line` elements, created through `EngineCommands`.

**Dependencies:** A2-T3 (approved plugin API) and A4-T1.

**Acceptance criteria:**
- Lines drawn along the ruler are straight to within 0.5 world units.
- Compass arcs have the correct radius.
- The instruments work with touch and pen.
- All resulting marks are undoable.

**Tests required:**
- Plugin unit tests with an engine test harness.
- A Playwright spec under `e2e/specs/teaching-tools/`.

**Definition of done:** CLAUDE.md DoD.

---

## Later tasks

- **A4-T3:** the function graph custom element
- **A4-T4:** the 3D model viewer, a Three.js custom element with a DOM or WebGL overlay that is lazy-loaded and uses GLB assets through A3-T4
- **A4-T5:** the math/LaTeX element

---

## Plan update, 2026-11-22

- **Before merging:**
  - Revert your edits to Architect-owned files (CR-AR-1). ADR-012 to ADR-014 are recorded on `main` as *pending confirmation*.
  - Drop your worktree copy of `change-requests.md`. Your requests are now CR-A4-1 to CR-A4-4.
  - Align to the canonical toolchain (CR-A4-1).
- The prototype's tools are design references. Production tools use the real plugin API, not the prototype's SVG renderer.

### A4-T7: Type 1, 2D drawings of 3D solids (ADR-022)
- **Scope:**
  - A `teaching-tools/solid` custom element: solid kind (cube, cuboid, sphere, hemisphere, cone, cylinder, pyramids, prisms, octahedron), dimensions, projection preset, hidden edges dashed.
  - Nets of solids, with fold lines dashed.
  - Drawn as 2D vectors through `RenderContext`. **Not** labelled interactive.
- **Depends on:** A2-T3, AR-T2 (`dataSchema` approval).
- **Acceptance:**
  - Hidden-edge correctness is tested per solid and preset.
  - Editable dimensions; PNG and SVG export; round-trip.
  - The catalogue lists it as Type 1.

### A4-T4 (revised): Type 2, interactive 3D objects
- **Scope:**
  - A `teaching-tools/model-3d` element (`builtinModelId` or `assetId`, `cameraState`) for the solids explorer, molecules, planets and globe.
  - Three.js, lazy-loaded, in the engine overlay host.
  - Only one live WebGL view at a time; the others show a still.
  - A licence record for every bundled model or texture.
- **Acceptance:**
  - Rotate and zoom by touch, pen, mouse and keyboard.
  - ≥ 30 fps on the reference laptop; IFP figure recorded when hardware is available.
  - Not in the shell's initial bundle.
  - Reduced-motion support.

### A4-T8: Type 3, educational simulations
- **Scope:**
  - Pendulum (length, amplitude, gravity or planet; measured period against the formula).
  - Projectile (speed, angle, height, gravity; range, maximum height, flight time; trajectory).
  - Documented equations and numerical method.
  - Play, pause, reset and step; place the results on the board as ordinary elements.
- **Acceptance:**
  - Pendulum period within 1 % of 2π√(L/g) for amplitudes ≤ 5°, and within 0.5 % of a reference integration up to 60°.
  - Projectile outputs match the analytic formulas to 1e-6 relative error.
  - Keyboard-operable; reduced motion; low-power mode.

### A4-T9: media and classroom widgets
- **Scope:** screen recording and document camera (browser APIs, local only; honest permission errors), plus dice, name picker (names stay on the device), team points, spotlight and shade.
- **Acceptance:** no fake success when permission is denied; works within the A1-T6 tool windows.

### A4-T10: Insert-format builders
- **Scope:** table, mind map, tree, process flow, cycle, timeline, Venn, T-chart and templates, built as ordinary core elements through `EngineCommands`. Publish the layout specification so Agent 3's AI layouts match.
- **Acceptance:** output is editable core elements; one undo step per insert.
