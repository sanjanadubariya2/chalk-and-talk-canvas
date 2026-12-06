# @cat/canvas-engine

Owner: Agent 2. The canvas engine for Chalk-and-Talk Canvas: a renderer-independent core plus a PixiJS view layer.

> **Status (A2-T2, 2026-12-06).** The core and the view layer (renderer, controller, `<CanvasView>`) are implemented. **ADR-004 is still Provisional:** real-panel validation (D2, real-pen latency, A1-T9) is outstanding, so **nothing here is production-ready**. Document types come from `@cat/contracts`. The plugin API is **approved (2026-12-06)** in `docs/modules/canvas-engine/plugin-api.md`; it is exported by the A2-T3 implementation PR, not yet. Persistence (A2-T4) is implemented; its adapter, error and state types are **Approved 2026-12-06** (`docs/modules/canvas-engine/persistence.md`). Design: `docs/modules/canvas-engine/engine-architecture.md`. Measurements: `docs/modules/canvas-engine/renderer-spike.md`.

## Entry points

| Import                    | Contents                                                                                                                                      | Environment                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `@cat/canvas-engine`      | The core: model, geometry, store, commands, undo/redo, input routing, tools, selection, pages, persistence                                    | DOM-free (`tsconfig.json`, `lib: ["ES2023"]`)                     |
| `@cat/canvas-engine/view` | `PixiRenderer`, `CanvasController`, `<CanvasView>`, `useEngineSelector`, text layout and measurement, resolution helpers, browser persistence | Browser (`tsconfig.view.json`). Lazy-load it with the board page. |

## Commands (from `frontend/`)

```
pnpm install
pnpm test                                        # workspace Vitest (core tests run in node, view tests in jsdom)
pnpm --filter @cat/canvas-engine typecheck       # core (no DOM) and view tsconfigs
pnpm lint                                        # workspace ESLint + Prettier
pnpm --filter @cat/canvas-engine spike:build     # benchmark pages (throwaway; see spike/README.md)
pnpm --filter @cat/canvas-engine spike:preview   # http://127.0.0.1:4789/
```

## Core API (`@cat/canvas-engine`)

| Area        | Exports                                                                                                                                                                                                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model       | schema v1 types (re-exported from `@cat/contracts`), `LIMITS`, `validateDocument`, `validateElement`, `validatePage`, `formatIssues`, `serializeDocument`, `toJson`, `createDocument`, `createPage`, `createUuidV7Generator`                                                            |
| Geometry    | vector and box math, `localBox`, `worldBounds`, `shapeOutline`, `sampleCatmullRom`, `toLocalFrame`, `hitTestElement`, `marqueeHitsElement`, `eraserSegmentHitsStroke`, `pickTopmost`, `GeometryContext` (inject `measureText`, `customGeometry`)                                        |
| Spatial     | `SpatialIndex` (rbush, per page)                                                                                                                                                                                                                                                        |
| Ordering    | `reorderIndices`, `indicesOnTop`, `indexBetween`, `pageElementsInOrder`                                                                                                                                                                                                                 |
| Viewport    | `screenToWorld`, `worldToScreen`, `panBy`, `zoomTo`, `zoomBy`, `zoomToFit`, `applyWheel`, `applyPinch`, `visibleWorldBox`                                                                                                                                                               |
| Store       | `DocumentStore` (`apply`, `replace`, `subscribe`, `select`, batching), `applyPatches`, `Patch`, `ChangeSet`                                                                                                                                                                             |
| Commands    | `EngineCommands` (insert/update/delete/reorder/group/ungroup, page commands, `transaction`, `beginLiveEdit`, `undo`/`redo`), `CommandError`, `History`                                                                                                                                  |
| Core        | `EngineCore` (store, commands, index and selection wired together; `elementAt`, `elementsInBox`, `visibleIds`)                                                                                                                                                                          |
| Input       | `normalizePointer`, `normalizePressure`, `InputRouter` (palm rejection, pinch, pan)                                                                                                                                                                                                     |
| Selection   | `SelectionState`, `resolveLeaves`, `selectionFrame`, `handlePositions`, `hitTestHandles`, `resizeFrame`, `scaleLeaves`, `moveLeaves`, `rotateLeaves`                                                                                                                                    |
| Tools       | `PenTool` (pen/highlighter), `EraserTool`, `ShapeTool`, `LineTool`, `TextTool` + `commitTextEdit`, `SelectTool`, `ToolController`, `Tool`/`ToolContext` (draft; becomes the plugin `ToolDefinition` in A2-T3)                                                                           |
| Pages       | `pageAfterDelete`, `resolveActivePage`, `adjacentPage`, `movePage`, `pageElementCount`                                                                                                                                                                                                  |
| Persistence | `openBoard`/`OpenedBoard` (recovery offer), `PersistenceSession` (autosave, save status, backoff, conflict, recovery), `migrateDocument`, `PersistenceError`; `PersistenceAdapter`, `SaveState`, `RecoveryStore` (Approved 2026-12-06, see `docs/modules/canvas-engine/persistence.md`) |

## View API (`@cat/canvas-engine/view`)

```tsx
import { EngineCore, createUuidV7Generator, PenTool } from '@cat/canvas-engine';
import { CanvasView, createTextLayout } from '@cat/canvas-engine/view';

const text = createTextLayout(); // shared by rendering and hit-testing
const engine = new EngineCore(doc, { measureText: text.measureText }, createUuidV7Generator());

<CanvasView
  engine={engine}
  pageId={pageId}
  tool={pen}
  layoutText={text.layout}
  aria-label="Lesson board"
/>;
```

| Export                                                               | Purpose                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CanvasView`                                                         | Focusable `role="application"` region. Props: `engine` (`null` while the board loads: the renderer mounts and warms up meanwhile), `pageId` (`null`: first page), `tool`, `layoutText`; optional `style` (tool style), `touchPolicy`, `zoomLimits`, `maxBackingPixels`, `initialViewport`, `resolveAsset`, `onViewportChange`, `onTextEditRequest`, `onController`, `onFrame`, `debugLongFrames` (development only). |
| `useEngineSelector`                                                  | Subscribe to a slice of the engine document                                                                                                                                                                                                                                                                                                                                                                          |
| `CanvasController`                                                   | Framework-free binding (input, rAF loop, resize/DPR) used by `CanvasView`                                                                                                                                                                                                                                                                                                                                            |
| `PixiRenderer`, `Renderer`                                           | The renderer and its interface (scene and overlay layers)                                                                                                                                                                                                                                                                                                                                                            |
| `backingResolution`, `DEFAULT_MAX_BACKING_PIXELS`                    | ADR-025 backing-resolution cap                                                                                                                                                                                                                                                                                                                                                                                       |
| `createTextLayout`, `layoutText`, `FONT_STACKS`                      | Text layout shared by drawing and hit-testing                                                                                                                                                                                                                                                                                                                                                                        |
| `IndexedDbRecoveryStore`, `browserConnectivity`, `bindPageLifecycle` | Browser side of persistence: local recovery in IndexedDB, online/offline, recovery flush on page hide (A2-T4)                                                                                                                                                                                                                                                                                                        |

Not available yet, listed so nobody presents it as working: the text editor overlay (A2-T3; `TextTool` sends `onTextEditRequest`), the plugin `RenderContext` (A2-T3), handwriting fonts and the exact outlines of the newer shape kinds (A2-T6), and image loading without a `resolveAsset` from A1-T4 (a labelled placeholder is shown instead).

## Rules

- The core (`src/` outside `src/view/`) imports no React, DOM, PixiJS or Konva. The no-DOM tsconfig and `src/core-boundary.test.ts` enforce this; a lint rule is requested in CR-A2-4.
- Every document mutation goes through `EngineCommands`. It is validated and undoable. The renderer only reads.
- `src/test-support/` contains test fixtures only and is not exported.
- `spike/` is throwaway benchmark code. Production code never imports it.
