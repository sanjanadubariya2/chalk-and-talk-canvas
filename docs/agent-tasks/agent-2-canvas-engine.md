# Agent 2: Canvas Engine

Branch: `agent-2/canvas` · Worktree: `C:/Desktop/chalk-and-talk-canvas`
Read first: `CLAUDE.md`, `docs/architecture/canvas-document-schema.md`, `system-architecture.md` §9 (ADR-004), `module-boundaries.md` §3.1

**Files owned:** `frontend/packages/canvas-engine/**`, plus `docs/modules/canvas-engine/**`.

**Contributes, with Architect approval:** `frontend/packages/contracts/src/canvas/**`, which holds the types, Zod schemas, migrations and plugin API interfaces. The Architect reviews and merges these changes.

---

**Wave plan:** Wave 2 (after A1-T1 merges): A2-T1. Do not build engine core (A2-T2) or finalise the renderer before the Architect records the ADR-004 decision.

## A2-T1: Renderer spike and benchmark (Wave 2; gates ADR-004)

**Objective:** confirm or reverse the provisional choice of PixiJS v8 with evidence.

**Scope:**
- Build a throwaway benchmark in `frontend/packages/canvas-engine/spike/`. It is excluded from the package build and deleted or archived after the decision.
- Render the same synthetic board with PixiJS v8 and with Konva:
  - 5,000 and 10,000 `perfect-freehand` strokes
  - 20 textures sized 2,000 × 2,800
  - continuous pan and zoom
  - live inking with pointer events and coalesced events
- Measure fps under pan and zoom, pointer-to-paint latency, memory, bundle size (gzip) and text rendering quality at 25 %, 100 % and 400 % zoom.
- Test on a mid-range laptop and on the lowest-spec device available. Record the hardware for each.
- Record the method and results in `docs/modules/canvas-engine/renderer-spike.md`.
- Write a one-paragraph recommendation.
- **Record only measured numbers.** Automated runs in headless or software-rendered browsers are labelled as such and are not representative of GPU performance. Rows for devices that have not been measured stay empty with "not yet measured". The ADR-004 gate stays open until at least one real-hardware run is recorded.

**Dependencies:** A1-T1, for the workspace skeleton.

**Acceptance criteria:**
- The results table is complete for both renderers on at least one device.
- There is a recommendation against the decision rule in ADR-004.
- The Architect updates ADR-004 to Accepted, or to Reversed in favour of Konva.

**Tests required:** none for the spike code. The benchmark must be reproducible with a documented command.

**Definition of done:** the ADR status is updated and the spike code is excluded from builds.

---

## A2-T2: Engine core

**Objective:** a framework-agnostic engine that loads, renders and mutates a v1 document.

**Scope:**
- **Document store:** an immutable-update model with per-element change sets and selector subscriptions. It lives outside React.
- **`EngineCommands`:** `insertElements`, `updateElements`, `deleteElements`, `reorder` (fractional index), `addPage`, `deletePage`, `reorderPages` and `transaction(fn)`.
- **Undo/redo:** based on inverse patches, with transactions coalescing into single steps.
- **Viewport:** pan, zoom (pinch, wheel and trackpad), zoom-to-fit, and screen↔world transforms.
- **Spatial index:** an `rbush` index for culling and hit-testing.
- **`Renderer` interface:** with the chosen implementation rendering `stroke`, `shape`, `line`, `text` (display only), `image` and page backgrounds.
- **Unknown `custom` elements:** rendered as labelled placeholders and preserved on round-trip.
- **React binding:** `<CanvasView engine>` and `useEngineSelector`.
- **Contracts PR:** the TypeScript types and Zod schemas for canvas v1, plus a JSON Schema export to `contracts/canvas/canvas-document.schema.json`, which the Architect approves.

**Dependencies:** A2-T1 (renderer decision) and A1-T1.

**Acceptance criteria:**
- The engine loads the example document from the schema doc and renders it.
- 5,000 strokes pan at ≥ 55 fps on the reference laptop.
- Undo and redo restore exact document equality.
- Validation rejects documents that break any invariant in schema §5, with readable errors.
- The engine core has no React import, enforced by lint.

**Tests required:**
- Unit tests for commands, undo/redo, fractional ordering, transforms, the spatial index and validation.
- A round-trip test: load, then serialise, gives deep equality, including unknown custom elements.
- A performance regression benchmark, run in CI as a report rather than a gate initially.

**Definition of done:** CLAUDE.md DoD, plus a README with the public API.

---

## A2-T3: Core tools and the plugin API

**Objective:** a usable whiteboard, and a stable extension surface for Agents 4, 5 and 6.

**Scope:**
- Tools: pen and highlighter (pressure, `perfect-freehand`), stroke eraser, select (click and marquee), transform handles (move, resize, rotate), shapes, line and arrow, text (DOM overlay editor), and pan (space-drag and middle mouse).
- Keyboard shortcuts.
- Clipboard within the app.
- Plugin API per module-boundaries §3.1: `registerPlugin`, `ToolDefinition`, `CustomElementDefinition`, `OverlayDefinition` and the `RenderContext` surface.
- Publish the API spec in `docs/modules/canvas-engine/plugin-api.md` **for Architect approval before merge**.

**Dependencies:** A2-T2.

**Acceptance criteria:**
- Every tool works with mouse, touch and pen.
- A sample plugin in tests registers a custom element and a tool without touching engine internals.
- Plugin mutations are undoable.

**Tests required:**
- Unit tests per tool's state machine, using synthetic pointer events.
- A plugin API contract test.
- Playwright: draw, select, move, undo.

**Definition of done:** CLAUDE.md DoD, plus the plugin API doc is approved.

---

## A2-T4: Persistence and autosave

**Objective:** work is never silently lost.

**Scope:**
- A `PersistenceAdapter` interface: `load(boardId) → {doc, revision}` and `save(boardId, doc, revision)`. The shell supplies the HTTP implementation (A1-T4).
- Autosave debounced 2 s after the last change, with a dirty or saving or saved or error status exposed to the UI.
- A `412` conflict surfaced as a typed event.
- A local recovery buffer in IndexedDB, wrapped in try/catch, offered on the next load if newer than the server copy.
- Migrations run on load.

**Dependencies:** A2-T2. For integration it needs A3-T3.

**Acceptance criteria:**
- Killing the tab during an edit loses at most 5 s of work, because recovery is offered.
- The engine never overwrites the server copy after a conflict.

**Tests required:**
- Unit tests with a fake adapter for debounce, conflict and recovery.
- An integration test against the real API in E2E.

**Definition of done:** CLAUDE.md DoD.

---

## Plan update, 2026-11-22

The prototype is a design reference only. Its SVG renderer is not a production renderer, and production uses this engine (module-boundaries §1.2).

### A2-T1 (scope note)
Complete both renderers on D1 (three runs each, in a dedicated browser session). Add **D2 as an IFP-class device**, preferably an Android-based panel browser. If no physical device is available, record D2 as "not yet measured". ADR-004 stays Provisional until D2 is measured.

### A2-core: merge the renderer-independent core (CR-A2-1, approved)
- **Scope:** rebase on A1-T1, start from Agent 1's skeleton (CR-A2-3), use the canonical toolchain, and delete the package-local npm lockfile. Swap the local model types for `@cat/contracts` when AR-T2 lands.
- **Acceptance:** canonical `typecheck`, `lint` and `test` pass in CI; no renderer, React binding or `RenderContext` in the merge.

### A2-T4 (scope note, ADR-020)
Expose the save-status model (`saved`, `saving`, `unsaved`, `offline`, `error`, `conflict`) and recovery events for Agent 1's UI. Local recovery is engine-side; the backend provides only revision semantics.

### A2-T3 (scope note)
`RenderContext` must support dashed vector strokes (for ADR-022 Type 1) and a world-space DOM/WebGL overlay host (for Type 2 and Copilot ghost previews, CR-A6-3). Do not implement solids or 3D objects; those belong to Agent 4. Publish `plugin-api.md` for approval before merge.

### A2-T5: background change and Improve visibility command (ADR-018)
- **Scope:**
  - `setPageBackground` never touches elements.
  - `planVisibility(pageId, targetSurface, mapping)` returns per-element colour changes for content below 3:1. The mapping data is injected from `@cat/ui`; the engine doesn't import it.
  - `previewVisibility(plan)` shows an overlay without changing the document.
  - `applyVisibility(plan)` runs as **one transaction** (one undo step).
- **Acceptance:**
  - Unit tests: a background change leaves every element deep-equal.
  - Planning is pure, and the preview doesn't change the document.
  - Applying and then undoing restores exact equality; cancelling leaves the document identical.

### A2-T6: text styles and core shapes (after AR-T2)
- **Scope:** render `cursive` and `handwritingStyle` through the registry font ids passed in by the shell, falling back as ADR-016 says; render the extended shape enum (CR-A1-5a).
- **Acceptance:** an unknown style falls back without data loss; documents round-trip unchanged.
