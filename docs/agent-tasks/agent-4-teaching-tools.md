# Agent 4: Teaching Tools

Branch: `agent-4/teaching-tools` · Worktree: `C:/Desktop/chalk-and-talk-teaching-tools`
Read first: `CLAUDE.md`, `canvas-document-schema.md` §4.7, `module-boundaries.md` §3.1

**Files owned:** `frontend/packages/teaching-tools/**`, `frontend/e2e/specs/teaching-tools/**`, `docs/modules/teaching-tools/**`.

**Rules:**
- Integrate with the canvas only through the plugin API (A2-T3).
- Use only `@cat/ui` for UI primitives.
- Do not re-implement geometry that the engine exports. If you need a helper, request it from Agent 2.

---

## A4-T1: Tool catalogue, geometry core and timer widget (start after A1-T1; no engine dependency)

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
