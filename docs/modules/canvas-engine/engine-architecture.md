# Canvas Engine Architecture (renderer-independent core)

Status: **Proposal for Lead Architect review.** The core was accepted in principle by the product owner on 2026-11-22. The merge exception is pending (CR-A2-1). ADR-004 is Provisional. · Owner: Agent 2 · Date: 2026-11-22
Scope: the design of `@cat/canvas-engine` up to, but excluding, the renderer (ADR-004 pending) and the React binding.
Implemented parts are marked **[implemented]**. They live in `frontend/packages/canvas-engine/src/` with unit tests. Parts marked **[proposed]** are design only.

Contracts this design depends on, unchanged: `canvas-document-schema.md` (v1, approved), `module-boundaries.md` §3.1 (plugin API outline).

---

## 1. Layering

```
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ React binding  <CanvasView engine> · useEngineSelector     [proposed, A2-T2]│
 │ DOM adapters   pointer/wheel/keyboard listeners, text editor overlay      │
 ├──────────────────────────────────────────────────────────────────────────┤
 │ Renderer (Renderer interface; PixiJS or Konva per ADR-004)  [proposed]     │
 │   reads: document, ChangeSet, viewport, previews, selection frame          │
 ├──────────────────────────────────────────────────────────────────────────┤
 │ Tools + ToolController + InputRouter                         [implemented] │
 │ Selection (state, frame, handles, transforms)                [implemented] │
 ├──────────────────────────────────────────────────────────────────────────┤
 │ EngineCore = DocumentStore + EngineCommands + History                     │
 │              + SpatialIndex + SelectionState                 [implemented] │
 ├──────────────────────────────────────────────────────────────────────────┤
 │ Geometry · hit-testing · viewport math · fractional order · validation    │
 │ (pure functions, no DOM, no renderer)                        [implemented] │
 └──────────────────────────────────────────────────────────────────────────┘
```

Rules:

- Everything below the renderer is pure TypeScript. The package `tsconfig.json` sets `lib: ["ES2023"]` with **no DOM types**, so any DOM or renderer reference in the core fails type-checking. When A1-T1 merges, the package keeps this override on top of `tsconfig.base.json`.
- The renderer is a _read-only consumer_. It never mutates the document. All mutation goes through `EngineCommands`.
- Rendering and hit-testing share geometry functions (`shapeOutline`, `sampleCatmullRom`, `localBox`), so what the user sees is exactly what they can click.

## 2. Object model

The persisted model **is** the approved schema v1. The engine adds no persisted fields.

| Concept                                                   | Where                                         | Persisted?    |
| --------------------------------------------------------- | --------------------------------------------- | ------------- |
| Document, pages, elements                                 | `CanvasDocument` (schema §3–4)                | yes           |
| Z-order                                                   | `element.index` (fractional, unique per page) | yes           |
| Viewport (per page)                                       | `Viewport {x, y, zoom}`                       | no (UI state) |
| Selection                                                 | `SelectionState` (top-level ids)              | no            |
| Tool previews (in-progress stroke, marquee, eraser trail) | `ToolPreview` overlay                         | no            |
| Undo history                                              | `History` (in memory, per editor session)     | no            |
| Spatial index                                             | `SpatialIndex` (derived from the document)    | no            |

**Types.** The engine currently uses a **package-local draft mirror** of the schema types (`src/model/types.ts`), which matches the schema document field for field. Canonical ownership belongs to `@cat/contracts` (Architect, AR-T2). When that package ships, the mirror is deleted and imports switch over. See change request CR-A2-2.

**Derived geometry** (`geometry/element-geometry.ts`) **[implemented]**:

| Function                          | Meaning                                                                                                                                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `localBox(el)`                    | Unrotated local box in world units: the box that `x/y/rotation` refer to. Strokes and lines use the box of their relative points. Text uses `width ?? measured`. Custom elements use plugin `getBounds` or else `x/y/width/height`. Groups return `null`.                      |
| `rotationCenter(el)`              | Centre of `localBox` (schema §2)                                                                                                                                                                                                                                               |
| `visualPadding(el)`               | Ink half-width, outline half-width, arrowhead allowance                                                                                                                                                                                                                        |
| `worldBounds(el)`                 | AABB of the padded, rotated local box, which is what the spatial index stores. Groups take the union of their members.                                                                                                                                                         |
| `toLocalFrame` / `fromLocalFrame` | Map world points into and out of an element's unrotated frame                                                                                                                                                                                                                  |
| `shapeContours(shape)`            | Closed contours for every `ShapeKind`, including the CR-A1-5a/5c kinds (A2-T3). The first contour is the outer outline; a `ring` adds its hole. Fill and the interior hit-test use the even-odd rule. Renderers must draw from this. `shapeOutline` returns the outer contour. |

Text layout is renderer- and font-specific, so the engine **never guesses it**. A `TextMeasurer` is injected through `GeometryContext` and supplied by the renderer or the DOM binding.

**Fonts (A2-T6, ADR-016).** The engine does not import `@cat/ui`, so the app injects a `FontStackResolver` `(family, handwritingStyle?) => CSS font stack`, built on the `@cat/ui` handwriting registry, into `createTextLayout`, `<CanvasView fontStack>` (renderer, plugin `RenderContext.text`, text editor overlay). Without one, the built-in `FONT_STACKS` apply. `resolveFontStack` falls back to the built-in stack when the resolver throws or returns an empty or unsafe stack (containing `;{}<>`), and an unknown family is drawn as `handwriting`. Each `TextLayout` records the stack it was measured with, and the renderer draws with that same stack. Nothing is written back: `fontFamily` and `handwritingStyle` stay exactly as stored, so an unknown style loses no data. Web fonts change metrics when they load, so `<CanvasView textLayout>` listens to `document.fonts` `loadingdone`, calls `invalidate()` and `controller.refreshText()` (index rebuild and redraw).

## 3. Coordinate systems and transforms **[implemented]** (`viewport/viewport.ts`)

| Space         | Origin                         | Units                                |
| ------------- | ------------------------------ | ------------------------------------ |
| Client        | browser viewport               | CSS px (DOM events)                  |
| Screen        | top-left of the canvas element | CSS px                               |
| World         | arbitrary (schema §2)          | 1 unit = 1 CSS px at zoom 1; +y down |
| Element local | element `localBox`, unrotated  | world units                          |

```
screen = (world − (vp.x, vp.y)) · vp.zoom          world = screen / vp.zoom + (vp.x, vp.y)
client → screen: subtract canvas getBoundingClientRect() (done in normalizePointer)
world → local:   rotate by −rotation about rotationCenter(el)
```

- Rotation is positive clockwise on screen. With +y down, the standard rotation matrix is visually clockwise, and this is tested.
- `zoomTo` and `zoomBy` keep the world point under the anchor fixed. Zoom is clamped to `[0.1, 8]` by default (configurable).
- `applyWheel`: plain wheel or two-finger trackpad scroll pans. Ctrl/⌘ + wheel, and trackpad pinch (which browsers deliver as ctrl+wheel), zoom exponentially about the pointer. Line and page `deltaMode` are normalised.
- `applyPinch`: zoom scales with finger distance, and the world point under the starting midpoint follows the current midpoint (pinch and pan in one gesture).
- `zoomToFit(box)`: fits with padding and never zooms in beyond 1 by default.
- Device pixel ratio is a renderer concern. Screen units stay CSS px.

## 4. Document store **[implemented]** (`store/`)

- **Patch model.** A patch sets one slot to a value, where `undefined` deletes it: `element[id]`, `page[id]` or `pageOrder`. The inverse of a patch is the previous value of its slot, so **undo restores exact equality by construction**. Element granularity matches the flat map (schema §1.1) and lines up with a future per-entry CRDT map (ADR-008).
- **Immutable with structural sharing.** `applyPatches` copies only the touched maps. Untouched elements keep their object identity, so renderers and selectors can compare by reference.
- **ChangeSet** `{elements, pages, pageOrder}` goes with every notification. The spatial index, renderer and autosave (A2-T4) update incrementally by id.
- **Batching.** Inside a transaction, patches apply immediately (reads see them), but listeners fire once at the end with a merged ChangeSet.
- **`select(selector, listener, equals)`** gives fine-grained subscriptions. This is the basis for `useEngineSelector` (A2-T2).
- `replace(doc)` handles load, migration and conflict resolution. It is not undoable.

## 5. Command model **[implemented]** (`commands/commands.ts`)

`EngineCommands` is the **only** mutation path for tools, plugins and AI proposals (module-boundaries §3.1, §3.3).

| Command                                                                | Behaviour                                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `insertElements(els)`                                                  | Ids must be new. Validated.                                                                                                                                                                                                                                              |
| `updateElements([{id, changes, unset?}])`                              | `changes` is a distributive partial of the element variant. `id` and `type` cannot change. `unset` removes `groupId`, `label` or `sides`.                                                                                                                                |
| `deleteElements(ids)`                                                  | Idempotent. Deleting a group deletes its members. A group left empty is deleted too.                                                                                                                                                                                     |
| `reorder(ids, op)`                                                     | `bringToFront`, `sendToBack`, `bringForward` or `sendBackward`. Only the moved elements get new fractional indices.                                                                                                                                                      |
| `group(ids)` / `ungroup(id)`                                           | Groups do not nest (schema §4.6). Members must be on one page. `group` re-keys the members to be contiguous at the top-most member's position, keeping their relative order, and gives the group the index just below them; one undo step restores the original indices. |
| `addPage`, `updatePage`, `deletePage`, `reorderPages`, `duplicatePage` | The page-management foundation. See §10.                                                                                                                                                                                                                                 |
| `transaction(fn, {label, coalesceKey})`                                | Atomic and one undo step. Nested calls join the outer transaction. **Rolls back everything on throw.**                                                                                                                                                                   |
| `beginLiveEdit()` → `update / commit / cancel`                         | For continuous gestures. Updates render live. `commit` records **one compact history entry** (original → final value per touched element). `cancel` restores the originals exactly.                                                                                      |
| `undo()` / `redo()`                                                    | Not allowed during a transaction or live edit                                                                                                                                                                                                                            |

**Validation on every command.** The command computes the post-state purely (`applyPatches`), then runs `checkInvariants`, which covers schema §5 limited to the touched elements and pages. The page checks (element count, duplicate `index`) read the store's per-page key bookkeeping (`PageKeys`, §14) instead of scanning the page. Only then does it commit. An invalid command throws a `CommandError` with readable `path: message` issues and leaves the document and history untouched. `validateDocument` performs the full §5 validation on load.

## 6. Undo/redo **[implemented]** (`history/history.ts`)

```
HistoryEntry { label, forward: Patch[], inverse: Patch[], coalesceKey?, time }
command  ──► store.apply(forward) returns inverse ──► history.push(entry)   (redo stack cleared)
undo     ──► entry = takeUndo(); store.apply(entry.inverse)
redo     ──► entry = takeRedo(); store.apply(entry.forward)
```

- **Coalescing.** Consecutive entries with the same `coalesceKey` within `coalesceWindowMs` (default 1 s) merge: `forward = old + new` and `inverse = new⁻¹ + old⁻¹`. Arrow-key nudges use `coalesceKey: 'nudge'`. Text typing bursts and colour sliders should use the same mechanism.
- **`seal()`** ends a run. Calling it on tool change, pointer-up and after undo/redo prevents surprising merges.
- **Gestures** (drag, resize, rotate) use live edits rather than coalescing, so a 2 s drag is one compact entry instead of hundreds of patches.
- The limit is 200 entries (configurable). History is not persisted (schema §1.6).
- **Plugins and AI.** Because they mutate only through commands, their changes are undoable automatically. An accepted AI proposal should be applied in one `transaction` with `label: 'Apply AI suggestion'`, which gives one undo step (A6-T3).

## 7. Input **[implemented]** (`input/`)

**Normalisation** (`normalizePointer`): DOM `PointerEvent` becomes a `CanvasPointerEvent` with screen and world coordinates, normalised pressure, `modKey` (ctrl or ⌘) and **coalesced samples** (`getCoalescedEvents()`, deduplicated). Tools consume `samples`, so high-rate pens are not limited to the display frame rate.

**Pressure policy**: pens report real pressure, clamped, with a floor of 0.05 while in contact (some digitisers report 0 on first contact). Mouse and touch report a constant 0.5. The renderer should enable perfect-freehand `simulatePressure` when every point of a stroke is 0.5.

**InputRouter** (a pure state machine) maps events to `tool-down | tool-move | tool-up | tool-cancel | viewport` actions:

| Situation                            | Behaviour                                                                                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pen down                             | Always goes to the tool. It cancels any in-progress touch stroke or gesture.                                                                              |
| Touch while a pen is down            | Ignored (palm rejection)                                                                                                                                  |
| `touchPolicy: 'auto'` (default)      | Touch draws until a pen is seen in the session. After that, one finger pans.                                                                              |
| `'draw'` / `'navigate'`              | Explicit user setting for the shell's "finger draws" toggle                                                                                               |
| Second finger                        | Cancels the first finger's tool action (the stroke is discarded, not committed) and starts pinch. The leftover finger never draws until all fingers lift. |
| Mouse middle button, or Space + left | Pan                                                                                                                                                       |
| Mouse right button                   | Ignored (the shell may show a context menu)                                                                                                               |
| `pointercancel`                      | Becomes `tool-cancel`, so the tool discards rather than commits                                                                                           |

DOM requirements for the binding (A2-T2/T3): `touch-action: none` on the canvas, `setPointerCapture` on down, use `getCoalescedEvents()` where available, and keep listeners passive except for wheel, which needs `preventDefault` for ctrl+wheel zoom.

## 8. Tools **[implemented as state machines]** (`tools/`)

Contract (draft `Tool`, which becomes `ToolDefinition` in A2-T3): `onPointerDown/Move/Up`, `onPointerCancel` (discard), optional `onKeyDown` and `onDeactivate`. Tools receive a `ToolContext` containing the engine, active page, viewport, style, `setPreview` and an optional `requestTextEdit`. **The in-progress state is a preview, never a document element.**

| Tool              | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pen / highlighter | Collects coalesced samples and decimates below 0.75 screen px (zoom-aware). The end point is always kept. On up it builds normalised strokes: x/y is the min corner, points are relative, and values are rounded to 2 dp. Strokes over 5,000 points split into chunks that **share a boundary point** (schema §4.1). A tap makes a dot. Highlighter uses its own colour, size and opacity, and `tool: 'highlighter'`. |
| Stroke eraser     | Sweeps segment-vs-polyline over the spatial index candidates. Marked strokes show in the preview. On pointer-up all of them are deleted in **one undo step**. Locked strokes and non-stroke elements are never erased (v1: whole-stroke erase only).                                                                                                                                                                  |
| Shapes            | Drag box. Shift gives a square and Alt draws from the centre. A click without a drag places a 120×120 default centred on the point. Polygons get `sides`. The new shape becomes the selection.                                                                                                                                                                                                                        |
| Line / arrow      | Two-point line. Shift snaps to 15°. Zero-length lines are ignored.                                                                                                                                                                                                                                                                                                                                                    |
| Text              | Decides _what_ to edit: an existing text element or a new one at the click point. It then asks the binding to open the **DOM overlay editor** (A2-T3). `commitTextEdit` creates, updates, or deletes when the text is empty. Empty text is never stored. Plain-text ↔ RichText helpers are included.                                                                                                                  |
| Select            | See §9                                                                                                                                                                                                                                                                                                                                                                                                                |

`ToolController` connects router actions to the active tool. Switching tools cancels in-progress work and seals history. Undo (Ctrl/⌘+Z) and redo (Ctrl/⌘+Shift+Z or Ctrl+Y) are global.

## 9. Selection behaviour **[implemented]** (`selection/`, `tools/select-tool.ts`)

- The selection holds **top-level ids**: a group or an ungrouped element. Clicking a grouped member selects its group. `resolveLeaves` expands groups for transforms.
- **Locked elements** cannot be selected or erased with the pointer. Unlocking happens through UI (a later task).
- Click selects the top-most hit (by fractional index). Shift-click toggles. Clicking empty canvas clears the selection unless Shift is held. A plain click on one member of a multi-selection narrows the selection to that member.
- **Marquee** selects elements whose world bounds are **fully contained**. Shift adds to the existing selection. A precise `intersect` mode exists for future lasso or eraser-region use.
- **Hit slop** is 6 screen px, converted to world units at the current zoom. Unfilled shapes are hit on their outline only, so ink drawn inside a box stays selectable. Filled or labelled shapes are hit anywhere inside.
- **Selection frame.** For a single element the frame is its own local box and rotation, so handles rotate with it. For several elements or a group it is the axis-aligned union of their rotated local boxes. There are 8 resize handles plus a rotate handle 44 px above the top centre. **Each handle's hit target is a 44 × 44 CSS px square aligned with the frame (ADR-025)**, drawn as a 12 px square. Where targets overlap, the nearest handle wins. Inside the frame a target reaches inward at most a quarter of the frame's side, so the middle of a small selection still moves it. Handles take priority over element hits.
- **Move** has a 3 px drag threshold. Shift locks to an axis. **Resize** keeps the opposite edge or corner fixed in world space, including for rotated frames. Shift keeps the aspect ratio and Alt resizes from the centre. The minimum size is 1 world unit. Flipping is not supported in v1. Uniform scaling is forced when any leaf is rotated relative to the frame, because a free aspect would need skew. Text resized from a corner scales `fontSize`. Text resized from an e/w handle changes only its wrap width. Strokes scale their points and `size`. Lines scale their points but keep their stroke width. **Rotate** turns the selection about the frame centre. Shift snaps to 15°.
- Every gesture is **one undo step** (a live edit), and **Esc cancels a gesture**, restoring the originals.
- **Keys:** Delete/Backspace, arrows (1 unit, or 10 with Shift; coalesced into one undo step), Ctrl/⌘+A (all unlocked elements on the page), Ctrl/⌘+G and Ctrl/⌘+Shift+G (group and ungroup), Esc, and double-click on text to edit it.

## 10. Pages **[implemented foundation]**

- `addPage(init, position)`, `updatePage` (title and background, validated), `setPageBackground` (§10.1), `deletePage` (also deletes the page's elements, undoable, and refuses to delete the last page), `reorderPages` (must be a permutation), and `duplicatePage` (new ids, group links remapped, inserted after the source, one undo step). Limits are enforced: 100 pages and 10,000 elements per page.
- The active page and per-page viewports are UI state. The shell holds the page id in the URL (`resolveActivePage` falls back to the first page). The binding keeps a `Map<PageId, Viewport>` in memory. Helpers: `pageAfterDelete`, `adjacentPage`, `movePage`, `pageElementCount`.
- **Not done:** page thumbnails (renderer), a page navigator UI (Agent 1 slot), and page templates.

### 10.1 Background change and Improve visibility **[implemented in A2-T5]** (ADR-018, MPD §3.4; `commands/visibility.ts`)

- `commands.setPageBackground(pageId, background)` changes only the page (one undo step, "Change background"). It never touches an element, whatever its contrast on the new surface.
- `engine.planVisibility(pageId, targetSurface, mapping)` (or the pure `planVisibility(doc, …)`) returns a `VisibilityPlan`: for each element on the page, the colours the mapping marks as not visible (below 3:1) with a different valid `#rrggbb` proposal, bottom to top. The mapping is injected by the app, normally `@cat/ui` `mapInkToSurface` (A1-T2), so the engine never imports `@cat/ui` and only handles hex colours. Planning reads the document and changes nothing. Considered colours:
  - pen strokes and text: `color`;
  - lines: `stroke.color`;
  - shapes: `stroke.color`, or `fill.color` only when the shape has no outline (the outline is what keeps a shape visible);
  - not recoloured: highlighter strokes (light and translucent by design), images, groups and custom elements (plugin data belongs to the plugin).
  - Locked elements are included: locking prevents accidental moves, not readability fixes. A mapping that throws or answers anything unusable leaves that colour out. Element opacity is not part of the contrast check.
- `CanvasController.previewVisibility(plan) → cancel` draws the page with the proposed colours by giving the renderer a recoloured copy of the document. The document, history and selection stay as they are, and hit-testing uses the real document. The preview ends on cancel, on any document change (including Apply), on a page switch or with a newer preview. Changes whose colour is no longer current are not previewed.
- `CanvasController.setDisplayFilter(ids | null)` (CR-A1-10, for replay in A1-T14) draws only the listed elements; `null` draws everything again. It is a view setting: the renderer keeps every element in the scene and only toggles `visible` (`Renderer.setDisplayFilter`, combined with `setHidden`), so elements added or changed meanwhile are filtered too. Nothing is persisted, and the document, history and selection are unchanged. Hit-testing (`elementAt`), commands and export read the document and ignore the filter (PNG export builds its own scene from the document in `exportImage`; SVG export does not use the renderer). While a filter is set the controller accepts no editing input: router actions other than viewport changes are dropped (an unfinished gesture is cancelled when the filter is set), tool and undo/redo keys are ignored and no editor opens. Wheel, pinch, touch, middle-button and space-drag pan and the arrow and zoom keys still work. Selection chrome shows only selected elements inside the filter. The filter stays across `setPage`. Plugin overlays and direct engine calls are not blocked: the app hides editing UI while replaying. A renderer without `setDisplayFilter` makes the call throw rather than ignore it.
- `commands.applyVisibility(plan) → ElementId[]` applies the whole plan as one transaction and one undo step ("Improve visibility"), or nothing: a colour that changed since planning gives `CommandError('conflict')`, and an invalid colour gives `invalid`. Undo restores the document exactly. A background change followed by Improve visibility is therefore two undo steps.
- The prompt, Apply and Cancel UI is A1-T11 (Agent 1).

## 11. Spatial index and hit-testing **[implemented]**

- `SpatialIndex` is one `rbush` tree per page over `worldBounds`. It bulk-loads on document load, updates incrementally from each ChangeSet, and is kept in sync by `EngineCore` (including after undo). Groups are not indexed. Correctness is tested against brute force on 2,000 random elements.
- **Broad phase:** `searchPoint` or `searchBox`. **Narrow phase:** `hitTestElement` per type, using rotation-aware local-frame tests. Strokes test distance to the polyline against half the size plus tolerance. Lines use the polyline, sampled for smooth curves. Shapes use the exact interior (an ellipse equation, or point-in-polygon) and the outline distance. Text, image and custom elements use their box, and custom elements can supply their own hit-test.
- `pickTopmost` returns the highest-index unlocked element. `marqueeHitsElement` supports `contain` and precise `intersect`. `eraserSegmentHitsStroke` does segment-vs-segment distance.
- In-view queries: `EngineCore.visibleIds(pageId, box)`. The renderer uses them for zoom-aware re-rasterisation, not for hiding elements (§12).

## 12. Renderer, controller and React binding **[implemented in A2-T2]** (`src/view/`, entry `@cat/canvas-engine/view`)

The view layer is a separate export subpath, so the core entry (`@cat/canvas-engine`) stays DOM-free. `tsconfig.json` (no DOM lib) excludes `src/view`. `tsconfig.view.json` adds DOM and JSX, and the package `typecheck` runs both. `src/core-boundary.test.ts` fails if any core module imports React, PixiJS, Konva or the view layer. A lint rule for the same is requested as CR-A2-4.

```ts
interface Renderer {
  mount(host: HTMLElement, size: RenderSize): Promise<void>; // RenderSize = { width, height, resolution, dpr }
  resize(size: RenderSize): void;
  setDocument(doc: CanvasDocument, pageId: PageId): void; // full sync: load, replace, page switch
  applyChanges(doc: CanvasDocument, changes: ChangeSet): void; // incremental
  setViewport(vp: Viewport): void;
  setPreview(p: ToolPreview | null): void; // overlay: live ink, shape/line preview, marquee, eraser
  setSelection(frame: SelectionFrame | null): void; // overlay: frame and handles
  renderFrame(): {
    scene: boolean;
    overlay: boolean;
    ink: boolean;
    again?: boolean;
  }; // draws only what is dirty; `again` asks for one more frame
  destroy(): void;
}
```

| Piece                  | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PixiRenderer`         | PixiJS v8. **Two stacked WebGL canvases plus a 2D ink canvas.** The _scene_ holds the page background and committed elements in a **render-group camera container**; it is redrawn only when the document, page, viewport, size or text resolution changes. Committed elements sit in **render-group chunks of 256 consecutive elements in paint order**, so adding, replacing or removing one rebuilds only its chunk (1.6 ms on D1, against 20 ms for one 5,000-element group). There is **no per-element visibility culling**: in PixiJS v8 any `visible` change rebuilds the group's instructions, and culling every frame cost 6.9 ms per frame where drawing everything costs under 1 ms (`renderer-spike.md` §6). The 5 MiB document limit bounds the element count. **Every element `Graphics` is batched** (`elementGraphics`, `batchMode: 'batch'`): PixiJS's default batches a Graphics only below 400 vertex attributes and draws larger ones (outlined shapes, long lines, real pen strokes) one by one on every frame, which cost about 10 ms per pan/zoom frame on a 10,000-element page (`performance.md` §4); batched geometry is packed only when its chunk is rebuilt. The engine's spatial index (`EngineCore.visibleIds`) still decides which text and translucent elements are re-rasterised. The _overlay_ holds previews and selection chrome and is redrawn on its own (ADR-004 condition 1). A new top-most element is appended to the last chunk without an ordering pass; a middle insert or reorder sorts once on the next frame. Paint order follows fractional indices, and an updated element keeps its paint position. Elements are drawn with the same geometry used for hit-testing (`shapeOutline`, `linePoints`, `strokeOutline`, `layoutText`). |
| `InkLayer`             | Live ink (the stroke being drawn) on a separate Canvas 2D layer above the overlay, created with `desynchronized: true` (a low-latency hint; whether the browser granted it is reported by `inkLayerInfo()`). A stroke preview marks only this layer dirty, so live ink never redraws WebGL. One filled path with the non-zero rule, so a self-overlapping highlighter cap is blended once. Falls back to the WebGL overlay when no 2D context exists. Measured in `renderer-spike.md` §6.2. `pointerrawupdate` and predicted events are not used. **Warm-up:** after every resize the layer updates one top-left pixel (alpha 1/255 and 2/255, alternating) for `INK_WARM_FRAMES` (8) consecutive frames, driven by `renderFrame` returning `again`, so Chrome on Windows switches the window to DirectComposition compositing while the board loads rather than at the first stroke (`renderer-spike.md` §6.11). Real ink ends the warm-up.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Group opacity          | Schema §4.6 (CR-A2-5): a group with opacity below 1 draws its members into one layer, cached as a texture at the zoom-aware resolution and drawn at the group's opacity, so overlapping members blend once; members keep their own opacity inside it. The layer takes the paint position of the group's top-most member (`group` makes members adjacent, but a later reorder of one member or a document from elsewhere can separate them; non-members between them then paint below the layer). A group at opacity 1 has no layer and renders as before. Opacity, membership and member changes rebuild the layer in the ordering pass.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Pipeline warm-up       | `warmUpPipelines` runs in `mount` for the scene and overlay contexts: one batched and one non-batched (`batchMode: 'no-batch'`) Graphics drawn into a 4 × 4 offscreen texture, so PixiJS links the `batch` and `graphics` programs during load. Before this, the first committed pen stroke (a large, non-batched Graphics) linked the `graphics` program synchronously (`renderer-spike.md` §6.11).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Zoom-aware text        | `nextTextResolution`: text is rasterised at zoom × backing resolution in power-of-two buckets. Zooming in re-rasterises at once; zooming out keeps the sharper texture until it is 4× too detailed (hysteresis). Texture sides are capped at 4096. Only text in view (half a view of margin) is re-rasterised (ADR-004 condition 2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Element opacity        | Opacity applies to the element as a whole. Drawn directly, PixiJS blends overlapping triangles twice (a darker highlighter end cap, a border over its fill), so translucent elements are rendered once into a texture (`cacheAsTexture`) at the zoom-aware resolution and drawn with the element's alpha. They are re-cached when the zoom bucket changes, like text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `CanvasController`     | Framework-free DOM binding. It owns the **single rAF loop**, which runs only when something is dirty. It also handles Pointer Events (mouse, touch, pen, coalesced samples, pressure) through `InputRouter` (palm rejection, two-finger pan and pinch zoom), wheel and trackpad zoom, and the keyboard (tool keys, undo/redo, arrows pan, `+` `−` `0` zoom). It follows `ResizeObserver` and DPR changes (`matchMedia` resolution query) and sets the backing resolution with `backingResolution` (capped, see below). There is no hover-only behaviour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `<CanvasView>`         | React wrapper: a focusable `role="application"` region with an accessible name. It remounts the renderer only when the engine or resolution config changes; the tool, page and style update in place. It shows an explicit error state if WebGL cannot start. **`engine={null}` while the board loads:** the view mounts the renderer at once and runs its warm-up frames (pipelines, ink surface) during the document fetch, then hands the mounted renderer to the controller (`rendererMounted`) when the engine arrives. `PixiRenderer.resize` ignores an unchanged size, so the hand-over keeps the ink warm-up. **`debugLongFrames`** (development only) starts `startLongFrameLogger`: long animation frames (`long-animation-frame`, else `longtask`) of 50 ms or more are logged with their longest scripts and the canvas frames (scene, overlay, ink) that ran inside them. Pass a stable value; a new options object restarts the logger. `useEngineSelector` subscribes components to document slices.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Backing-resolution cap | `DEFAULT_MAX_BACKING_PIXELS` = 2560 × 1440 (≈ 3.7 MP), in 1/8 steps, never above DPR and never below 0.5. A 4K panel at 100 % renders at 0.625 (2400 × 1350 backing). Measured rationale: `renderer-spike.md` §6. Configurable per view (`maxBackingPixels`) for A1-T9 tuning on real panels.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

**No eval (CSP).** By default PixiJS v8 builds shader and uniform sync code with `new Function`. A Content-Security-Policy without `'unsafe-eval'`, which is the production policy (#140), then stops every renderer with "Current environment does not allow unsafe-eval". `pixi-renderer.ts` therefore imports `pixi.js/unsafe-eval` before any renderer is created; this installs PixiJS's loop-based replacements. The checks are:

- a unit test (`no-eval.test.ts`) that blocks `new Function`;
- the harness under the production policy without `'unsafe-eval'` (`--csp`): 0 differing pixels against `main` on every view and both exports;
- paired frame-time runs, equal within noise.

The polyfill adds about 2.8 KB gzip to the lazily loaded canvas chunk; the initial bundle does not change.

Not in A2-T2 (by scope): the plugin `RenderContext` and plugin overlay host (A2-T3), the DOM text editor overlay (A2-T3; the binding forwards `TextEditRequest` through `onTextEditRequest`), `cursive` and `handwritingStyle` fonts (A2-T6, see §2), and image asset URLs. Images need an `AssetResolver` from A1-T4; without one they render a labelled "Image not available" placeholder, and unknown custom types render a labelled placeholder (schema §1.5).

## 13. Plugin integration requirements (input to A2-T3; the API itself needs Architect approval)

> **Superseded by `plugin-api.md` (A2-T3, approved 2026-12-06).** It answers P1–P6 below (its §11, D3–D8) and the CR-A6-3 requirements (its §7). This section is kept as the record of the inputs.

> **Not finalised.** Nothing in this section is a cross-package interface. The draft `Tool`, `ToolContext` and `CustomGeometry` types are package-internal. Questions P1–P6 are documented for Architect review, and Agent 2 will not decide them independently. Approved requirements that the A2-T3 specification must satisfy: **CR-A6-3** (AI proposal ghost overlay; apply as one transaction with indices re-keyed above the page's top element; select the inserted elements; transactions enforce invariant 2). The current `EngineCommands.transaction` already rejects dangling `groupId` references and removes emptied groups.

What the core already provides for plugins:

1. **Mutation:** `EngineCommands` only. Changes are validated, undoable and visible to autosave.
2. **Custom geometry:** `CustomGeometry { getBounds?, hitTest? }`, looked up by `customType` through `GeometryContext.customGeometry` (replaced in A2-T3 by the plugin registry and `GeometryContext.customElement`). This is the geometry half of `CustomElementDefinition`.
3. **Tools:** the `Tool` and `ToolContext` contract (§8). Plugin tools (such as the ruler or protractor, A4-T2) receive the same normalised, routed events.
4. **Overlays:** `ToolPreview` is internal. Plugin overlays (module-boundaries §3.1 `OverlayDefinition`) need a world→screen transform subscription, which `worldToScreen` plus a viewport subscription provides.

Open questions for the Architect's A2-T3 plugin API review (the proposed answers are suggestions only):

| #   | Question                              | Proposed answer                                                                                                                                                      |
| --- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | `getBounds` coordinate space          | Unrotated local box in world space (as implemented). Overflow, such as labels, is drawn by the plugin but is not hit-testable.                                       |
| P2  | Should custom elements be eraseable?  | No in v1. The eraser is stroke-only (schema §4.1).                                                                                                                   |
| P3  | Custom `dataSchema` validation timing | Validate on load (reported but non-fatal, so the element is preserved) and on every command that touches `data` (fatal).                                             |
| P4  | `RenderContext` surface               | Expose a renderer-neutral drawing handle plus texture loading by `assetId`. Never expose the PixiJS or Konva object, so ADR-004 can change without breaking plugins. |
| P5  | Tool snapping hooks (ruler edge)      | A `ToolContext.snap?(point) → point` chain that instrument plugins can contribute to                                                                                 |
| P6  | Do instruments persist?               | No (schema §4.7). Only the marks they produce persist.                                                                                                               |

## 14. Performance notes

- Commands apply their patches once: `EngineCommands` validates the result of `applyPatches` and installs it with `DocumentStore.commit`, which rejects a result based on a stale document.
- `DocumentStore` keeps `PageKeys` for the current document: per page, the element count, which element holds each `index` key, and the top key. It is built on first use and advanced on every commit at O(changed elements); `replace` drops it. `checkInvariants(doc, changes, base)` uses it, so a command no longer scans the document: only adding or removing a group still scans, to check the members. Without `base` (`checkOperations`, callers outside the store) it scans as before. New elements on top take their keys from it (`EngineCommands.indicesOnTop`), not from sorting the page. At 10,000 elements this halved the engine command on D1 (append-stroke command p95 13.4 → 7.8 ms, move 15.9 → 8.2 ms, paired harness runs). The target is command p95 ≤ 10 ms at 10,000 elements on D1.
- The remaining per-command cost at 10,000 elements is copying the element record in `applyPatches` (structural sharing of a 10,000-key object, about 5 ms on D1). It is a known item, not planned for v1: removing it needs in-place edits with lazily rebuilt snapshots, or a chunked or `Map`-based store, and either needs an ADR (and a contract change if `CanvasDocument.elements` changes shape).
- A 10,000-stroke document of the benchmark's strokes (about 1 kB each) is 10.1 MB and is rejected by the 5 MiB document limit, which stays for v1. 10,000 strokes are measured renderer-only (`renderer-spike.md` §6.8).
- Pen decimation runs at 0.75 screen px. The full 5,000-point split threshold is honoured.
- Selector equality defaults to reference equality, relying on structural sharing.
- Live edits avoid history growth during drags.

## 15. Persistence, autosave and local recovery **[implemented in A2-T4; types approved 2026-12-06]** (`src/persistence/`, browser parts in `src/view/persistence/`)

Full design: `persistence.md`. The engine owns autosave (2 s debounce, 10 s max wait), the ADR-020 save-status model (`saved`, `saving`, `unsaved`, `offline`, `error`, `conflict`), retry with backoff, `412` handling and IndexedDB recovery. It does this through a shell-supplied `PersistenceAdapter`, and the engine never calls HTTP. `openBoard` migrates on load (schema §6) and turns local recovery into an explicit offer. `PersistenceSession` subscribes to `DocumentStore` and, like the renderer, never mutates the document, except `reload()`, which is the user's explicit choice to take the server copy (`DocumentStore.replace`, undo history cleared). The adapter, error and state types were approved on 2026-12-06 as an engine-owned public interface (module-boundaries §3.2a).

## 16. Page export: PNG and SVG **[implemented in A2-T7]** (`src/view/export/`, `PixiRenderer.exportImage`)

Both exports only read the document. Neither changes the document, the history or the view. The default area is the page content plus 24 world units of padding (`pageContentBounds`); an empty page exports as 800 × 600. Callers may pass `bounds` instead, for example the visible viewport. One world unit is one CSS pixel, and an export is at most 32,768 units a side.

- **SVG:** `exportPageSvg(engine, pageId, { layoutText, plugins, fontStack, embedAsset, loadBitmap, bounds, padding, background })` returns `{ svg, bounds }`, a standalone file.
  - **Order and contents:** the background colour and pattern, then the elements in page order. Each element keeps its opacity and its rotation about the centre of its local box. Members of a translucent group are composited in one `<g opacity>` (CR-A2-5).
  - **Text:** written as SVG text with the canvas's layout and font stack. Every text and attribute value is escaped, and characters XML forbids are dropped, so content is never parsed as markup.
  - **Images:** embedded as `data:` URLs, PNG, JPEG, GIF and WebP only, and never linked. `createAssetEmbedder(resolveAsset)` fetches only `checkAssetUrl` URLs (same origin, the asset's own content route) and refuses other types and files over 32 MB. A missing image exports as the canvas's labelled placeholder.
  - **Custom elements:** their plugin's `render` runs against an SVG `RenderContext` (plugin-api.md §6), at zoom 1. When a plugin draws a loading state or calls `invalidate()`, the element is drawn again once its assets settle, up to `timeoutMs` (default 5 s). Unknown, newer or failing types export as placeholders. `assetUrl` answers `null` during export.
- **PNG:** `CanvasController.exportPng({ pageId, bounds, padding, pixelRatio = 2, background, timeoutMs })` returns `{ blob, width, height, pixelRatio }`.
  - It draws the page offscreen through the mounted `PixiRenderer` (`exportImage`) with the same drawing code as the canvas. The picture therefore uses the loaded web fonts, including the bundled handwriting fonts, which an SVG rasterised in an `<img>` could not.
  - The page's images load first, up to `timeoutMs`. Translucent elements and groups are composited once with `AlphaFilter`.
  - The pixel ratio is lowered to stay within 8,192 px a side and 32 MP (`MAX_EXPORT_SIDE`, `MAX_EXPORT_PIXELS`).
- The File menu and Export image UI belong to A1-T14.

## 17. Board files **[implemented in A2-T7]** (`src/board-file/`, board-file-format.md, AR-T12)

The engine side is pure: no `fetch`, no storage. Agent 1 makes the network calls in board-file-format §4 step 6 and §6: `POST /assets`, `POST /boards`, `PUT` the document, and fetching asset bytes for export.

- **Export:**
  - `boardFileAssetIds(doc, plugins)` returns the assets to embed: every `ImageElement.assetId`, plus custom element ids through the plugin's `assetRefs` on its current-version data.
  - `embedAssetBytes(bytes, { mimeType, originalFilename })` builds an `EmbeddedAsset`: byte size, SHA-256 and base64.
  - `serializeBoardFile(doc, { title, exportedAt, assets })` validates the document and the envelope (`BoardFileSchema`). It throws `BoardFileError` (`too-many-assets`, `too-large`, `invalid`) instead of writing a file that import would refuse, so the UI can offer "without pictures and documents".
- **Import, step 1: `planImport(text, { plugins, newId, migrations })` returns `{ title, document, assetsToUpload, unresolved, pageIds, elementIds }`.**
  - It checks the size and envelope (`parseBoardFile`), then migrates and validates the document. The canvas limits apply here: 5 MB, 100 pages and 10,000 elements per page.
  - It checks each referenced embedded asset's decoded size and SHA-256. A mismatch drops only that asset (`size-mismatch`, `hash-mismatch`). Referenced assets that are not embedded are `not-embedded`.
  - It gives every page and element a fresh UUID v7 and rewrites the keys, `pageId`, `groupId` and `pageOrder`. Element `index` values are kept.
  - Failures throw `BoardFileError` with the `parseBoardFile` reasons. A `schemaVersion` newer than the app supports gives `newer-version`.
  - The SHA-256 and base64 code is pure (`util/bytes.ts`), so planning stays synchronous.
- **Import, step 2: `applyAssetMap(plan, uploaded, { plugins })` returns `{ document, unresolved, remapFailures }`.**
  - It rewrites image `assetId`s, and custom element data through `remapRefs` with the asset and element id maps. The result must pass `dataSchema` again; otherwise the element keeps its data and is listed in `remapFailures`.
  - Unregistered types, and types without `remapRefs`, are kept unchanged.
  - Assets that were not uploaded become `not-uploaded`. Elements with unresolved assets keep their reference and render the missing-asset placeholder.
  - The caller then sets `document.boardId` from `POST /boards`.
