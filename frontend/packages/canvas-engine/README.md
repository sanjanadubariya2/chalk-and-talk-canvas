# @cat/canvas-engine

Owner: Agent 2. Renderer-independent canvas engine core for Chalk-and-Talk Canvas.

> **Status: pre-ADR-004 core.** There is no renderer, no React binding and no drawing surface yet. Those are A2-T2 and A2-T3, gated on A1-T1 and ADR-004. Document types are a **package-local draft mirror** of the approved schema v1 (`src/model/types.ts`) until `@cat/contracts` ships them (CR-A2-2). Design: `docs/modules/canvas-engine/engine-architecture.md`.

## Commands

The canonical toolchain is the A1-T1 pnpm workspace (not yet merged). This package has no package-local lockfile, Vitest config or test runner of its own.

```
# from frontend/, after A1-T1
pnpm install
pnpm test                                        # workspace Vitest; matches packages/*/src/**/*.test.ts
pnpm --filter @cat/canvas-engine typecheck       # tsc, strict, no DOM lib
pnpm lint                                        # workspace ESLint + Prettier
```

Every test file declares `// @vitest-environment node`, so tests behave the same under the workspace's jsdom default. `tsconfig.json` is standalone until A1-T1 merges. It will then extend `../../tsconfig.base.json` and keep `lib: ["ES2023"]` (CR-A2-3).

## Public API (`src/index.ts`)

| Area      | Exports                                                                                                                                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Model     | schema v1 types (draft mirror), `LIMITS`, `validateDocument`, `validateElement`, `validatePage`, `formatIssues`, `serializeDocument`, `toJson`, `createDocument`, `createPage`, `createUuidV7Generator`                                          |
| Geometry  | vector and box math, `localBox`, `worldBounds`, `shapeOutline`, `sampleCatmullRom`, `toLocalFrame`, `hitTestElement`, `marqueeHitsElement`, `eraserSegmentHitsStroke`, `pickTopmost`, `GeometryContext` (inject `measureText`, `customGeometry`) |
| Spatial   | `SpatialIndex` (rbush, per page)                                                                                                                                                                                                                 |
| Ordering  | `reorderIndices`, `indicesOnTop`, `indexBetween`, `pageElementsInOrder`                                                                                                                                                                          |
| Viewport  | `screenToWorld`, `worldToScreen`, `panBy`, `zoomTo`, `zoomBy`, `zoomToFit`, `applyWheel`, `applyPinch`, `visibleWorldBox`                                                                                                                        |
| Store     | `DocumentStore` (`apply`, `replace`, `subscribe`, `select`, batching), `applyPatches`, `Patch`, `ChangeSet`                                                                                                                                      |
| Commands  | `EngineCommands` (insert/update/delete/reorder/group/ungroup, page commands, `transaction`, `beginLiveEdit`, `undo`/`redo`), `CommandError`, `History`                                                                                           |
| Core      | `EngineCore` (store, commands, index and selection wired together; `elementAt`, `elementsInBox`, `visibleIds`)                                                                                                                                   |
| Input     | `normalizePointer`, `normalizePressure`, `InputRouter` (palm rejection, pinch, pan)                                                                                                                                                              |
| Selection | `SelectionState`, `resolveLeaves`, `selectionFrame`, `handlePositions`, `hitTestHandles`, `resizeFrame`, `scaleLeaves`, `moveLeaves`, `rotateLeaves`                                                                                             |
| Tools     | `PenTool` (pen/highlighter), `EraserTool`, `ShapeTool`, `LineTool`, `TextTool` + `commitTextEdit`, `SelectTool`, `ToolController`, `Tool`/`ToolContext` (draft; becomes the plugin `ToolDefinition` in A2-T3)                                    |
| Pages     | `pageAfterDelete`, `resolveActivePage`, `adjacentPage`, `movePage`, `pageElementCount`                                                                                                                                                           |

## Rules

- There are no React, DOM, PixiJS or Konva imports in `src/`. `tsconfig.json` omits the DOM lib to enforce this.
- Every document mutation goes through `EngineCommands`. It is validated and undoable.
- `src/test-support/` contains test fixtures only and is not exported.
- `spike/` is the throwaway A2-T1 benchmark and is not part of this package.
