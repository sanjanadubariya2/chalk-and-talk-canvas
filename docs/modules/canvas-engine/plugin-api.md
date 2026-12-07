# Canvas plugin API (A2-T3)

Owner: Agent 2 · Status: **Approved 2026-12-06** (Lead Architect, PR #26; recorded in module-boundaries §3.1), with two binding rules added on approval: untrusted content (§1.6, §6, §8) and bounded operations (§7). The implemented parts are exported (§12): the registry, custom elements and `RenderContext` (PR #29), and element operations (`ElementOperation`, `applyOperations`, the ghost preview; CR-A4-1, CR-A5-6, CR-A6-3). Inputs: module-boundaries §3.1 and §3.3, schema §1.5, §4.7 and §6, ADR-004, ADR-022, ADR-025, CR-A4-2, CR-A4-4, CR-A6-3, engine-architecture §13 (P1–P6).

The approved types live in:

- `frontend/packages/canvas-engine/src/plugins/plugin-api.ts`: the DOM-free half (data schema, element model, tools, snapping, element operations).
- `frontend/packages/canvas-engine/src/view/plugins/plugin-api.ts`: the view half (plugin, registry, rendering, overlays).
- `frontend/packages/canvas-engine/src/view/plugins/plugin-api.types.test.ts`: a sample plugin with one custom element and one tool, written against these types only.

Section 11 records the Architect's decisions.

## 1. Principles

1. **Commands only.** Plugins change the document only through `EngineCommands` (and `applyOperations`, §7). Every change is validated, undoable and seen by autosave.
2. **No renderer objects.** No type exposes PixiJS (P4). Plugins draw through `RenderContext` (§6) or mount their own DOM or WebGL in an overlay layer (§8), so ADR-004 can change the renderer without breaking plugins.
3. **No engine internals.** Plugins use public engine exports only. The sample plugin in the contract test shows this.
4. **The document stays renderer-independent (schema §1.2).** Plugin state that matters persists in `CustomElement.data`; everything else is ephemeral.
5. **Unknown is preserved.** An unregistered, invalid or newer-version custom element is kept unchanged and drawn as a labelled placeholder (schema §1.5).
6. **Untrusted content (binding, Architect 2026-12-06).** `CustomElement.data`, document text (text elements, labels, page titles) and AI proposals are untrusted input (CLAUDE.md §4). None of it ever reaches `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, React's `dangerouslySetInnerHTML`, an `srcdoc`, or any other HTML sink. Text is shown through `RenderContext.text` or DOM `textContent` only. **No URL is taken from data:** a plugin gets a URL or bitmap for an asset only through `asset(assetId)` (§6, §8), which resolves through the shell's `resolveAsset`. Enforcement is in §12.
7. **Bounded operations (binding, Architect 2026-12-06).** A batch can never reach another page or push the document past `LIMITS` (§7).

## 2. Where the types live

**Proposed: engine-owned public interfaces**, exported from `@cat/canvas-engine` (DOM-free half) and `@cat/canvas-engine/view` (view half). Changes need Architect approval, as for persistence (module-boundaries §3.2a).

Why not `@cat/contracts`: the API references engine types (`EngineCore`, `EngineCommands`, `Tool`, `CanvasPointerEvent`, `Viewport`), and `@cat/contracts` may depend on nothing internal (module-boundaries §2). Document types (`CustomElement`, `Vec2`) stay in `@cat/contracts`.

## 3. Registration

```ts
interface CanvasPlugin {
  id: string;                                   // "<package>/<name>", e.g. "teaching-tools/instruments"
  tools?: ToolDefinition[];
  elementTypes?: CustomElementDefinition[];
  overlays?: OverlayDefinition[];
  snapProviders?: SnapProvider[];
}

const plugins = createPluginRegistry();          // one per app
const unregister = plugins.registerPlugin(numberLinePlugin);
const engine = new EngineCore(doc, { measureText, plugins }, newId);
<CanvasView engine={engine} plugins={plugins} … />
```

- Ids use the schema's `CUSTOM_TYPE` pattern, `<package>/<name>`. A plugin's `customType`, tool and overlay ids must use the plugin's own package prefix.
- A duplicate plugin, tool, overlay or `customType` id throws.
- Registering is allowed at any time. Elements of a type registered after a board opened are re-indexed and redrawn. Unregistering turns them back into placeholders; the document does not change.
- The shell (Agent 1) owns the toolbar and keyboard shortcuts (CR-A1-7b command registry). A plugin supplies `ToolDefinition`s; the shell decides where they appear and which keys select them. The engine has no plugin shortcut API.

## 4. Custom elements

```ts
interface CustomElementDefinition<D> {
  customType: string; // "curriculum/pdf-page"
  version: number; // current customVersion, integer ≥ 1
  dataSchema: DataSchema<D>; // validates CustomElement.data
  migrate?(data: unknown, fromVersion: number): unknown;
  getBounds?(el): Box; // default: x, y, width, height
  hitTest?(el, localPoint: Vec2, tolerance: number): boolean; // default: inside the box
  resize?: "free" | "keep-aspect" | "width-only" | "none"; // default 'free'
  describe?(el): string; // accessible description
  render(el, ctx: RenderContext): void; // §6
  zoomDependent?: boolean; // re-render when the zoom bucket changes
  openEditor?(el, host: OverlayHost): () => void; // §8
  assetRefs?(data: D): string[]; // §4.4, CR-AR-5
  remapRefs?(
    data: D,
    map: {
      assets: ReadonlyMap<string, string>;
      elements: ReadonlyMap<string, string>;
    },
  ): D; // §4.4
}
```

### 4.1 Geometry (P1, P2)

- `getBounds` returns the **unrotated local box in world units**; the element's `rotation` turns it about its centre. It feeds the spatial index, selection frames and marquee selection. Anything drawn outside it (labels, for example) is visible but not hit-testable.
- `hitTest` gets the point **relative to the element's `x`, `y`, with the rotation removed**: the same frame `render` draws in (Architect, 2026-12-06). It also gets the hit slop in world units. `getBounds` stays a world-positioned box.
- A `getBounds` or `hitTest` that throws falls back to the element's box, so a plugin bug cannot break selection.
- Selection, move, resize and rotate work on custom elements like any other element. Resize changes `x`, `y`, `width` and `height` as `resize` allows, and never `data`.
- **The eraser does not erase custom elements** (P2). It is stroke-only (schema §4.1). Delete them by selecting.

### 4.2 Validation (P3)

`DataSchema<D>` is structural: `{ safeParse(data): { success: true, data } | { success: false, error: { issues } } }`. A Zod schema satisfies it unchanged (the contract test proves it with `ElementSchema`), and a hand-written validator such as Agent 4's number-line validator can implement it without Zod. This deviates from §3.1's `ZodType<D>`: the engine has no Zod dependency, and nothing is lost.

- **On load and on registration:** each element of a registered type is migrated (§4.3) and then validated. Invalid data is reported through the engine's issue event, and the element is kept unchanged and drawn as a placeholder that can be moved or deleted but not edited. This is not fatal.
- **On every command that inserts a custom element or changes its `data`:** validation is fatal. The command throws `CommandError('invalid')` and nothing changes.
- Elements of unregistered types are never validated, only preserved.

### 4.3 Versions and migration (schema §6)

- New elements are written with `customVersion = version`.
- When a loaded element has a lower `customVersion`, `migrate(data, fromVersion)` upgrades it to `version` in memory before validation. The next save persists it. A migration is not an undo step. If `migrate` throws, the element is kept unchanged as a placeholder.
- When a loaded element has a **higher** `customVersion` (written by a newer plugin), it is treated as unknown: preserved unchanged, drawn as a placeholder, and its `data` cannot be edited.

### 4.4 Board files (CR-AR-5, approved 2026-12-07)

Two optional members serve board-file export and import (A2-T7, `docs/architecture/board-file-format.md` §5). They are additive; existing plugins are unaffected.

- `assetRefs(data)` returns the asset ids that `data` references. On export the engine embeds them, together with every `ImageElement.assetId`.
- `remapRefs(data, { assets, elements })` returns `data` with its asset and element ids replaced through the old-to-new maps. On import the result is validated with `dataSchema` again. An element whose type is not registered, or whose definition has no `remapRefs`, is imported unchanged; references in its `data` then do not resolve and it renders as a placeholder.

## 5. Tools

```ts
interface ToolDefinition {
  id: string; // "teaching-tools/ruler"
  label: string; // accessible name and tooltip
  cursor?: string; // CSS cursor, default crosshair
  create(): Tool; // one state machine per canvas
}
```

`Tool` and `ToolContext` are the existing engine contracts (engine-architecture §8). They become public as part of this API.

- **Events:** `onPointerDown`, `onPointerMove`, `onPointerUp` and `onPointerCancel` receive normalised, routed events (`CanvasPointerEvent`: world and screen position, pressure, pointer type, buttons). Palm rejection, pinch and pan are handled before the tool. `onKeyDown` gets keys while the canvas has focus. `onDeactivate` runs on tool switch.
- **`ToolContext`:** `engine` (commands, selection, `elementAt`, `elementsInBox`), `pageId`, `viewport()`, `style`, `setPreview`, `snap` (below) and `hitSlopPx`.
- **Previews:** `setPreview({ kind: 'elements', elements })` draws any elements, including custom ones, on the overlay layer without touching the document. The other preview kinds stay internal.
- **Undo:** one gesture should be one undo step. A tool uses `commands.beginLiveEdit` for gestures that update as the pointer moves, or one `transaction` for a batch.
- **Mouse, touch and pen:** a plugin tool receives all three. It must not rely on hover (ADR-025).

### 5.1 Snapping (P5)

```ts
interface SnapProvider {
  id: string;
  snap(point: Vec2, info: SnapInfo): Vec2 | null;
}
// SnapInfo: { pageId, zoom, phase: 'start' | 'move', pointerType }
```

When a pen, line or shape gesture starts, the engine asks the providers in registration order. The first one that returns a point **locks** for the rest of the gesture, and every later point passes through it. So a stroke that starts on the ruler's edge follows the edge, and one that starts elsewhere is not pulled onto it. Each provider applies its own capture distance and returns `null` when it is inactive, for example when its instrument is hidden. Plugin tools can call `ctx.snap(point)` as well.

### 5.2 Instruments (P6)

The ruler, protractor and compass are a `ToolDefinition`, an `OverlayDefinition` and a `SnapProvider`. They are not persisted (schema §4.7). Only the strokes and lines they produce persist.

## 6. `RenderContext`

`render(el, ctx)` draws the element in its **local frame**: (0, 0) is the element's `x`, `y`. The engine applies position, rotation, the element's opacity and the paint order. The surface starts empty on every call. All sizes are in world units unless stated otherwise.

| Member                                                                                | Purpose                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `path(contours, { fill?, stroke?, closed? })`                                         | Polylines and polygons. Several contours fill even-odd (holes).                                                                                                                                                   |
| `rect(box, { fill?, stroke?, radius? })`, `ellipse(center, radii, …)`                 | Common primitives.                                                                                                                                                                                                |
| `stroke: { color, width, alpha?, screenWidth?, dash?, cap?, join? }`                  | `dash` is a schema name (`solid`, `dashed`, `dotted`) **or an explicit `[on, off, …]` pattern in world units**, for the hidden edges of ADR-022 Type 1 solids. `screenWidth` keeps a hairline constant on screen. |
| `text(value, at, { fontFamily, fontSize, color, align?, baseline?, bold?, italic? })` | One line, laid out with the engine's text layout so it matches text elements. `value` is plain text: markup is drawn literally, never parsed.                                                                     |
| `bitmap(source, box, { smoothing? })`                                                 | Draws an `ImageBitmap`, canvas, `OffscreenCanvas` or image. The engine uploads it; the plugin keeps ownership.                                                                                                    |
| `asset(assetId)`                                                                      | Loads an uploaded asset through the canvas's `resolveAsset` (A1-T4). Returns `loading`, `ready` (with a bitmap) or `missing` at once, and calls `render` again when the state changes.                            |
| `assetUrl(assetId)`                                                                   | The URL of an uploaded asset, for plugins that load the file themselves (a PDF for pdf.js). It resolves through `resolveAsset` and returns only a URL that passes the asset URL check below, or `null`.           |
| `placeholder(box, label)`                                                             | The labelled "not available" box that unknown types get.                                                                                                                                                          |
| `zoom`, `resolution`                                                                  | Rasterise bitmaps at `zoom × resolution` pixels per world unit. With `zoomDependent: true`, `render` is called again when the zoom bucket changes (the power-of-two buckets text already uses).                   |
| `signal`                                                                              | Aborted when the element is removed, re-rendered or the canvas unmounts. Tie async work to it.                                                                                                                    |
| `invalidate()`                                                                        | Asks for another `render` on the next frame, for example after async rasterising finishes.                                                                                                                        |

**Asset URL check (Architect, 2026-12-06).** One shared check, `checkAssetUrl`, guards every asset URL: image loading, `asset`, `assetUrl` and `OverlayHost.asset`. It accepts only a same-origin URL produced by `resolveAsset` for exactly the requested asset, on one of two routes: `/api/v1/assets/{id}/content` or `/api/v1/shared/{token}/assets/{id}/content`. The id in the path must equal the requested id. It rejects other origins (including protocol-relative `//host` and backslash tricks), credentials in the URL, `javascript:`, `data:` and `blob:` URLs, dot segments and encoded separators (`%2e`, `%2f`, `%5c`, `%00`), query strings and fragments. A URL taken from document data never reaches it: plugins pass an asset id, never a URL.

Rules:

- `render` is synchronous and quick, about 1 ms per element as a target. It must not touch the DOM. Async work (PDF rasterising, model snapshots) starts from `render`, is tied to `signal`, and calls `invalidate()` when it finishes.
- `render` runs again when the element changes, after `invalidate()`, after a zoom bucket change (when `zoomDependent`), when an asset it asked for finishes loading, and after the plugin is re-registered.
- If `render` throws, or passes something invalid (a colour that is not `#RRGGBB`, a non-finite coordinate, more than 100,000 points in one call), the element is drawn as a "could not be drawn" placeholder and the error is reported with `reportError`. Dash patterns that are invalid or would produce more than 10,000 dashes are drawn solid.
- Hit-testing never calls `render`. It uses `getBounds` and `hitTest`.
- **Export (A2-T7):** PNG export draws custom elements with the canvas's own `RenderContext`. SVG export calls the same `render` against an SVG surface at zoom 1, where `assetUrl` answers `null` and loading assets are waited for, within a time limit (engine-architecture §16). `text` keeps `bold` and `italic` there as `font-weight` and `font-style`.

## 7. Element operations and AI proposals (CR-A6-3)

```ts
type ElementOperation =
  | { op: 'insert'; element: Element }
  | { op: 'update'; id: ElementId; patch: Record<string, unknown> }
  | { op: 'delete'; id: ElementId };

engine.applyOperations(pageId, operations, { label?, selectInserted? = true }) → { inserted: ElementId[] }
overlayHost.previewOperations(pageId, operations) → () => void
```

`ElementOperation` has the same shape as Agent 6's `ProposalOperation`, so a proposal is passed through without conversion.

**`applyOperations` (core, DOM-free):**

- All operations run in **one transaction, one undo step**. If any operation fails, the whole batch throws `CommandError` and nothing changes.
- **Bounded (binding).** The whole batch throws `CommandError` and nothing changes when:
  - any operation targets another page: an insert whose `element.pageId` is not `pageId`, an update or delete of an element on another page, or a patch that sets `pageId`; or
  - the result would exceed `LIMITS`: elements per page, or the serialised document size.
- **Inserts are re-keyed above the page's current top element**, in operation order, keeping their relative order. The incoming `index` values are ignored. Inserted groups keep their members contiguous (as `group` does since A2-T3).
- **Update `patch` is a shallow merge.** `null` removes an optional field. `id`, `type` and `pageId` cannot change. The result must validate, including custom `data` (§4.2).
- Delete is idempotent. Deleting a group deletes its members, and a group left empty is deleted.
- **Canvas invariants are checked on the result, including invariant 2** (`groupId` must reference a group on the same page).
- The inserted top-level elements are selected afterwards unless `selectInserted` is false.

**`previewOperations` (view):** shows the result as a **ghost** in world space without changing the document. Inserts and updated elements are drawn at reduced opacity with a dashed outline. Elements to be deleted get a dashed red outline. The ghost follows pan and zoom, and calling the returned function removes it. It is a renderer layer, not DOM, so it costs no layout. A custom element in the ghost is drawn as its outline only, because plugin code never runs for a preview (accepted by the Lead Architect, 2026-12-07). The ghost is a snapshot of the document when the preview was created.

**Agent 6's `ProposalCanvasPort`** maps one to one: `getSnapshot` reads `engine.doc` and the persistence revision, `showPreview(plan)` calls `previewOperations(plan.pageId, plan.operations)`, and `apply(plan)` calls `applyOperations` and returns a rejected promise when it throws. Agent 1 (A1-T4, CR-A6-2) or a small Agent 6 plugin builds the port, since both can reach the engine and the overlay host.

## 8. Overlay host

```ts
interface OverlayDefinition {
  id: string;
  mount(host: OverlayHost): () => void;
}
```

An overlay is mounted once per canvas while its plugin is registered. It decides what to show, for example an instrument only while its tool is active.

`OverlayHost` gives the overlay:

- `engine`, `pageId()`, `viewport()`, `onViewportChange`, `worldToScreen`, `screenToWorld`, `activeToolId()` and `onToolChange`;
- `previewOperations` (§7);
- `asset(assetId): Promise<string | null>`, the URL of an uploaded asset through the canvas's `resolveAsset` (A1-T4), for overlays that load a file themselves, such as a glTF model. `null` means missing or rejected. Only URLs that pass the asset URL check (§6) are returned. This is the only way an overlay gets a URL for document content (§1.6).
- `focusCanvas()`, to give keyboard focus back to the canvas, for example on Esc;
- `createWorldLayer({ box, rotation?, interactive?, label?, sizing? })`, which returns a `WorldLayer` with an `element` the plugin fills, `update(...)`, `onScreenRect(...)` and `destroy()`.

**World layers.**

- The engine keeps each layer aligned with its world box through pan, zoom, resize, DPR and page changes, using one CSS transform per frame and no per-frame layout reads. Layers sit above the canvas, below the shell's UI, in creation order.
- `sizing: 'scale'` (the default) scales the content with zoom, which suits simple DOM.
- `sizing: 'resize'` sizes the layer in screen pixels and reports `onScreenRect` (CSS pixels plus `devicePixelRatio`). Use it for crisp text or a WebGL canvas: Three.js for `teaching-tools/model-3d` (ADR-022 Type 2) sizes its drawing buffer from it. The host does not limit WebGL contexts. Agent 4's "one live 3D view, the others as snapshots" rule stays in Agent 4's plugin, where an inactive model renders its snapshot through `render` → `bitmap`.

**Input and focus.**

- A non-interactive layer (the default) lets pointer events through to the canvas.
- An interactive layer receives its own pointer events, including pointer capture, and keyboard focus, and the canvas does not see them. It needs an accessible `label`.
- Instruments make only their body interactive, so drawing next to an edge reaches the canvas, where the snap provider applies.
- The canvas keeps its keyboard shortcuts only while it has focus. An overlay with focus handles its own keys and calls `focusCanvas()` on Esc.

**Untrusted content in overlays (binding, §1.6).** Overlays and editors build DOM with `createElement` and `textContent`; they never assign markup from `data`, document text or a proposal. Attributes that load content (`src`, `href`, `srcset`, `poster`, `data`) take only URLs returned by `asset(assetId)`. In development builds the host watches each world layer and throws on a `<script>`, `<iframe>`, `<object>` or `<embed>`, an inline `on…` handler attribute, a `javascript:` URL, or a loading attribute whose URL did not come from `asset`.

**Editors.**

- Double-click on a custom element, or Enter with one custom element selected, calls its definition's `openEditor(el, host)`. The plugin mounts an editor in a world layer and writes through `host.engine.commands`.
- The returned function closes the editor. It is called on Esc, a tool switch, a page switch or deselection.
- The core text editor (A2-T3) uses the same host.

## 9. What each consumer gets

| Consumer                                            | Need (from the agents' notes and tasks)                                                        | Provided by                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Agent 4: number line (CR-A4-4)                      | Custom element, validator, horizontal-only resize, an edit form                                | §4 with `resize: 'width-only'`, `DataSchema` around the existing validator, `openEditor`              |
| Agent 4: ruler, protractor, compass (A4-T2)         | Movable instrument, pointer capture, zoom, edge snapping, focus                                | `OverlayDefinition` with an interactive world layer, `SnapProvider`, `ToolDefinition`                 |
| Agent 4: `teaching-tools/solid` (ADR-022 Type 1)    | Vector drawing with dashed hidden edges                                                        | `RenderContext.path` with `dash: [on, off]`                                                           |
| Agent 4: `teaching-tools/model-3d` (ADR-022 Type 2) | Three.js in world space, snapshot when inactive                                                | World layer with `sizing: 'resize'`, `render` → `bitmap`                                              |
| Agent 4: geometry helpers (CR-A4-2)                 | Vector and box helpers                                                                         | Already exported from `@cat/canvas-engine` (Geometry row of the README); `Vec2` from `@cat/contracts` |
| Agent 5: `curriculum/pdf-page` (A5-T3)              | A page bitmap re-rasterised with zoom; a missing-asset state                                   | `zoomDependent`, `zoom × resolution`, `signal`, `invalidate`, `bitmap`, `asset`, `placeholder`        |
| Agent 6: proposals (CR-A6-3)                        | Ghost preview, one-step apply above the top element, invariant 2, select the inserted elements | §7                                                                                                    |

## 10. Differences from the module-boundaries §3.1 sketch

| §3.1 sketch                                   | Proposed                                                                                   | Reason                                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `dataSchema: ZodType<D>`                      | `DataSchema<D>` (structural; Zod schemas satisfy it)                                       | No Zod dependency in the engine; hand-written validators work too                                                        |
| `createRenderNode(ctx, el): RenderNodeHandle` | `render(el, ctx)`, called again on change, `invalidate()` or zoom bucket                   | One entry point instead of a handle lifecycle. The engine keeps the retained node. Plugins cannot leak renderer objects. |
| `getBounds` required                          | Optional (defaults to the element's box)                                                   | Most custom elements are exactly their box                                                                               |
| (not in the sketch)                           | `version`, `migrate`, `resize`, `describe`, `openEditor`, `zoomDependent`, `snapProviders` | Schema §6 already names `migrate`; the rest comes from the consumer needs in §9                                          |
| (not in the sketch)                           | `applyOperations`, `previewOperations`                                                     | CR-A6-3                                                                                                                  |

## 11. Decisions (Approved 2026-12-06, Lead Architect)

| #   | Decision                              | Approved                                                         |
| --- | ------------------------------------- | ---------------------------------------------------------------- |
| D1  | Type location                         | Engine-owned public interfaces (§2), like persistence §3.2a      |
| D2  | The §3.1 differences (§10)            | Accepted                                                         |
| D3  | P1 bounds space                       | Unrotated local box in world units; overflow is not hit-testable |
| D4  | P2 eraser                             | Does not erase custom elements in v1                             |
| D5  | P3 validation timing                  | Non-fatal on load (placeholder, element kept); fatal on commands |
| D6  | P4 renderer exposure                  | None; `RenderContext` and overlay layers only                    |
| D7  | P5 snapping                           | First-match provider locked per gesture (§5.1)                   |
| D8  | P6 instruments                        | Not persisted                                                    |
| D9  | Shortcuts for plugin tools            | Shell command registry (CR-A1-7b); no engine shortcut API        |
| D10 | Newer `customVersion` than the plugin | Treated as unknown: preserved, placeholder, `data` not editable  |

Binding additions on approval: untrusted content (§1.6, §6, §8) and bounded operations (§7). The approval also covers `OverlayHost.asset` (§8), added with the untrusted-content rule so overlays have a sanctioned way to get an asset URL.

## 12. Implementation (A2-T3, follow-up PRs)

1. **Export and core PR (implemented):**
   - the registry, the custom element lifecycle (validation, migration, placeholders, re-index on registration) and `RenderContext` over the PixiJS renderer, with dashed patterns, `asset`, `assetUrl` and the asset URL check;
   - the types are exported here, and Agents 4, 5 and 6 start after it merges;
   - the Playwright spec lands here as `test.fixme` (below).
   - **Not yet honoured in this PR** (later PRs): `resize`, `describe` and `openEditor` on definitions; the `elements` preview kind; `ctx.snap`. Registering a plugin with `snapProviders` throws "not available yet" until snapping lands, rather than accepting them and doing nothing (overlays are accepted since step 3).
2. **`applyOperations` and the ghost layer (implemented, CR-A6-3):**
   - `EngineCore.applyOperations(pageId, operations, { label?, selectInserted? })` as in §7. The batch is planned in `src/commands/operations.ts` and committed by `EngineCommands.applyOperations` through one validated patch set, so it is one undo step and listeners are notified once. Operations are applied in order, each seeing the previous ones; the schema, invariant (including invariant 2) and custom `data` checks run on the result of the whole batch, so an inserted member may come before its group.
   - `CommandError` codes: `not-found` (unknown page, update of a missing element), `conflict` (insert of an existing id, the same id twice, or an id deleted earlier in the batch), `limit` (more than `LIMITS.maxElementsPerPage` on the page, or more than `LIMITS.maxDocumentBytes`), `invalid` (everything else, including another page, a malformed operation and a failing plugin validator). Each carries `issues` with JSON-pointer paths such as `/operations/2/element/pageId`. Malformed input of any shape (not an array, `null`, cycles, `NaN`, a `__proto__` key) is a `CommandError`, never a `TypeError`.
   - Patches: `null` sets a nullable field to `null` (`text.width`, `image.crop`, `shape.stroke`, `shape.fill`, `custom.data`) and removes any other field; an `undefined` value is ignored. Values are copied, so the document never aliases the caller's objects.
   - Re-keying: surviving inserts get keys above the page's top remaining element, in operation order; an inserted group is placed at its first appearance, with its inserted members directly above it. `inserted` lists the surviving inserted top-level ids (ungrouped elements and groups) in operation order. The selection becomes the selectable ids of all surviving inserts (a member inserted into an existing group selects that group).
   - `checkInvariants` now also reports an element whose group was deleted by the same change (invariant 2 after a delete), for every command.
   - **Ghost:** `CanvasController.previewOperations(pageId, operations) → () => void` (the controller is available through `<CanvasView onController>`). It dry-runs the batch with `checkOperations` (the same checks except plugin `data`), throws `CommandError` when the batch is invalid, and hands the renderer an `OperationGhost` (`Renderer.setGhosts`). The PixiJS renderer draws it on the overlay canvas in world space: inserted and updated elements at 45 % opacity with a dashed blue outline, deleted elements with a dashed red outline, only while the ghost's page is shown. Custom elements get the outline only, because plugin code does not run for a preview. The ghost is a snapshot of the document when it was created. `OverlayHost.previewOperations` (step 3) delegates to it.
3. **The overlay host, editors and resize modes (implemented):**
   - `CanvasController.overlayHost` (`OverlayHost`, §8), also handed to every registered overlay's `mount` and to `openEditor`. Overlays mount when the canvas starts and when their plugin registers, and unmount on unregister and on unmount. A throwing `mount`, unmount or listener is reported with `reportError` and does not break the canvas.
   - World layers live in one root element above the canvases (`z-index: 3`, `pointer-events: none`). Each layer is placed with one CSS `matrix()` transform written in the canvas frame after the viewport changes (pan, zoom, resize, DPR, page), never with layout reads. `sizing: 'scale'` makes one CSS pixel one world unit; `sizing: 'resize'` sizes the element in screen pixels and reports `onScreenRect` (CSS pixels, rotation, `devicePixelRatio`). `onViewportChange` fires once per frame after a change.
   - Input: a non-interactive layer has `pointer-events: none`. An interactive layer (accessible `label` required, `role="group"`) gets pointer and keyboard events, and the canvas ignores every event whose path crosses the overlay root, including pointer capture and shortcuts.
   - `asset(assetId)` resolves through the canvas's `resolveAsset` and `checkAssetUrl`; only URLs it returned may be used in loading attributes.
   - Content guard: a `MutationObserver` per layer removes `script`, `iframe`, `frame`, `frameset`, `object`, `embed`, `portal`, `base`, `link` and `meta` elements, `on…` attributes, `javascript:` URLs and loading-attribute URLs that did not come from `asset`, then reports a `ContentViolation` (`onContentViolation`, default `reportError`). It runs in every build, not only development: removal is always safe.
   - Editors: double-click, or Enter with one element selected, opens the text editor for text and `openEditor` for a custom element that is shown by its plugin (not a placeholder). One editor at a time; it closes on Esc, a tool switch, a page switch, deselection, deletion and unmount.
   - The core text editor is a `<textarea>` in an interactive world layer, styled like the element (font stack, size, colour, alignment, line height), with the element hidden on the canvas meanwhile (`Renderer.setHidden`). Text goes in and out through `value` only. `editRichText` keeps the run formatting of the unchanged prefix and suffix; inserted text continues the style before it. Esc, Mod+Enter or leaving the field commits as one undo step; empty new text stores nothing and text edited to empty is deleted. `onTextEditRequest` still replaces it when the app supplies its own editor.
   - `resize` is honoured: `keep-aspect` resizes proportionally, `width-only` shows and hits only the e and w handles, `none` shows no resize handles (rotate and move remain). In a multi-selection, `width-only` or `none` disables resizing and `keep-aspect` makes the frame proportional (`resizeModeOf`).
   - Still to come: `describe`, the `elements` preview kind, in-app clipboard.
4. **Snapping (implemented, §5.1):** registering `snapProviders` is accepted. `ToolController` snaps pen, highlighter, line and shape gestures: at pointer down it asks the providers in registration order with `phase: 'start'`; the first non-null answer locks that provider, and every later point of the gesture, coalesced samples included, goes through it with `phase: 'move'` (the point stays unchanged when it returns `null`). A gesture that starts away from every provider is never snapped. A provider that throws or returns a non-finite point counts as no answer. Plugin tools call `ctx.snap(point, { phase?, pointerType? })`, which returns the first provider's answer or the point unchanged. `SnapSession` and `snapPoint` are exported for tests and plugins.

**Enforcing §1.6 (untrusted content):**

- **Engine source scan (implemented).** `core-boundary.test.ts` fails if `src/` (outside tests) uses `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `dangerouslySetInnerHTML`, `srcdoc`, `createContextualFragment` or `DOMParser`.
- **Development guard in the overlay host.** A `MutationObserver` on world layers throws on the elements, attributes and URLs listed in §8. Tests cover each case, and check that `asset` URLs and plain `textContent` pass.
- **Literal text.** A test checks that `RenderContext.text` (implemented) and the text editor (with the overlay host) draw markup as literal characters.
- **Asset URLs (implemented).** `asset-url.test.ts` covers cross-origin, protocol-relative, mismatched-id, `javascript:`, `data:`, `blob:` and encoded-traversal URLs.
- **Lint for the plugin packages.** I will ask Agent 1 (root ESLint owner) for a workspace `no-restricted-syntax` rule against the HTML sinks in `canvas-engine`, `teaching-tools`, `curriculum` and `ai-assistant`.

**Enforcing §7 (bounded operations):** tests for an insert on another page, an update or delete of another page's element, a patch setting `pageId`, the per-page element limit and the document size limit. Each must throw `CommandError` and leave the document and history unchanged.

**Other tests:**

- the per-tool state machines (existing, extended);
- a runtime plugin contract test: the sample plugin from `plugin-api.types.test.ts` registers an element and a tool without engine internals, renders, validates and migrates, and its mutations are undone and redone;
- `applyOperations`: one undo step, re-keying, invariant 2, selection;
- Playwright draw, select, move and undo, in `frontend/e2e/specs/canvas-engine/` (CLAUDE.md §3, CR-A5-5). It is written as `test.fixme` until Agent 1's A1-T4 board route mounts `CanvasView`, then enabled.
