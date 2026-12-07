# @cat/canvas-engine

Owner: Agent 2. The canvas engine for Chalk-and-Talk Canvas: a renderer-independent core plus a PixiJS view layer.

> **Status (A2-T2, 2026-12-06).** The core and the view layer (renderer, controller, `<CanvasView>`) are implemented. **ADR-004 is still Provisional:** real-panel validation (D2, real-pen latency, A1-T9) is outstanding, so **nothing here is production-ready**. Document types come from `@cat/contracts`. The plugin API is **approved (2026-12-06)** and exported (`docs/modules/canvas-engine/plugin-api.md`): registry, custom elements, `RenderContext` and element operations (`applyOperations`, ghost preview); overlays and snapping follow (§12). Persistence (A2-T4) is implemented; its adapter, error and state types are **Approved 2026-12-06** (`docs/modules/canvas-engine/persistence.md`). Design: `docs/modules/canvas-engine/engine-architecture.md`. Measurements: `docs/modules/canvas-engine/renderer-spike.md`.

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

| Area        | Exports                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Model       | schema v1 types (re-exported from `@cat/contracts`), `LIMITS`, `validateDocument`, `validateElement`, `validatePage`, `formatIssues`, `serializeDocument`, `toJson`, `createDocument`, `createPage`, `createUuidV7Generator`                                                                                                                                 |
| Geometry    | vector and box math, `localBox`, `worldBounds`, `shapeContours`, `shapeOutline`, `sampleCatmullRom`, `toLocalFrame`, `hitTestElement`, `marqueeHitsElement`, `eraserSegmentHitsStroke`, `pickTopmost`, `GeometryContext` (`measureText`; `customElement` is supplied by `EngineCore`)                                                                        |
| Spatial     | `SpatialIndex` (rbush, per page)                                                                                                                                                                                                                                                                                                                             |
| Ordering    | `reorderIndices`, `indicesOnTop`, `indexBetween`, `pageElementsInOrder`                                                                                                                                                                                                                                                                                      |
| Viewport    | `screenToWorld`, `worldToScreen`, `panBy`, `zoomTo`, `zoomBy`, `zoomToFit`, `applyWheel`, `applyPinch`, `visibleWorldBox`                                                                                                                                                                                                                                    |
| Store       | `DocumentStore` (`apply`, `replace`, `subscribe`, `select`, batching, `pageKeys`), `applyPatches`, `Patch`, `ChangeSet`                                                                                                                                                                                                                                      |
| Commands    | `EngineCommands` (insert/update/delete/reorder/group/ungroup, `applyOperations`, page commands including `setPageBackground`, `applyVisibility`, `transaction`, `beginLiveEdit`, `undo`/`redo`, `indicesOnTop`), `CommandError`, `History`, `planVisibility` and `VisibilityMapping`/`VisibilityPlan` (Improve visibility, A2-T5: engine-architecture §10.1) |
| Core        | `EngineCore` (store, commands, index and selection wired together; `applyOperations` (plugin-api.md §7), `elementAt`, `elementsInBox`, `visibleIds`, `customStatus`, `onPluginsChange`); `EngineEnvironment` (`measureText`, `plugins`)                                                                                                                      |
| Input       | `normalizePointer`, `normalizePressure`, `InputRouter` (palm rejection, pinch, pan)                                                                                                                                                                                                                                                                          |
| Selection   | `SelectionState`, `resolveLeaves`, `selectionFrame`, `handlePositions`, `hitTestHandles`, `resizeFrame`, `scaleLeaves`, `moveLeaves`, `rotateLeaves`                                                                                                                                                                                                         |
| Tools       | `PenTool` (pen/highlighter), `EraserTool`, `ShapeTool`, `LineTool`, `TextTool` + `commitTextEdit`, `SelectTool`, `ToolController`, `Tool`/`ToolContext` (draft; becomes the plugin `ToolDefinition` in A2-T3)                                                                                                                                                |
| Pages       | `pageAfterDelete`, `resolveActivePage`, `adjacentPage`, `movePage`, `pageElementCount`                                                                                                                                                                                                                                                                       |
| Persistence | `openBoard`/`OpenedBoard` (recovery offer), `PersistenceSession` (autosave, save status, backoff, conflict, recovery), `migrateDocument`, `PersistenceError`; `PersistenceAdapter`, `SaveState`, `RecoveryStore` (Approved 2026-12-06, see `docs/modules/canvas-engine/persistence.md`)                                                                      |
| Board files | `serializeBoardFile`, `boardFileAssetIds`, `embedAssetBytes`, `planImport`, `applyAssetMap`, `BoardFileError` (A2-T7, board-file-format.md; pure, no network: engine-architecture §17)                                                                                                                                                                       |
| Plugins     | `ToolDefinition`, `CustomElementModel`, `DataSchema`, `DataParseResult`, `DataIssue`, `PluginCatalog`, `CustomStatus`, `ElementOperation`, `ApplyOperationsOptions`, `ApplyOperationsResult` (approved; plugin-api.md)                                                                                                                                       |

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

| Export                                                                                                             | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CanvasView`                                                                                                       | Focusable `role="application"` region. Props: `engine` (`null` while the board loads: the renderer mounts and warms up meanwhile), `pageId` (`null`: first page), `tool`, `layoutText`; optional `plugins` (registry), `style` (tool style), `touchPolicy`, `zoomLimits`, `maxBackingPixels`, `initialViewport`, `resolveAsset`, `onViewportChange`, `onTextEditRequest`, `onController`, `onFrame`, `debugLongFrames` (development only).                      |
| `useEngineSelector`                                                                                                | Subscribe to a slice of the engine document                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `CanvasController`                                                                                                 | Framework-free binding (input, rAF loop, resize/DPR) used by `CanvasView`; `previewOperations(pageId, operations)` shows a ghost of an operation batch (plugin-api.md §7); `overlayHost` is the world-space overlay host (§8); the built-in text editor overlay and custom element editors (`openEditor`) open on double-click or Enter; `previewVisibility(plan)` shows an Improve visibility plan without changing the document and returns a cancel function |
| `PixiRenderer`, `Renderer`                                                                                         | The renderer and its interface (scene and overlay layers)                                                                                                                                                                                                                                                                                                                                                                                                       |
| `exportPageSvg`, `createAssetEmbedder`, `pageContentBounds`, `MAX_EXPORT_SIDE`, `MAX_EXPORT_PIXELS`                | Page export (A2-T7): standalone SVG with embedded images and plugin rendering; PNG through `CanvasController.exportPng` (engine-architecture §16)                                                                                                                                                                                                                                                                                                               |
| `backingResolution`, `DEFAULT_MAX_BACKING_PIXELS`                                                                  | ADR-025 backing-resolution cap                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `createTextLayout`, `layoutText`, `FONT_STACKS`, `FontStackResolver`, `resolveFontStack`                           | Text layout shared by drawing and hit-testing. Handwriting fonts (A2-T6, ADR-016): pass the same `FontStackResolver` to `createTextLayout(measure, { fontStack })` and `<CanvasView fontStack>`, built on `@cat/ui` `handwritingRegistry`; pass `textLayout` to `<CanvasView>` so text is laid out again when web fonts finish loading                                                                                                                          |
| `createPluginRegistry`, `CanvasPlugin`, `CustomElementDefinition`, `RenderContext` (+ paint, text and asset types) | Plugin API, view half (A2-T3, approved). Pass the registry to `EngineCore` (`plugins`) and `<CanvasView plugins>`.                                                                                                                                                                                                                                                                                                                                              |
| `IndexedDbRecoveryStore`, `browserConnectivity`, `bindPageLifecycle`                                               | Browser side of persistence: local recovery in IndexedDB, online/offline, recovery flush on page hide (A2-T4)                                                                                                                                                                                                                                                                                                                                                   |

Not available yet, listed so nobody presents it as working: the `describe` option of custom element definitions, in-app clipboard, and image loading without a `resolveAsset` from A1-T4 (a labelled placeholder is shown instead). The text editor overlay is a plain-text `<textarea>`: it keeps existing bold, italic and underline runs where the text is unchanged but cannot apply new formatting.

## Rules

- The core (`src/` outside `src/view/`) imports no React, DOM, PixiJS or Konva. The no-DOM tsconfig and `src/core-boundary.test.ts` enforce this; a lint rule is requested in CR-A2-4.
- Every document mutation goes through `EngineCommands`. It is validated and undoable. The renderer only reads.
- `src/test-support/` and `src/view/test-support/` contain test fixtures only and are not exported.
- `spike/` is throwaway benchmark code. Production code never imports it.
